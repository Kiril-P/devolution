"""Test doubles: an in-memory SaveStore, a clock the test moves by hand and fixed content."""

import copy
import json
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.repo.saves import StoredSave

T0 = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)
FIXTURES = Path(__file__).resolve().parent / "fixtures"


def load_content() -> dict:
    return json.loads((FIXTURES / "content.json").read_text(encoding="utf-8"))


class FakeClock:
    def __init__(self, start: datetime = T0) -> None:
        self.now = start

    def __call__(self) -> datetime:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += timedelta(seconds=seconds)


class FakeContent:
    def __init__(self, content: dict | None = None) -> None:
        self.content = content or load_content()

    def get(self) -> dict:
        return self.content


class MemorySaveStore:
    """Same contract as SqlSaveStore: `update` runs one change at a time and stores
    nothing when `decide` raises. Stored data is copied, like a round trip through JSON."""

    def __init__(self) -> None:
        self.saves: dict[str, StoredSave] = {}
        self.lock = threading.Lock()

    def create(self, save_id: str, data: dict, now: datetime) -> StoredSave:
        self.saves[save_id] = StoredSave(save_id, 1, copy.deepcopy(data), now, now)
        return self.saves[save_id]

    def get(self, save_id: str) -> StoredSave | None:
        return self.saves.get(save_id)

    def update(
        self, save_id: str, decide: Callable[[StoredSave], dict], now: datetime
    ) -> StoredSave | None:
        with self.lock:
            stored = self.saves.get(save_id)
            if stored is None:
                return None
            data = copy.deepcopy(decide(stored))
            self.saves[save_id] = StoredSave(
                save_id, stored.revision + 1, data, now, stored.created_at
            )
            return self.saves[save_id]


class MemoryEventStore:
    """Keeps telemetry events as (game, at, event) rows; `broken` makes every add fail."""

    def __init__(self, broken: bool = False) -> None:
        self.rows: list[tuple[str, datetime, dict]] = []
        self.broken = broken

    def add(self, game: str, at: datetime, events: list[dict]) -> None:
        if self.broken:
            raise ConnectionError("db down")
        for e in events:
            e = copy.deepcopy(e)
            self.rows.append((game, e.pop("at", None) or at, e))

    def read(self, kind, since, after, limit, game=None, build=None) -> list[dict]:
        out = [
            {"id": i, "game": g, "at": at, **copy.deepcopy(e)}
            for i, (g, at, e) in enumerate(self.rows, start=1)
            if i > after
            and (since is None or at >= since)
            and kind in (None, e["type"])
            and game in (None, g)
            and build in (None, e["data"].get("build"))
        ]
        return out[:limit]

    def types(self) -> list[str]:
        return [e["type"] for _, _, e in self.rows]


def past_the_opening(store: MemorySaveStore, save_id: str) -> dict:
    """A stored new game moved past the hand-coded opening (saves.py
    `HIRE_AFTER_CONTRACTS`), so the next save may hire; returns the save as stored."""
    from app.domain.saves import HIRE_AFTER_CONTRACTS

    stored = store.saves[save_id]
    stored.data["stats"]["contracts_done"] = HIRE_AFTER_CONTRACTS
    return copy.deepcopy(stored.data)
