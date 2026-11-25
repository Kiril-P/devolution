"""Calls to the catalog service (spec §6 "Buying").

Each call has a 2 s timeout and runs outside any DB transaction. 404 means the thing
doesn't exist; anything else that isn't a valid 200 means catalog is unavailable.
"""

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


class HttpCatalog:
    def __init__(self, base_url: str, timeout: float, transport: httpx.BaseTransport | None = None):
        # httpx timeouts apply per phase, not to the whole call. Splitting the budget keeps
        # connect + read (+ waiting for a pooled connection) within `timeout`: catalog
        # answers are one small JSON body, and the request has no body to write.
        half = timeout / 2
        limits = httpx.Timeout(connect=half, read=half, write=half, pool=half)
        self.client = httpx.Client(base_url=base_url, timeout=limits, transport=transport)

    def close(self) -> None:
        self.client.close()

    def _get(self, path: str, model: type[BaseModel]) -> BaseModel:
        try:
            res = self.client.get(path)
        except httpx.HTTPError as exc:
            raise CatalogUnavailable(str(exc)) from exc
        if res.status_code == 404:
            raise CatalogNotFound(path)
        if res.status_code != 200:
            raise CatalogUnavailable(f"{path}: HTTP {res.status_code}")
        try:
            return model.model_validate_json(res.content)
        except ValidationError as exc:
            raise CatalogUnavailable(f"{path}: unexpected body") from exc

    def tier(self, tier_id: str) -> TierDef:
        t = self._get(f"/tiers/{quote(tier_id, safe='')}", _Tier)
        return TierDef(**t.model_dump())

    def upgrade(self, upgrade_id: str) -> UpgradeDef:
        u = self._get(f"/upgrades/{quote(upgrade_id, safe='')}", _Upgrade)
        return UpgradeDef(**u.model_dump())

    def stage(self, number: int) -> StageDef:
        s = self._get(f"/stages/{number}", _Stage)
        return StageDef(**s.model_dump())
