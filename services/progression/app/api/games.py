"""Game endpoints (spec §6): create, load, write code, lay off, hire, buy, expand, and
the contracts actions (spec §10).

Each request reads the clock once inside its transaction, settles, then applies one
action from app.domain.economy (classic games) or app.domain.studio (contracts games).
Purchases first fetch the definition from catalog, outside the transaction.
"""

import math
import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StrictBool, StrictInt

from app.clients.catalog import Catalog, CatalogNotFound, CatalogUnavailable
from app.domain import economy as eco
from app.domain import studio as st
from app.errors import ApiError
from app.repo.games import GameStore

router = APIRouter()

CATALOG_ID = r"^[a-z0-9-]{2,40}$"


class CodeIn(BaseModel):
    # A JSON integer (not 3.0, not "3", not true); out-of-range values are clamped (§4.5).
    clicks: StrictInt


class StaffChangeIn(BaseModel):
    tier_id: str = Field(pattern=CATALOG_ID)
    owned: StrictInt = Field(ge=0)


class UpgradeIn(BaseModel):
    upgrade_id: str = Field(pattern=CATALOG_ID)


class ExpansionIn(BaseModel):
    stage: StrictInt = Field(ge=1, le=255)


class NewGameIn(BaseModel):
    rules: Literal["classic", "contracts"] = "classic"


# Offer, job and event ids are the studio's own ("j12").
STUDIO_ID = r"^j[0-9]{1,9}$"


class ContractIn(BaseModel):
    offer_id: str = Field(pattern=STUDIO_ID)
    # The Pitch minigame's price multiplier; the rules clamp it to 1..PITCH_MAX.
    pitch: float = Field(default=1, ge=0, le=10, allow_inf_nan=False)


class WalkAwayIn(BaseModel):
    offer_id: str = Field(pattern=STUDIO_ID)


class DropIn(BaseModel):
    job_id: str | None = Field(default=None, pattern=STUDIO_ID)


class FocusIn(BaseModel):
    job_id: str = Field(pattern=STUDIO_ID)


class ReviewIn(BaseModel):
    # The code review minigame's result (three rounds); the browser reports it.
    job_id: str = Field(pattern=STUDIO_ID)
    spotted: StrictInt = Field(ge=0, le=3)
    missed: StrictInt = Field(ge=0, le=3)


class ClaimIn(BaseModel):
    part: StrictInt | None = Field(default=None, ge=0, le=99)


class AutopilotIn(BaseModel):
    on: StrictBool


def _store(request: Request) -> GameStore:
    return request.app.state.game_store


def _clock(request: Request) -> Callable[[], datetime]:
    return request.app.state.clock


def _not_found() -> ApiError:
    return ApiError(404, "game_not_found", "There is no game with that id.")


def _game_id(raw: str) -> str:
    """Unknown and malformed ids are both 404 game_not_found."""
    try:
        return str(uuid.UUID(raw))
    except ValueError:
        raise _not_found() from None


StudioAction = Callable[[st.StudioGame, datetime], st.StudioGame]


def _wrong_rules() -> eco.GameRuleError:
    return eco.GameRuleError("wrong_rules", "This game doesn't use contracts.")


def run(
    request: Request,
    raw_id: str,
    action: Callable[[eco.Game], eco.Game] | None,
    with_away: bool = False,
    studio_action: StudioAction | None = None,
) -> dict:
    """Lock the game, settle to now, apply one action, save: one transaction (§4.4, §6).
    A classic game runs `action`; a contracts game runs `studio_action`, or `action` on
    its Release 1 part (hiring, upgrades and stages work the same in both).
    `with_away` adds what the settle covered (classic games, only GET /games/{id})."""
    clock = _clock(request)
    response: dict = {}

    def change(game: eco.Game) -> eco.Game:
        now = clock()
        if game.studio is not None:
            return _change_studio(game, now, action, studio_action, response)
        if action is None:
            raise _wrong_rules()
        settled, away = eco.settle_with_away(game, now)
        after = action(settled)
        # Build the response before the save: if the numbers overflow (an absurd catalog
        # value), this raises and the transaction rolls back instead of saving a game
        # that can never be loaded again.
        body = eco.game_state(after)
        if with_away:
            body["away"] = away
        response["body"] = _finite(body)
        return after

    try:
        game = _store(request).transact(_game_id(raw_id), change)
    except eco.GameRuleError as e:
        raise ApiError(e.status, e.code, e.message) from None
    if game is None:
        raise _not_found()
    return response["body"]


def _change_studio(game, now, action, studio_action, response) -> eco.Game:
    sg = st.settle_studio(st.StudioGame(game, game.studio), now)
    if studio_action is not None:
        sg = studio_action(sg, now)
    elif action is not None:
        sg = st.StudioGame(action(sg.game), sg.studio)
    response["body"] = _finite(st.studio_state(sg))
    return replace(sg.game, studio=sg.studio)


def run_studio(request: Request, raw_id: str, studio_action: StudioAction) -> dict:
    """A contracts action: the player did something now, then the action (409 wrong_rules
    for a classic game)."""
    return run(request, raw_id, None, studio_action=lambda g, t: studio_action(st.seen(g, t), t))


def _finite(value):
    """`value` unchanged, or OverflowError if any number in it is NaN or infinite."""
    if isinstance(value, float) and not math.isfinite(value):
        raise OverflowError("a game number is not finite")
    if isinstance(value, dict):
        for v in value.values():
            _finite(v)
    elif isinstance(value, list):
        for v in value:
            _finite(v)
    return value


