"""The game rules (spec §4): pure functions, no database and no HTTP.

The API layer loads a game's rows into a `Game`, calls `settle` and then one action, and
writes the result back, all inside one transaction (spec §6). Catalog definitions come in
as `TierDef` / `UpgradeDef` / `StageDef`, already fetched by the caller.

The frontend has a TypeScript copy of these rules (frontend/src/game/economy.ts) for its
displayed prices. If the two disagree, the spec decides.
"""

import math
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from typing import Literal

# §4.2 Constants
BASE_LOC_PER_CLICK = 1.0
BASE_BILLING_RATE = 0.5
BASE_REMOTE_EFFICIENCY = 0.5
QUIET_QUITTING_FACTOR = 0.2
OFFLINE_CAP_SECONDS = 8 * 3600
MAX_CLICKS_PER_REQUEST = 60

Effect = Literal["click_add", "click_mult", "tier_mult", "billing_mult", "wage_mult", "remote_add"]


# ---------------------------------------------------------------------------------------
# Catalog definitions (what the caller fetched from the catalog service)


@dataclass(frozen=True)
class TierDef:
    id: str
    name: str
    unlock_stage: int
    home_stage: int
    base_cost: float
    cost_growth: float
    lps: float
    wage: float
    global_mult: float = 1.0
    max_quantity: int | None = None


@dataclass(frozen=True)
class UpgradeDef:
    id: str
    name: str
    required_stage: int
    cost_loc: float
    effect: Effect
    value: float
    target_tier: str | None = None


@dataclass(frozen=True)
class StageDef:
    number: int
    name: str
    cost: float


# ---------------------------------------------------------------------------------------
# A game, as the progression DB stores it (§7)


@dataclass(frozen=True)
class OwnedTier:
    """Snapshot of a tier taken at its latest hire (§4.7)."""

    name: str
    quantity: int
    lps: float
    wage: float
    home_stage: int
    global_mult: float = 1.0


@dataclass(frozen=True)
class OwnedUpgrade:
    """Snapshot of an upgrade taken at purchase (§4.7)."""

    name: str
    effect: Effect
    value: float
    target_tier: str | None = None


@dataclass(frozen=True)
class Game:
    id: str
    stage: int
    loc: float
    cash: float
    total_loc_earned: float
    total_cash_earned: float
    last_settled_at: datetime  # UTC
    tiers: dict[str, OwnedTier] = field(default_factory=dict)
    upgrades: dict[str, OwnedUpgrade] = field(default_factory=dict)
    # Contracts games only (spec §10, app/domain/studio.py): the studio as stored JSON.
    # None is a classic game. The rules here never read it; replace() carries it along.
    studio: dict | None = None


def _utc(t: datetime) -> datetime:
    """`t` in UTC. A naive datetime would be read in the host's time zone, so it is refused;
    any other offset is converted first, so differences and comparisons are real elapsed
    time (a wall clock in a DST zone can go backwards)."""
    if t.tzinfo is None or t.utcoffset() is None:
        raise ValueError("datetimes must be timezone-aware (UTC)")
    return t.astimezone(UTC)


def _add(values) -> float:
    """Plain left-to-right sum. Python's sum() of floats is compensated (3.12+) and
    JavaScript's reduce is not; near a payroll bounce the last bit decides quiet quitting,
    so both copies add the same way, in the same order (spec §4.3)."""
    total = 0.0
    for v in values:
        total += v
    return total


def new_game(game_id: str, now: datetime) -> Game:
    """§4.8: nothing owned, stage 1, no LoC, no cash."""
    return Game(game_id, 1, 0.0, 0.0, 0.0, 0.0, _utc(now))


class GameRuleError(Exception):
    """A rule said no. `code` and `status` become the error response (§3, §6)."""

    def __init__(self, code: str, message: str, status: int = 409):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


# ---------------------------------------------------------------------------------------
# §4.3 Derived values


