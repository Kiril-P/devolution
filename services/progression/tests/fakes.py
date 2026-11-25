"""Test doubles: an in-memory GameStore and a clock the test moves by hand."""

import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from app.domain.economy import Game

T0 = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)


class FakeClock:
    def __init__(self, start: datetime = T0) -> None:
        self.now = start

    def __call__(self) -> datetime:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += timedelta(seconds=seconds)


class MemoryGameStore:
    """Same contract as SqlGameStore: `transact` runs one change at a time per store and
    saves nothing when the change raises."""

    def __init__(self) -> None:
        self.games: dict[str, Game] = {}
        self.lock = threading.Lock()

    def create(self, game: Game) -> None:
        self.games[game.id] = game

    def peek(self, game_id: str) -> Game | None:
        return self.games.get(game_id)

    def transact(self, game_id: str, change: Callable[[Game], Game]) -> Game | None:
        with self.lock:
            game = self.games.get(game_id)
            if game is None:
                return None
            self.games[game_id] = change(game)
            return self.games[game_id]
