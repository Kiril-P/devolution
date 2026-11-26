"""Request and response bodies (spec §5). Shapes and types only: the ranges are checked
by the pure rules in app/domain/catalog.py, so they are tested once, in one place."""

from pydantic import BaseModel, ConfigDict


class _Body(BaseModel):
    # No NaN or Infinity: they would pass `>= 0`-style checks in odd ways.
    model_config = ConfigDict(allow_inf_nan=False)


class _HasNumber(_Body):
    number: int


class _HasId(_Body):
    id: str


class StageIn(_Body):
    name: str
    description: str = ""
    cost: float


# The key comes first in responses, as in the spec §5 examples.
class Stage(StageIn, _HasNumber):
    pass


class TierIn(_Body):
    name: str
    description: str = ""
    display_order: int = 0
    unlock_stage: int
    home_stage: int
    base_cost: float
    cost_growth: float
    lps: float
    wage: float
    global_mult: float = 1.0
    max_quantity: int | None = None


class Tier(TierIn, _HasId):
    pass


class UpgradeIn(_Body):
    name: str
    description: str = ""
    category: str
    required_stage: int
    cost_loc: float
    effect: str
    target_tier: str | None = None
    value: float
    display_order: int = 0


class Upgrade(UpgradeIn, _HasId):
    pass


class Catalog(BaseModel):
    stages: list[Stage]
    tiers: list[Tier]
    upgrades: list[Upgrade]
