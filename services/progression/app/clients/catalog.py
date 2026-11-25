"""Calls to the catalog service (spec §6 "Buying").

Each call has a 2 s timeout and runs outside any DB transaction. 404 means the thing
doesn't exist; anything else that isn't a valid 200 means catalog is unavailable.
"""

from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from typing import Literal, Protocol
from urllib.parse import quote

import httpx
from pydantic import BaseModel, ValidationError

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


class _Tier(BaseModel):
    id: str
    name: str
    unlock_stage: int
    home_stage: int
    base_cost: float
    cost_growth: float
    lps: float
    wage: float
    global_mult: float
    max_quantity: int | None


class _Upgrade(BaseModel):
    id: str
    name: str
    required_stage: int
    cost_loc: float
    effect: Literal[
        "click_add", "click_mult", "tier_mult", "billing_mult", "wage_mult", "remote_add"
    ]
    target_tier: str | None
    value: float


class _Stage(BaseModel):
    number: int
    name: str
    cost: float


def _error_code(res: httpx.Response) -> str | None:
    try:
        body = res.json()
    except ValueError:
        return None
    return body.get("error") if isinstance(body, dict) else None


class HttpCatalog:
    def __init__(self, base_url: str, timeout: float, transport: httpx.BaseTransport | None = None):
        # httpx timeouts are per phase, and a read timeout restarts with every byte, so they
        # can't bound a whole call. The call runs on a small pool and we wait at most
        # `timeout` for it; the per-phase timeouts are a backstop that lets a thread left
        # behind finish on its own.
        self.timeout = timeout
        self.client = httpx.Client(base_url=base_url, timeout=timeout, transport=transport)
        self.pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="catalog")

    def close(self) -> None:
        self.pool.shutdown(wait=False, cancel_futures=True)
        self.client.close()

    def _get(self, path: str, model: type[BaseModel], not_found: str) -> BaseModel:
        try:
            res = self.pool.submit(self.client.get, path).result(timeout=self.timeout)
        except FutureTimeout:
            raise CatalogUnavailable(f"{path}: no answer in {self.timeout} s") from None
        except httpx.HTTPError as exc:
            raise CatalogUnavailable(str(exc)) from exc
        # Only catalog's own "no such thing" counts as not found (spec §5). Any other 404,
        # e.g. Azure's "Container App is stopped" or a wrong CATALOG_URL, means catalog
        # can't be reached.
        if res.status_code == 404 and _error_code(res) == not_found:
            raise CatalogNotFound(path)
        if res.status_code != 200:
            raise CatalogUnavailable(f"{path}: HTTP {res.status_code}")
        try:
            return model.model_validate_json(res.content)
        except ValidationError as exc:
            raise CatalogUnavailable(f"{path}: unexpected body") from exc

    def tier(self, tier_id: str) -> TierDef:
        t = self._get(f"/tiers/{quote(tier_id, safe='')}", _Tier, "tier_not_found")
        return TierDef(**t.model_dump())

    def upgrade(self, upgrade_id: str) -> UpgradeDef:
        u = self._get(f"/upgrades/{quote(upgrade_id, safe='')}", _Upgrade, "upgrade_not_found")
        return UpgradeDef(**u.model_dump())

    def stage(self, number: int) -> StageDef:
        s = self._get(f"/stages/{number}", _Stage, "stage_not_found")
        return StageDef(**s.model_dump())
