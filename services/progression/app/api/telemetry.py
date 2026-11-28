"""Telemetry (#126). Reading is public and read-only: the rows are anonymous (a hash of
the save id, never the id) and nothing there changes anything. The browser adds what a
save can't show (sessions, windows, errors) with POST /telemetry/client.

    GET /telemetry/summary?since=<ISO time>&game=<key>&build=<build>&include_smoke=<bool>
        -> 200 the balancing numbers (app.domain.telemetry.summarize) over the events
           recorded since then (all of them without `since`), at most SUMMARY_ROWS;
           games the deploy smoke test made are left out unless include_smoke
    GET /telemetry/events?type=<type>&game=<key>&build=<build>&since=<ISO time>&after=<id>
                         &limit=<1..5000>
        -> 200 {events: [...], next: <id to pass as `after`> | null}
    POST /telemetry/client  {save_id, session, build, events: [{type, ms_ago, data}]}
        -> 202 {stored: n}; 404 no such save; 413 too big; 422 not on the list;
           429 more than CLIENT_EVENTS_PER_MINUTE for one game

Every stored event has `build` in its data: the server's (APP_BUILD). A client event whose
batch names another build (a tab still running an older bundle) also has `client_build`.
"""

import json
import logging
import time
import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from app.domain import telemetry
from app.domain.telemetry import summarize
from app.errors import ApiError

router = APIRouter()
log = logging.getLogger(__name__)

# Rows one summary reads at most: keeps a public request cheap for the database.
SUMMARY_ROWS = 50_000
MAX_EVENTS = 5_000
# A game key: the first 12 hex digits of sha256(save id).
GAME_KEY = r"^[0-9a-f]{12}$"
BUILD = telemetry.BUILD_PATTERN
MAX_CLIENT_BYTES = 32_000
CLIENT_EVENTS_PER_MINUTE = 120


def _store(request: Request):
    return request.app.state.event_store


def _iso(row: dict) -> dict:
    return {**row, "at": row["at"].isoformat()}


@router.get("/telemetry/summary")
def telemetry_summary(
    request: Request,
    since: datetime | None = None,
    game: str | None = Query(default=None, pattern=GAME_KEY),
    build: str | None = Query(default=None, pattern=BUILD),
    include_smoke: bool = False,
) -> dict:
    rows = _store(request).read(None, since, 0, SUMMARY_ROWS, game, build)
    smoke = telemetry.smoke_games(rows)
    kept = rows if include_smoke else [r for r in rows if r["game"] not in smoke]
    return {
        "since": since.isoformat() if since else None,
        "game": game,
        "build": build,
        "rows": len(rows),
        "truncated": len(rows) == SUMMARY_ROWS,
        "smoke_games": len(smoke),
        "include_smoke": include_smoke,
        **summarize(kept),
    }


@router.get("/telemetry/events")
def telemetry_events(
    request: Request,
    kind: str | None = Query(default=None, alias="type", max_length=30),
    game: str | None = Query(default=None, pattern=GAME_KEY),
    build: str | None = Query(default=None, pattern=BUILD),
    since: datetime | None = None,
    after: int = Query(default=0, ge=0),
    limit: int = Query(default=1000, ge=1, le=MAX_EVENTS),
) -> dict:
    rows = _store(request).read(kind, since, after, limit, game, build)
    return {
        "events": [_iso(r) for r in rows],
        "next": rows[-1]["id"] if len(rows) == limit else None,
    }


class Limiter:
    """At most `per_minute` events per game in any fixed minute, in this replica's
    memory: enough to stop one tab or script from flooding the table."""

    def __init__(self, per_minute: int, clock=time.monotonic) -> None:
        self.per_minute, self.clock = per_minute, clock
        self.windows: dict[str, tuple[int, int]] = {}

    def allow(self, game: str, n: int) -> bool:
        minute = int(self.clock() // 60)
        if len(self.windows) > 10_000:  # forget old minutes now and then
            self.windows = {g: w for g, w in self.windows.items() if w[0] == minute}
        start, used = self.windows.get(game, (minute, 0))
        used = used if start == minute else 0
        if used + n > self.per_minute:
            return False
        self.windows[game] = (minute, used + n)
        return True


async def _small_json(request: Request) -> dict:
    too_big = ApiError(413, "payload_too_large", f"At most {MAX_CLIENT_BYTES} bytes.")
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > MAX_CLIENT_BYTES:
        raise too_big
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_CLIENT_BYTES:
            raise too_big
    try:
        parsed = json.loads(bytes(body))
    except ValueError:
        raise ApiError(422, "validation_error", "Invalid request: not JSON") from None
    if not isinstance(parsed, dict):
        raise ApiError(422, "validation_error", "Invalid request: expected an object")
    return parsed


@router.post("/telemetry/client", status_code=202)
async def telemetry_client(request: Request):
    body = await _small_json(request)
    try:
        sid = str(uuid.UUID(str(body.get("save_id"))))
    except ValueError:
        raise ApiError(404, "save_not_found", "There is no save with that id.") from None
    session = body.get("session")
    if not isinstance(session, str) or not 1 <= len(session) <= 40:
        raise ApiError(422, "validation_error", "Invalid request: session must be 1-40 chars")
    client_build = body.get("build")
    if client_build is not None and not telemetry.valid_build(client_build):
        raise ApiError(
            422, "validation_error", "Invalid request: build must be 1-40 of A-Z a-z 0-9 . _ -"
        )
    stored = await run_in_threadpool(request.app.state.save_store.get, sid)
    if stored is None:
        raise ApiError(404, "save_not_found", "There is no save with that id.")
    content = await run_in_threadpool(request.app.state.content.get)
    try:
        events = telemetry.client_events(content, stored.data, session, body.get("events"))
    except ValueError as exc:
        raise ApiError(422, "validation_error", f"Invalid request: {exc}") from None
    game = telemetry.game_key(sid)
    limiter: Limiter = request.app.state.client_limiter
    if not limiter.allow(game, len(events)):
        return JSONResponse(
            {"error": "too_many_events", "message": "Slow down: too many events."},
            status_code=429,
        )
    build = request.app.state.build
    # Only when it differs: a stale tab still running an older bundle.
    extra = {"client_build": client_build} if client_build not in (None, build) else {}
    now = request.app.state.clock()
    rows = [{**e, "at": now - timedelta(milliseconds=ago)} for ago, e in events]
    rows = telemetry.stamped(rows, build, **extra)
    try:
        await run_in_threadpool(_store(request).add, game, now, rows)
    except Exception as exc:
        log.warning("client telemetry not stored (%s)", type(exc).__name__)
        raise ApiError(503, "db_unavailable", "Telemetry could not be stored.") from None
    return {"stored": len(rows)}
