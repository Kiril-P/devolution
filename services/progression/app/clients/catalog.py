"""Calls to the catalog service (spec §6 "Buying").

Each call has a 2 s deadline and runs outside any DB transaction. 404 means the thing
doesn't exist; anything else that isn't a valid 200 means catalog is unavailable. So does a
200 whose definition breaks the spec §5 rules or names a different id: progression never
trusts a value that catalog itself would refuse.
"""

import json
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from typing import Literal, Protocol
from urllib.parse import quote

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.domain.economy import StageDef, TierDef, UpgradeDef


class CatalogNotFound(Exception):
    pass


class CatalogUnavailable(Exception):
    pass


class Catalog(Protocol):
    def tier(self, tier_id: str) -> TierDef: ...
    def upgrade(self, upgrade_id: str) -> UpgradeDef: ...
    def stage(self, number: int) -> StageDef: ...


# The fields progression needs from catalog's Tier / Upgrade / Stage (spec §5).
# Extra fields (description, display_order, …) are ignored.


class _Model(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)  # no NaN or Infinity in a definition


# The ranges are catalog's own validation rules (spec §5).
class _Tier(_Model):
    id: str
    name: str
    unlock_stage: int = Field(ge=1, le=5)
    home_stage: int = Field(ge=1, le=5)
    base_cost: float = Field(gt=0)
    cost_growth: float = Field(ge=1.0, le=3.0)
    lps: float = Field(ge=0)
    wage: float = Field(ge=0)
    global_mult: float = Field(ge=1.0)
    max_quantity: int | None = Field(default=None, ge=1)


class _Upgrade(_Model):
    id: str
    name: str
    required_stage: int = Field(ge=1, le=5)
    cost_loc: float = Field(gt=0)
    effect: Literal[
        "click_add", "click_mult", "tier_mult", "billing_mult", "wage_mult", "remote_add"
    ]
    target_tier: str | None
    value: float


# Each effect's value range (spec §4.6), the same ranges as catalog's effect_value_problem.
# Progression can't import catalog's code, so they are written out again here.
EFFECT_RANGES = {
    "click_add": (0, math.inf, False),  # (low, high, low allowed)
    "click_mult": (1, math.inf, True),
    "tier_mult": (1, math.inf, True),
    "billing_mult": (1, math.inf, True),
    "wage_mult": (0.1, 1, True),
    "remote_add": (0, 0.5, True),
}


def _upgrade_fits(u: _Upgrade) -> bool:
    """True when catalog's own rules would accept `u`'s effect, value and target_tier."""
    low, high, low_ok = EFFECT_RANGES[u.effect]
    in_range = (low <= u.value if low_ok else low < u.value) and u.value <= high
    return in_range and (u.target_tier is None or u.effect == "tier_mult")


class _Stage(_Model):
    number: int
    name: str
    cost: float = Field(ge=0)


def _error_code(content: bytes) -> str | None:
    try:
        body = json.loads(content)
    except ValueError:
        return None
    return body.get("error") if isinstance(body, dict) else None


class HttpCatalog:
    """Calls run on a small pool of threads with a hard deadline.

    httpx timeouts are per phase, and a read timeout restarts with every byte, so they can't
    bound a whole call. So the body is streamed and the call is abandoned (its connection
    closed) once the deadline passes, and a call is only started when a pool thread is free
    right now: when catalog hangs, at most `max_calls` threads wait on it and every other
    purchase is 503 at once instead of queueing behind them. Coding, loading and lay-offs
    never call catalog, so they keep working.
    """

    def __init__(
        self,
        base_url: str,
        timeout: float,
        transport: httpx.BaseTransport | None = None,
        max_calls: int = 8,
    ):
        self.timeout = timeout
        self.client = httpx.Client(base_url=base_url, timeout=timeout, transport=transport)
        self.pool = ThreadPoolExecutor(max_workers=max_calls, thread_name_prefix="catalog")
        self.slots = threading.BoundedSemaphore(max_calls)

    def close(self) -> None:
        self.pool.shutdown(wait=False, cancel_futures=True)
        self.client.close()

    def _call(self, path: str, deadline: float) -> tuple[int, bytes]:
        try:
            with self.client.stream("GET", path) as res:
                body = bytearray()
                for chunk in res.iter_bytes():
                    if time.monotonic() > deadline:
                        raise CatalogUnavailable(f"{path}: no answer in {self.timeout} s")
                    body += chunk
                return res.status_code, bytes(body)
        finally:
            self.slots.release()

    def _get(self, path: str, model: type[_Model], not_found: str) -> _Model:
        if not self.slots.acquire(blocking=False):
            raise CatalogUnavailable(f"{path}: too many catalog calls waiting already")
        deadline = time.monotonic() + self.timeout
        try:
            future = self.pool.submit(self._call, path, deadline)
        except RuntimeError:  # the pool is shut down
            self.slots.release()
            raise CatalogUnavailable(f"{path}: client closed") from None
        try:
            status, content = future.result(timeout=self.timeout)
        except FutureTimeout:
            raise CatalogUnavailable(f"{path}: no answer in {self.timeout} s") from None
        except httpx.HTTPError as exc:
            raise CatalogUnavailable(str(exc)) from exc
        # Only catalog's own "no such thing" counts as not found (spec §5). Any other 404,
        # e.g. Azure's "Container App is stopped" or a wrong CATALOG_URL, means catalog
        # can't be reached.
        if status == 404 and _error_code(content) == not_found:
            raise CatalogNotFound(path)
        if status != 200:
            raise CatalogUnavailable(f"{path}: HTTP {status}")
        try:
            return model.model_validate_json(content)
        except ValidationError as exc:
            raise CatalogUnavailable(f"{path}: unexpected body") from exc

    def tier(self, tier_id: str) -> TierDef:
        path = f"/tiers/{quote(tier_id, safe='')}"
        t = self._get(path, _Tier, "tier_not_found")
        if t.id != tier_id or t.unlock_stage > t.home_stage:
            raise CatalogUnavailable(f"{path}: definition doesn't fit the request or spec")
        return TierDef(**t.model_dump())

    def upgrade(self, upgrade_id: str) -> UpgradeDef:
        path = f"/upgrades/{quote(upgrade_id, safe='')}"
        u = self._get(path, _Upgrade, "upgrade_not_found")
        if u.id != upgrade_id or not _upgrade_fits(u):
            raise CatalogUnavailable(f"{path}: definition doesn't fit the request or spec")
        return UpgradeDef(**u.model_dump())

    def stage(self, number: int) -> StageDef:
        path = f"/stages/{number}"
        s = self._get(path, _Stage, "stage_not_found")
        if s.number != number:
            raise CatalogUnavailable(f"{path}: definition doesn't fit the request")
        return StageDef(**s.model_dump())