@dataclass(frozen=True)
class TierRate:
    tier_id: str
    supervised: bool
    out: float  # LoC/s at full effort
    wage: float  # $/s before wage_mult
    paid: bool  # wage > 0: slows down while quiet quitting


@dataclass(frozen=True)
class Rates:
    loc_per_click: float
    billing_rate: float
    remote_efficiency: float
    global_mult: float
    wage_mult: float
    tiers: tuple[TierRate, ...]
    wages: float
    lps_full: float
    lps_quiet: float
    net_full: float


def rates(game: Game) -> Rates:
    """Every rate comes from the game's own rows, never from catalog (§4.3)."""
    ups = [u for _, u in sorted(game.upgrades.items())]  # same order in both copies

    def total(effect: Effect) -> float:
        return _add(u.value for u in ups if u.effect == effect)

    def product(effect: Effect, tier_id: str | None = None) -> float:
        p = 1.0
        for u in ups:
            if u.effect != effect:
                continue
            if effect == "tier_mult" and u.target_tier not in (None, tier_id):
                continue
            p *= u.value
        return p

    loc_per_click = (BASE_LOC_PER_CLICK + total("click_add")) * product("click_mult")
    billing_rate = BASE_BILLING_RATE * product("billing_mult")
    remote_efficiency = min(1.0, BASE_REMOTE_EFFICIENCY + total("remote_add"))

    owned = sorted((tid, t) for tid, t in game.tiers.items() if t.quantity > 0)
    global_mult = 1.0
    for _, t in owned:
        global_mult *= _grow(t.global_mult, t.quantity)

    tier_rates = []
    for tier_id, t in owned:
        supervised = game.stage >= t.home_stage
        eff = 1.0 if supervised else remote_efficiency
        out = t.quantity * t.lps * eff * product("tier_mult", tier_id) * global_mult
        tier_rates.append(TierRate(tier_id, supervised, out, t.quantity * t.wage, t.wage > 0))

    wage_mult = product("wage_mult")
    wages = wage_mult * _add(r.wage for r in tier_rates)
    lps_full = _add(r.out for r in tier_rates)
    lps_quiet = _add(r.out * (QUIET_QUITTING_FACTOR if r.paid else 1.0) for r in tier_rates)
    return Rates(
        loc_per_click=loc_per_click,
        billing_rate=billing_rate,
        remote_efficiency=remote_efficiency,
        global_mult=global_mult,
        wage_mult=wage_mult,
        tiers=tuple(tier_rates),
        wages=wages,
        lps_full=lps_full,
        lps_quiet=lps_quiet,
        net_full=lps_full * billing_rate - wages,
    )


def is_quiet_quitting(game: Game, r: Rates | None = None) -> bool:
    """A derived state, never stored: cash is gone and payroll can't be met (§4.4)."""
    r = r or rates(game)
    return game.cash <= 0 and r.net_full < 0


def payroll_runs_out_in(game: Game, r: Rates | None = None) -> float | None:
    """Seconds until cash hits 0 at the current rates, or None (§6)."""
    r = r or rates(game)
    if r.net_full >= 0 or is_quiet_quitting(game, r):
        return None
    return game.cash / -r.net_full


# ---------------------------------------------------------------------------------------
# §4.4 Settling


def settle(game: Game, now: datetime) -> Game:
    """Bring the game up to `now`. Exact, because the rates are constant between actions."""
    return settle_with_away(game, now)[0]


