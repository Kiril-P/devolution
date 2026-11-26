"""Games in SQL Server (spec §7). Every change runs in one transaction with the game's
row locked (UPDLOCK), so two requests for the same game run one after the other (§6)."""

import json
import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Protocol

import pymssql

from app.config import Settings
from app.db import connect
from app.domain.economy import Game, OwnedTier, OwnedUpgrade
from app.errors import ApiError

# Errors that mean "the database can't be reached right now", worth retrying: DB-Lib
# connection errors (20002 connection failed, 20003 timed out, 20004 read failed,
# 20006 write failed, 20009 server unavailable, 20017 unexpected EOF, 20047 dead
# connection), Azure SQL resuming or throttling
# (40613, 40197, 40501, 49918–49920, 10928, 10929), and deadlock / lock timeout
# (1205, 1222). Anything else is a real bug and should be a 500, not "waking up".
TRANSIENT_ERRORS = {
    1205, 1222, 10928, 10929, 20002, 20003, 20004, 20006, 20009, 20017, 20047,
    40197, 40501, 40613, 49918, 49919, 49920,
}  # fmt: skip

# pymssql's commit() flattens the server error into one string, e.g.
# "Cannot commit transaction: (40613, b'...')", so the number is only in the text.
COMMIT_FAILED = re.compile(r"Cannot commit transaction: \(?(\d+)")


def is_transient(exc: BaseException) -> bool:
    if isinstance(exc, pymssql.InterfaceError):
        return True  # the connection is gone or was never made
    if not isinstance(exc, pymssql.OperationalError):
        return False
    code = exc.args[0] if exc.args and isinstance(exc.args[0], int) else None
    if code in TRANSIENT_ERRORS:
        return True
    # Connection-level failures carry the DB-Lib number inside the message.
    text = str(exc.args[1] if len(exc.args) > 1 else exc)
    failed_commit = COMMIT_FAILED.search(text)
    if failed_commit and int(failed_commit.group(1)) in TRANSIENT_ERRORS:
        return True
    return any(f"DB-Lib error message {n}" in text for n in TRANSIENT_ERRORS)


def db_unavailable() -> ApiError:
    return ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")


class GameStore(Protocol):
    def create(self, game: Game) -> None: ...

    def peek(self, game_id: str) -> Game | None:
        """A plain read without a lock (for checks before a catalog call)."""
        ...

    def transact(self, game_id: str, change: Callable[[Game], Game]) -> Game | None:
        """Lock the game, apply `change`, save and commit. None when there is no such game.
        If `change` raises, nothing is saved."""
        ...


def _utc(value: datetime) -> datetime:
    # DATETIME2 has no time zone: it is always stored as UTC.
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _naive(value: datetime) -> datetime:
    return value.astimezone(UTC).replace(tzinfo=None)


def _json(studio: dict) -> str:
    # NaN or Infinity is not JSON (ISJSON would refuse it): fail before writing anything.
    return json.dumps(studio, allow_nan=False, separators=(",", ":"))


# Two constant queries rather than an f-string: nothing in the SQL comes from a variable
# (and Bandit B608, which CI runs, has nothing to flag).
LOAD_LOCKED = (
    "SELECT stage, loc, cash, total_loc_earned, total_cash_earned, last_settled_at"
    " FROM games WITH (UPDLOCK, ROWLOCK) WHERE id = %s"
)
LOAD_PLAIN = (
    "SELECT stage, loc, cash, total_loc_earned, total_cash_earned, last_settled_at"
    " FROM games WHERE id = %s"
)


