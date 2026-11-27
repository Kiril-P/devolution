"""Telemetry events in SQL Server (table `save_events`, migration 0004).

Writing them is best-effort: the caller (app/api/saves.py) catches any error, because
telemetry must never stop a save from being stored or answered."""

import json
from datetime import UTC, datetime
from typing import Protocol

from app.config import Settings
from app.db import connect

# Constant SQL; values are always parameters.
INSERT = (
    "INSERT INTO save_events (game, type, at, day, level, data) VALUES (%s, %s, %s, %s, %s, %s)"
)


class EventStore(Protocol):
    def add(self, game: str, at: datetime, events: list[dict]) -> None: ...


class NoEvents:
    """Keeps nothing (used when a test swaps in its own save store)."""

    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        pass


class SqlEventStore:
    def __init__(self, settings: Settings, timeout: int = 5) -> None:
        self.settings = settings
        self.timeout = timeout

    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        when = at.astimezone(UTC).replace(tzinfo=None)
        rows = [
            (game, e["type"], when, e["day"], e["level"], json.dumps(e["data"], allow_nan=False))
            for e in events
        ]
        conn = connect(self.settings, timeout=self.timeout)
        try:
            conn.cursor().executemany(INSERT, rows)
            conn.commit()
        finally:
            conn.close()