def settle_with_away(game: Game, now: datetime) -> tuple[Game, dict]:
    """`settle`, plus what it covered: the `away` summary of GET /games/{id} (§4.4, §6)."""
    now, last = _utc(now), _utc(game.last_settled_at)
    r = rates(game)
    elapsed = max((now - last).total_seconds(), 0.0)
    e = min(elapsed, OFFLINE_CAP_SECONDS)
    ran_out_after = None
    if r.net_full >= 0 or game.cash + r.net_full * e >= 0:
        # Payroll holds the whole time.
        d_loc = r.lps_full * e
        cash = game.cash + r.net_full * e
    else:
        # Cash runs out after t0 seconds, then paid staff quiet-quit.
        t0 = max(game.cash, 0.0) / -r.net_full
        d_loc = r.lps_full * t0 + r.lps_quiet * (e - t0)
        cash = 0.0
        if game.cash > 0:
            ran_out_after = t0
    after = replace(
        game,
        loc=game.loc + d_loc,
        cash=cash,
        total_loc_earned=game.total_loc_earned + d_loc,
        total_cash_earned=game.total_cash_earned + d_loc * r.billing_rate,
        # Never backwards: a clock that is behind settles nothing and doesn't make the
        # next request count the same stretch twice.
        last_settled_at=max(now, last),
    )
    billed = d_loc * r.billing_rate
    cash_change = cash - game.cash
    # The rates don't change during a settle, so only the cash decides this.
    started = not is_quiet_quitting(game, r) and is_quiet_quitting(after, r)
    if started and ran_out_after is None:
        # Cash hit exactly 0 at the end of the stretch (the first branch above).
        ran_out_after = e
    away = {
        "elapsed_seconds": elapsed,
        "seconds": e,
        "capped": elapsed > OFFLINE_CAP_SECONDS,
        "loc": d_loc,
        "cash_billed": billed,
        # Derived from the cash itself, so billed − wages = change on screen.
        "wages_paid": max(0.0, billed - cash_change),
        "cash_change": cash_change,
        "quiet_quitting_started": started,
        "payroll_ran_out_after": ran_out_after,
    }
    return after, away


# ---------------------------------------------------------------------------------------
# §4.5 Actions (call settle first; each returns a new Game or raises GameRuleError)


def write_code(game: Game, clicks: int) -> Game:
    """Clicks outside 0..60 are clamped, not rejected."""
    n = min(max(clicks, 0), MAX_CLICKS_PER_REQUEST)
    r = rates(game)
    d_loc = n * r.loc_per_click
    d_cash = d_loc * r.billing_rate
    return replace(
        game,
        loc=game.loc + d_loc,
        total_loc_earned=game.total_loc_earned + d_loc,
        cash=game.cash + d_cash,
        total_cash_earned=game.total_cash_earned + d_cash,
    )


def _grow(growth: float, n: int) -> float:
    """growth ^ n by repeated multiplication. `**` (libm pow) and JavaScript's Math.pow
    can differ in the last bit, which changes ceil() for prices above ~1e9; repeated
    multiplication gives the same bits in both copies (spec §4.5)."""
    p = 1.0
    for _ in range(n):
        p *= growth
    return p


def hire_price(tier: TierDef, owned: int) -> float:
    """ceil(round(base_cost · cost_growth ^ owned, 6)): the round drops float noise, so
    100 · 1.1 = 110.00000000000001 costs $110, not $111. A price too big for a float is
    infinite, so the hire is refused as insufficient_cash, as in the TypeScript copy."""
    raw = tier.base_cost * _grow(tier.cost_growth, owned)
    if not math.isfinite(raw):
        return math.inf
    return float(math.ceil(round(raw, 6)))


def owned_quantity(game: Game, tier_id: str) -> int:
    t = game.tiers.get(tier_id)
    return t.quantity if t else 0


def _check_owned(seen: int, owned: int) -> None:
    # The quantity the browser saw: if it's out of date, a retry or double click would
    # buy (or lay off) twice.
    if seen != owned:
        raise GameRuleError("stale_quantity", "That changed in the meantime. Try again.")


def hire(game: Game, tier: TierDef, seen: int) -> Game:
    owned = owned_quantity(game, tier.id)
    _check_owned(seen, owned)
    if game.stage < tier.unlock_stage:
        raise GameRuleError("stage_locked", f"{tier.name} needs a bigger office.")
    if tier.max_quantity is not None and owned >= tier.max_quantity:
        raise GameRuleError("max_quantity_reached", f"You can't hire more {tier.name}.")
    price = hire_price(tier, owned)
    if game.cash < price:
        raise GameRuleError("insufficient_cash", "Not enough cash.")
    # §4.7: the latest hire refreshes the snapshot for every unit.
    snapshot = OwnedTier(
        tier.name, owned + 1, tier.lps, tier.wage, tier.home_stage, tier.global_mult
    )
    return replace(game, cash=game.cash - price, tiers={**game.tiers, tier.id: snapshot})


