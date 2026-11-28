"""Telemetry events in SQL Server (table `save_events`, migration 0004).

Writing them is best-effort: the caller (app/api/saves.py) catches any error, because
telemetry must never stop a save from being stored or answered. Reading them
(app/api/telemetry.py) turns an unreachable database into 503 db_unavailable."""

import json
from datetime import UTC, datetime
from typing import Protocol

import pymssql

from app.config import Settings
from app.db import connect
from app.repo.saves import db_unavailable, is_transient

# Constant SQL; values are always parameters.
INSERT = (
    "INSERT INTO save_events (game, type, at, day, level, data) VALUES (%s, %s, %s, %s, %s, %s)"
)


# Newest-first is not needed: rows come in the order they were written, from `after` on.
# The build is in the JSON `data`, not a column: a build filter reads `data` row by row.
SELECT = (
    "SELECT TOP (%s) id, game, type, at, day, level, data FROM save_events "
    "WHERE id > %s AND at >= %s AND (%s IS NULL OR type = %s) AND (%s IS NULL OR game = %s) "
    "AND (%s IS NULL OR JSON_VALUE(data, '$.build') = %s) "
    "ORDER BY id"
)
# `since` when none is given: before any event.
EPOCH = datetime(2000, 1, 1)


class EventStore(Protocol):
    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        """Store events recorded at `at`; an event with its own `at` keeps that time."""
        ...

    def read(
        self,
        kind: str | None,
        since: datetime | None,
        after: int,
        limit: int,
        game: str | None = None,
        build: str | None = None,
    ) -> list[dict]:
        """Up to `limit` stored events with an id above `after`, recorded at or after
        `since`, of one type or all, of one game or all, of one build or all, oldest
        first. Each is an event plus `id`, `game` and `at` (UTC)."""
        ...


class NoEvents:
    """Keeps nothing (used when a test swaps in its own save store)."""

    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        pass

    def read(self, kind, since, after, limit, game=None, build=None) -> list[dict]:
        return []


class SqlEventStore:
    def __init__(self, settings: Settings, timeout: int = 5) -> None:
        self.settings = settings
        self.timeout = timeout

    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        def naive(t: datetime) -> datetime:
            return t.astimezone(UTC).replace(tzinfo=None)

        rows = [
            (
                game,
                e["type"],
                naive(e.get("at") or at),
                e["day"],
                e["level"],
                json.dumps(e["data"], allow_nan=False),
            )
            for e in events
        ]
        conn = connect(self.settings, timeout=self.timeout)
        try:
            conn.cursor().executemany(INSERT, rows)
            conn.commit()
        finally:
            conn.close()

    def read(
        self,
        kind: str | None,
        since: datetime | None,
        after: int,
        limit: int,
        game: str | None = None,
        build: str | None = None,
    ) -> list[dict]:
        start = since.astimezone(UTC).replace(tzinfo=None) if since else EPOCH
        try:
            conn = connect(self.settings, timeout=self.timeout)
        except pymssql.Error as exc:
            raise db_unavailable() from exc
        try:
            cur = conn.cursor()
            cur.execute(SELECT, (limit, after, start, kind, kind, game, game, build, build))
            rows = cur.fetchall()
        except pymssql.Error as exc:
            if is_transient(exc):
                raise db_unavailable() from exc
            raise
        finally:
            conn.close()
        return [
            {
                "id": id_,
                "game": game,
                "type": kind_,
                "at": at.replace(tzinfo=UTC),
                "day": day,
                "level": level,
                "data": json.loads(data),
            }
            for id_, game, kind_, at, day, level, data in rows
        ]
