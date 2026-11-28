"""Save endpoints (docs/game-design-v3.md, option A).

The browser runs the game; progression keeps each player's save and only stores a new
one when app.domain.saves finds it could have followed from the stored one.

    POST /saves       -> 201 {id, revision: 1, save}
    GET  /saves/{id}  -> 200 {id, revision, save}            | 404 save_not_found
    PUT  /saves/{id}  {revision, save}
                      -> 200 {id, revision}                  (revision + 1)
                       | 409 stale_revision {error, message, revision, save}
                       | 422 rejected_save  {error, message, problems, revision, save}
                       | 413 payload_too_large

409 and 422 carry the stored save, so the browser can carry on from it.

Each new game, accepted save and rejected save also adds balancing events
(app.domain.telemetry) to the event store, after the save itself is done. That is
best-effort: if it fails, the response is the same. Every event records the server's
build (APP_BUILD). The deploy smoke test sends `X-Devolution-Smoke: 1` on POST /saves:
that only marks the game's game_started event `smoke: true`, so the telemetry summary can
leave the game out; the save itself is made exactly as any other.
"""

import json
import logging
import secrets
import uuid
from collections.abc import Callable
from datetime import datetime

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from app.domain import telemetry
from app.domain.saves import new_save, validate_transition
from app.errors import ApiError, error_body
from app.repo.saves import SaveStore, StoredSave

router = APIRouter()
log = logging.getLogger(__name__)

MAX_BODY_BYTES = 1_000_000
SMOKE_HEADER = "x-devolution-smoke"


class Refused(Exception):
    """A PUT that is answered with the stored save (409 or 422). Raised inside the
    transaction, so nothing is written."""

    def __init__(
        self,
        status: int,
        error: str,
        message: str,
        stored: StoredSave,
        events: list[dict] | None = None,
        **extra,
    ):
        self.status, self.stored, self.events = status, stored, events or []
        self.body = {**error_body(error, message), **extra}


def _store(request: Request) -> SaveStore:
    return request.app.state.save_store


def _clock(request: Request) -> Callable[[], datetime]:
    return request.app.state.clock


def _record(request: Request, save_id: str, events: list[dict], **extra) -> None:
    """Store telemetry events, stamped with the server's build (and `extra` fields);
    never raises (a save must not fail because of them)."""
    if not events:
        return
    try:
        events = telemetry.stamped(events, request.app.state.build, **extra)
        request.app.state.event_store.add(telemetry.game_key(save_id), _clock(request)(), events)
    except Exception as exc:
        # Only the error's type: its text may name the database server.
        log.warning("telemetry events not stored (%s)", type(exc).__name__)


def _not_found() -> ApiError:
    return ApiError(404, "save_not_found", "There is no save with that id.")


def _save_id(raw: str) -> str:
    """Unknown and malformed ids are both 404 save_not_found."""
    try:
        return str(uuid.UUID(raw))
    except ValueError:
        raise _not_found() from None


def _view(stored: StoredSave) -> dict:
    return {"id": stored.id, "revision": stored.revision, "save": stored.data}


def _no_constants(name: str):
    raise ValueError(f"{name} is not JSON")


async def _read_body(request: Request) -> dict:
    """The JSON body, at most MAX_BODY_BYTES (checked while reading, so a body without a
    Content-Length can't be bigger either)."""
    too_big = ApiError(413, "payload_too_large", f"A save is at most {MAX_BODY_BYTES} bytes.")
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > MAX_BODY_BYTES:
        raise too_big
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise too_big
    try:
        parsed = json.loads(bytes(body), parse_constant=_no_constants)
    except ValueError:
        raise ApiError(
            422, "validation_error", "Invalid request: the body is not valid JSON"
        ) from None
    if not isinstance(parsed, dict):
        raise ApiError(422, "validation_error", "Invalid request: the body must be an object")
    return parsed


@router.post("/saves", status_code=201)
def create_save(request: Request) -> dict:
    content = request.app.state.content.get()
    save = new_save(str(uuid.uuid4()), secrets.randbits(32), content)
    stored = _store(request).create(save["id"], save, _clock(request)())
    smoke = {"smoke": True} if request.headers.get(SMOKE_HEADER) == "1" else {}
    _record(request, stored.id, telemetry.game_started(content, save), **smoke)
    return _view(stored)


@router.get("/saves/{save_id}")
def get_save(save_id: str, request: Request) -> dict:
    stored = _store(request).get(_save_id(save_id))
    if stored is None:
        raise _not_found()
    return _view(stored)


@router.put("/saves/{save_id}")
async def put_save(save_id: str, request: Request):
    sid = _save_id(save_id)
    body = await _read_body(request)
    revision, save = body.get("revision"), body.get("save")
    if not isinstance(revision, int) or isinstance(revision, bool) or revision < 1:
        raise ApiError(422, "validation_error", "Invalid request: revision must be an integer >= 1")
    if not isinstance(save, dict):
        raise ApiError(422, "validation_error", "Invalid request: save must be an object")
    try:
        stored, events = await run_in_threadpool(_put_fresh, request, sid, revision, save)
    except Refused as refused:
        await run_in_threadpool(_record, request, sid, refused.events)
        body = {**refused.body, "revision": refused.stored.revision, "save": refused.stored.data}
        return JSONResponse(body, status_code=refused.status)
    if stored is None:
        raise _not_found()
    await run_in_threadpool(_record, request, sid, events)
    return {"id": stored.id, "revision": stored.revision}


def _put_fresh(
    request: Request, sid: str, revision: int, save: dict
) -> tuple[StoredSave | None, list[dict]]:
    """`_put`, and once more with fresh definitions if the cached ones refused the save:
    the browser may already have newer ones from catalog (an admin just edited a price)."""
    source = request.app.state.content
    content = source.get()
    try:
        return _put(request, sid, revision, save, content)
    except Refused as refused:
        refresh = getattr(source, "refresh", None)
        newer = refresh() if refused.status == 422 and refresh else None
        if newer is None or newer == content:
            raise
        return _put(request, sid, revision, save, newer)


def _put(
    request: Request, sid: str, revision: int, save: dict, content: dict
) -> tuple[StoredSave | None, list[dict]]:
    """The stored save after this PUT, and the telemetry events it made."""
    # Content may come from catalog: it is fetched before the transaction, never inside it.
    now = _clock(request)()
    events: list[dict] = []

    def decide(stored: StoredSave) -> dict:
        if revision != stored.revision:
            raise Refused(
                409,
                "stale_revision",
                f"This save is at revision {stored.revision}, not {revision}.",
                stored,
            )
        elapsed = (now - stored.updated_at).total_seconds()
        lifetime = (now - stored.created_at).total_seconds() if stored.created_at else None
        problems = validate_transition(stored.data, save, elapsed, content, lifetime)
        if problems:
            raise Refused(
                422,
                "rejected_save",
                "This save can't follow the stored one by the rules.",
                stored,
                telemetry.save_rejected(content, stored.data, problems),
                problems=problems,
            )
        events.extend(telemetry.events_between(content, stored.data, save))
        return save

    return _store(request).update(sid, decide, now), events
