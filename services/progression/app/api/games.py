"""Game endpoints (spec §6): create, load, write code, lay off.

Each request reads the clock once inside its transaction, settles, then applies one
action from app.domain.economy. Purchases that need catalog are in #10.
"""

import uuid
from collections.abc import Callable
from datetime import datetime

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StrictInt

from app.domain import economy as eco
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


def run(request: Request, raw_id: str, action: Callable[[eco.Game], eco.Game]) -> dict:
    """Lock the game, settle to now, apply `action`, save: one transaction (§4.4, §6)."""
    clock = _clock(request)

    def change(game: eco.Game) -> eco.Game:
        return action(eco.settle(game, clock()))

    try:
        game = _store(request).transact(_game_id(raw_id), change)
    except eco.GameRuleError as e:
        raise ApiError(e.status, e.code, e.message) from None
    if game is None:
        raise _not_found()
    return eco.game_state(game)


@router.post("/games", status_code=201)
def create_game(request: Request) -> JSONResponse:
    game = eco.new_game(str(uuid.uuid4()), _clock(request)())
    _store(request).create(game)
    return JSONResponse(eco.game_state(game), status_code=201)


@router.get("/games/{game_id}")
def load_game(request: Request, game_id: str) -> dict:
    # Loading also writes: it settles, so it takes the same lock as everything else.
    return run(request, game_id, lambda g: g)


@router.post("/games/{game_id}/code")
def write_code(request: Request, game_id: str, body: CodeIn) -> dict:
    return run(request, game_id, lambda g: eco.write_code(g, body.clicks))


@router.post("/games/{game_id}/layoffs")
def lay_off(request: Request, game_id: str, body: StaffChangeIn) -> dict:
    return run(request, game_id, lambda g: eco.lay_off(g, body.tier_id, body.owned))