def lay_off(game: Game, tier_id: str, seen: int) -> Game:
    """No refund; the snapshot is kept. Needs no catalog call."""
    owned = owned_quantity(game, tier_id)
    _check_owned(seen, owned)
    if owned < 1:
        raise GameRuleError("not_owned", "Nobody to lay off.")
    t = game.tiers[tier_id]
    return replace(game, tiers={**game.tiers, tier_id: replace(t, quantity=owned - 1)})


def buy_upgrade(game: Game, upgrade: UpgradeDef) -> Game:
    if upgrade.id in game.upgrades:
        raise GameRuleError("already_owned", "Already bought.")
    if game.stage < upgrade.required_stage:
        raise GameRuleError("stage_locked", f"{upgrade.name} needs a bigger office.")
    if game.loc < upgrade.cost_loc:
        raise GameRuleError("insufficient_loc", "Not enough lines of code.")
    snapshot = OwnedUpgrade(upgrade.name, upgrade.effect, upgrade.value, upgrade.target_tier)
    return replace(
        game, loc=game.loc - upgrade.cost_loc, upgrades={**game.upgrades, upgrade.id: snapshot}
    )


def check_next_stage(game: Game, stage: int) -> None:
    """`stage` must be current + 1. The API calls this before catalog and again inside the
    transaction (§4.5), so stage 7 from stage 2 is stale_stage, not stage_not_found."""
    if stage != game.stage + 1:
        message = (
            "That stage was already built."
            if stage <= game.stage
            else ("Build the stages in order.")
        )
        raise GameRuleError("stale_stage", message)


def expand(game: Game, stage: StageDef) -> Game:
    check_next_stage(game, stage.number)
    if game.cash < stage.cost:
        raise GameRuleError("insufficient_cash", "Not enough cash.")
    return replace(game, cash=game.cash - stage.cost, stage=stage.number)


# ---------------------------------------------------------------------------------------
# §6 GameState


def game_state(game: Game) -> dict:
    """The GameState JSON every /games endpoint returns, from a settled game."""
    r = rates(game)
    quiet = is_quiet_quitting(game, r)
    by_id = {tr.tier_id: tr for tr in r.tiers}
    staff = []
    for tier_id in sorted(by_id):  # owned tiers with quantity > 0, sorted by tier_id
        t = game.tiers[tier_id]
        tr = by_id[tier_id]
        factor = QUIET_QUITTING_FACTOR if quiet and tr.paid else 1.0
        staff.append(
            {
                "tier_id": tier_id,
                "name": t.name,
                "quantity": t.quantity,
                "supervised": tr.supervised,
                "loc_per_second": tr.out * factor,
                "wages_per_second": tr.wage * r.wage_mult,
            }
        )
    return {
        "id": game.id,
        "stage": game.stage,
        "loc": game.loc,
        "cash": game.cash,
        "total_loc_earned": game.total_loc_earned,
        "total_cash_earned": game.total_cash_earned,
        "loc_per_click": r.loc_per_click,
        "loc_per_second": r.lps_quiet if quiet else r.lps_full,
        "cash_per_second": 0.0 if quiet else r.net_full,
        "billing_rate": r.billing_rate,
        "wages_per_second": r.wages,
        "remote_efficiency": r.remote_efficiency,
        "quiet_quitting": quiet,
        "payroll_runs_out_in": payroll_runs_out_in(game, r),
        "staff": staff,
        "upgrades": sorted(game.upgrades),
        # Fixed width and always UTC, so the browser can order responses by comparing
        # strings (spec §6).
        "server_time": _utc(game.last_settled_at).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
    }