class SqlGameStore:
    def __init__(self, settings: Settings, timeout: int = 10) -> None:
        self.settings = settings
        self.timeout = timeout

    @contextmanager
    def _cursor(self) -> Iterator:
        """A cursor in a transaction: commit on success, roll back on any error. Not being
        able to connect, and transient errors, become 503 db_unavailable (spec §3); other
        database errors stay errors (500)."""
        try:
            conn = connect(self.settings, timeout=self.timeout)
        except pymssql.Error as exc:
            raise db_unavailable() from exc
        try:
            cur = conn.cursor()
            yield cur
            conn.commit()
        except BaseException as exc:
            try:
                conn.rollback()
            except Exception:
                # On a dead connection rollback() raises too (a raw pymssql._mssql error)
                # and would hide `exc`, turning a 503 into a 500. Closing ends the
                # transaction on the server anyway.
                pass
            if isinstance(exc, pymssql.Error) and is_transient(exc):
                raise db_unavailable() from exc
            raise
        finally:
            conn.close()

    def create(self, game: Game) -> None:
        with self._cursor() as cur:
            cur.execute(
                "INSERT INTO games (id, stage, loc, cash, total_loc_earned, total_cash_earned,"
                " last_settled_at, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                (
                    game.id,
                    game.stage,
                    game.loc,
                    game.cash,
                    game.total_loc_earned,
                    game.total_cash_earned,
                    _naive(game.last_settled_at),
                    _naive(game.last_settled_at),
                ),
            )
            if game.studio is not None:
                cur.execute(
                    "INSERT INTO studios (game_id, state) VALUES (%s, %s)",
                    (game.id, _json(game.studio)),
                )

    def peek(self, game_id: str) -> Game | None:
        with self._cursor() as cur:
            return self._load(cur, game_id, lock=False)

    def transact(self, game_id: str, change: Callable[[Game], Game]) -> Game | None:
        with self._cursor() as cur:
            before = self._load(cur, game_id, lock=True)
            if before is None:
                return None
            after = change(before)
            self._save(cur, before, after)
            return after

    def _load(self, cur, game_id: str, lock: bool) -> Game | None:
        cur.execute(LOAD_LOCKED if lock else LOAD_PLAIN, (game_id,))
        row = cur.fetchone()
        if row is None:
            return None
        cur.execute(
            "SELECT tier_id, name, quantity, lps, wage, home_stage, global_mult"
            " FROM owned_tiers WHERE game_id = %s",
            (game_id,),
        )
        tiers = {r[0]: OwnedTier(r[1], r[2], r[3], r[4], r[5], r[6]) for r in cur.fetchall()}
        cur.execute(
            "SELECT upgrade_id, name, effect, value, target_tier"
            " FROM owned_upgrades WHERE game_id = %s",
            (game_id,),
        )
        upgrades = {r[0]: OwnedUpgrade(r[1], r[2], r[3], r[4]) for r in cur.fetchall()}
        cur.execute("SELECT state FROM studios WHERE game_id = %s", (game_id,))
        studio = cur.fetchone()
        stage, loc, cash, total_loc, total_cash, settled = row
        return Game(
            game_id,
            stage,
            loc,
            cash,
            total_loc,
            total_cash,
            _utc(settled),
            tiers,
            upgrades,
            json.loads(studio[0]) if studio else None,
        )

    def _save(self, cur, before: Game, after: Game) -> None:
        cur.execute(
            "UPDATE games SET stage = %s, loc = %s, cash = %s, total_loc_earned = %s,"
            " total_cash_earned = %s, last_settled_at = %s WHERE id = %s",
            (
                after.stage,
                after.loc,
                after.cash,
                after.total_loc_earned,
                after.total_cash_earned,
                _naive(after.last_settled_at),
                after.id,
            ),
        )
        for tier_id, t in after.tiers.items():
            if before.tiers.get(tier_id) == t:
                continue
            values = (t.name, t.quantity, t.lps, t.wage, t.home_stage, t.global_mult)
            if tier_id in before.tiers:
                cur.execute(
                    "UPDATE owned_tiers SET name = %s, quantity = %s, lps = %s, wage = %s,"
                    " home_stage = %s, global_mult = %s, updated_at = SYSUTCDATETIME()"
                    " WHERE game_id = %s AND tier_id = %s",
                    (*values, after.id, tier_id),
                )
            else:
                cur.execute(
                    "INSERT INTO owned_tiers (game_id, tier_id, name, quantity, lps, wage,"
                    " home_stage, global_mult) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                    (after.id, tier_id, *values),
                )
        if after.studio is not None and after.studio != before.studio:
            # A game never goes back to classic, so a studio is only added or updated.
            if before.studio is None:
                cur.execute(
                    "INSERT INTO studios (game_id, state) VALUES (%s, %s)",
                    (after.id, _json(after.studio)),
                )
            else:
                cur.execute(
                    "UPDATE studios SET state = %s, updated_at = SYSUTCDATETIME()"
                    " WHERE game_id = %s",
                    (_json(after.studio), after.id),
                )
        for upgrade_id, u in after.upgrades.items():
            if upgrade_id in before.upgrades:
                continue  # upgrades are one-time and never change
            cur.execute(
                "INSERT INTO owned_upgrades (game_id, upgrade_id, name, effect, target_tier,"
                " value) VALUES (%s, %s, %s, %s, %s, %s)",
                (after.id, upgrade_id, u.name, u.effect, u.target_tier, u.value),
            )
