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


class FakeCatalog:
    """Catalog with the spec §4.8 defaults that matter to the tests. Set `down = True`
    to make every call fail like a timeout."""

    def __init__(self) -> None:
        from app.domain.economy import StageDef, TierDef, UpgradeDef

        self.down = False
        self.calls: list[str] = []
        self.tiers = {
            "intern": TierDef("intern", "Unpaid Intern", 1, 2, 15, 1.15, 1, 0),
            "junior-dev": TierDef("junior-dev", "Junior Developer", 2, 3, 120, 1.15, 10, 3.5),
            "mike": TierDef("mike", "Mike", 5, 5, 1e12, 1.15, 6.5e7, 1, 2, max_quantity=1),
        }
        self.upgrades = {
            "mech-keyboard": UpgradeDef(
                "mech-keyboard", "Mechanical Keyboard", 1, 50, "click_add", 1
            ),
            "slack-huddles": UpgradeDef(
                "slack-huddles", "Slack Huddles", 2, 3000, "remote_add", 0.15
            ),
        }
        self.stages = {2: StageDef(2, "The Garage", 500), 3: StageDef(3, "Coworking Space", 6000)}

    def _get(self, kind: str, table: dict, key):
        from app.clients.catalog import CatalogNotFound, CatalogUnavailable

        self.calls.append(f"{kind} {key}")
        if self.down:
            raise CatalogUnavailable("timeout")
        if key not in table:
            raise CatalogNotFound(key)
        return table[key]

    def tier(self, tier_id: str):
        return self._get("tier", self.tiers, tier_id)

    def upgrade(self, upgrade_id: str):
        return self._get("upgrade", self.upgrades, upgrade_id)

    def stage(self, number: int):
        return self._get("stage", self.stages, number)
