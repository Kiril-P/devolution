"""Balancing telemetry, read-only (#126). Public: the rows are anonymous (a hash of the
save id, never the id) and nothing here changes anything.

    GET /telemetry/summary?since=<ISO time>
        -> 200 the balancing numbers (app.domain.telemetry.summarize) over the events
           recorded since then (all of them without `since`), at most SUMMARY_ROWS
    GET /telemetry/events?type=<type>&since=<ISO time>&after=<id>&limit=<1..5000>
        -> 200 {events: [...], next: <id to pass as `after`> | null}
"""

from datetime import datetime

from fastapi import APIRouter, Query, Request

from app.domain.telemetry import summarize

router = APIRouter()

# Rows one summary reads at most: keeps a public request cheap for the database.
SUMMARY_ROWS = 50_000
MAX_EVENTS = 5_000


def _store(request: Request):
    return request.app.state.event_store


def _iso(row: dict) -> dict:
    return {**row, "at": row["at"].isoformat()}


@router.get("/telemetry/summary")
def telemetry_summary(request: Request, since: datetime | None = None) -> dict:
    rows = _store(request).read(None, since, 0, SUMMARY_ROWS)
    return {
        "since": since.isoformat() if since else None,
        "rows": len(rows),
        "truncated": len(rows) == SUMMARY_ROWS,
        **summarize(rows),
    }


@router.get("/telemetry/events")
def telemetry_events(
    request: Request,
    kind: str | None = Query(default=None, alias="type", max_length=30),
    since: datetime | None = None,
    after: int = Query(default=0, ge=0),
    limit: int = Query(default=1000, ge=1, le=MAX_EVENTS),
) -> dict:
    rows = _store(request).read(kind, since, after, limit)
    return {
        "events": [_iso(r) for r in rows],
        "next": rows[-1]["id"] if len(rows) == limit else None,
    }