@router.post("/games", status_code=201)
def create_game(request: Request, body: NewGameIn | None = None) -> JSONResponse:
    game = eco.new_game(str(uuid.uuid4()), _clock(request)())
    if body is not None and body.rules == "contracts":
        sg = st.with_new_studio(game)
        game = replace(game, studio=sg.studio)
        state = st.studio_state(sg)
    else:
        state = eco.game_state(game)
    _store(request).create(game)
    return JSONResponse(state, status_code=201)


@router.get("/games/{game_id}")
def load_game(request: Request, game_id: str) -> dict:
    # Loading also writes: it settles, so it takes the same lock as everything else.
    return run(request, game_id, lambda g: g, with_away=True)


@router.post("/games/{game_id}/code")
def write_code(request: Request, game_id: str, body: CodeIn) -> dict:
    return run(
        request,
        game_id,
        lambda g: eco.write_code(g, body.clicks),
        studio_action=lambda g, t: st.write_code_studio(g, body.clicks, t),
    )


@router.post("/games/{game_id}/layoffs")
def lay_off(request: Request, game_id: str, body: StaffChangeIn) -> dict:
    return run(request, game_id, lambda g: eco.lay_off(g, body.tier_id, body.owned))


# --- Purchases (#10): catalog first, outside the transaction, then the locked change -----


def _existing(request: Request, raw_id: str) -> eco.Game:
    """A plain read, so an unknown game is 404 before catalog is called."""
    game = _store(request).peek(_game_id(raw_id))
    if game is None:
        raise _not_found()
    return game


def _fetch[T](fetch: Callable[[], T], not_found: str, message: str) -> T:
    try:
        return fetch()
    except CatalogNotFound:
        raise ApiError(404, not_found, message) from None
    except CatalogUnavailable:
        raise ApiError(
            503, "catalog_unavailable", "Catalog offline. You can still write code."
        ) from None


def _catalog(request: Request) -> Catalog:
    return request.app.state.catalog


@router.post("/games/{game_id}/hires")
def hire(request: Request, game_id: str, body: StaffChangeIn) -> dict:
    game = _existing(request, game_id)
    # A stale `owned` (a double click, a retry) is refused before catalog, so it is
    # stale_quantity even when catalog is down. hire() checks it again under the lock.
    if body.owned != eco.owned_quantity(game, body.tier_id):
        raise ApiError(409, "stale_quantity", "That changed in the meantime. Try again.")
    tier = _fetch(
        lambda: _catalog(request).tier(body.tier_id), "tier_not_found", "Nobody like that."
    )
    return run(request, game_id, lambda g: eco.hire(g, tier, body.owned))


@router.post("/games/{game_id}/upgrades")
def buy_upgrade(request: Request, game_id: str, body: UpgradeIn) -> dict:
    _existing(request, game_id)
    upgrade = _fetch(
        lambda: _catalog(request).upgrade(body.upgrade_id),
        "upgrade_not_found",
        "That upgrade isn't for sale.",
    )
    return run(request, game_id, lambda g: eco.buy_upgrade(g, upgrade))


@router.post("/games/{game_id}/expansions")
def expand(request: Request, game_id: str, body: ExpansionIn) -> dict:
    game = _existing(request, game_id)
    # stale_stage before catalog (§4.5), so stage 7 from stage 2 isn't stage_not_found.
    # expand() checks it again inside the transaction.
    try:
        eco.check_next_stage(game, body.stage)
    except eco.GameRuleError as e:
        raise ApiError(e.status, e.code, e.message) from None
    stage = _fetch(
        lambda: _catalog(request).stage(body.stage), "stage_not_found", "Nothing left to build."
    )
    return run(request, game_id, lambda g: eco.expand(g, stage))


# --- Contracts (spec §10): no catalog call, so straight into the locked change ------------


@router.post("/games/{game_id}/contracts")
def accept_contract(request: Request, game_id: str, body: ContractIn) -> dict:
    return run_studio(
        request, game_id, lambda g, t: st.accept_offer(g, body.offer_id, body.pitch, t)
    )


@router.post("/games/{game_id}/walkaways")
def walk_away(request: Request, game_id: str, body: WalkAwayIn) -> dict:
    return run_studio(request, game_id, lambda g, t: st.walk_away(g, body.offer_id, t))


@router.post("/games/{game_id}/drops")
def drop_contract(request: Request, game_id: str, body: DropIn | None = None) -> dict:
    job_id = body.job_id if body else None  # no job_id: the focused job
    return run_studio(request, game_id, lambda g, t: st.drop_job(g, t, job_id))


@router.post("/games/{game_id}/focus")
def focus_job(request: Request, game_id: str, body: FocusIn) -> dict:
    return run_studio(request, game_id, lambda g, t: st.focus_job(g, body.job_id))


@router.post("/games/{game_id}/reviews")
def review_job(request: Request, game_id: str, body: ReviewIn) -> dict:
    return run_studio(
        request, game_id, lambda g, t: st.review_job(g, body.job_id, body.spotted, body.missed)
    )


@router.post("/games/{game_id}/events/{event_id}/claims")
def claim_event(request: Request, game_id: str, event_id: str, body: ClaimIn | None = None) -> dict:
    part = body.part if body else None  # only an outage needs one: the bug squashed
    return run_studio(request, game_id, lambda g, t: st.claim_event(g, event_id, t, part))


@router.put("/games/{game_id}/autopilot")
def set_autopilot(request: Request, game_id: str, body: AutopilotIn) -> dict:
    return run_studio(request, game_id, lambda g, t: st.set_autopilot(g, body.on, t))
