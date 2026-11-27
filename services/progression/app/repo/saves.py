"""Saves in SQL Server (table `saves`, migration 0003). A save is stored as JSON with a
revision number. An update locks the row (UPDLOCK), checks it, writes and commits in one
transaction, so two writes to the same save run one after the other."""

import json
import re
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

import pymssql

from app.config import Settings
from app.db import connect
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


@dataclass(frozen=True)
class StoredSave:
    id: str
    revision: int
    data: dict
    updated_at: datetime
    # When the game was created (caps its calendar over its whole life).
    created_at: datetime | None = None


class SaveStore(Protocol):
    def create(self, save_id: str, data: dict, now: datetime) -> StoredSave: ...

    def get(self, save_id: str) -> StoredSave | None: ...

    def update(
        self, save_id: str, decide: Callable[[StoredSave], dict], now: datetime
    ) -> StoredSave | None:
        """Lock the save, call `decide` with it, store what it returns as the next
        revision (updated at `now`) and commit. None when there is no such save. If
        `decide` raises, nothing is stored."""
        ...


def to_json(data: dict) -> str:
    # NaN or Infinity is not JSON (ISJSON would refuse it): fail before writing anything.
    return json.dumps(data, allow_nan=False, separators=(",", ":"))


def _utc(value: datetime) -> datetime:
    # DATETIME2 has no time zone: it is always stored as UTC.
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _naive(value: datetime) -> datetime:
    return value.astimezone(UTC).replace(tzinfo=None)


# Constant SQL strings: nothing in the SQL comes from a variable (Bandit B608, which CI
# runs, has nothing to flag). Values are always parameters.
INSERT = "INSERT INTO saves (id, revision, data, created_at, updated_at) VALUES (%s, 1, %s, %s, %s)"
SELECT_PLAIN = "SELECT revision, data, updated_at, created_at FROM saves WHERE id = %s"
SELECT_LOCKED = (
    "SELECT revision, data, updated_at, created_at FROM saves WITH (UPDLOCK, ROWLOCK) WHERE id = %s"
)
UPDATE = "UPDATE saves SET revision = %s, data = %s, updated_at = %s WHERE id = %s"


class SqlSaveStore:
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

    def create(self, save_id: str, data: dict, now: datetime) -> StoredSave:
        with self._cursor() as cur:
            cur.execute(INSERT, (save_id, to_json(data), _naive(now), _naive(now)))
        return StoredSave(save_id, 1, data, now, now)

    def get(self, save_id: str) -> StoredSave | None:
        with self._cursor() as cur:
            return self._load(cur, save_id, SELECT_PLAIN)

    def update(
        self, save_id: str, decide: Callable[[StoredSave], dict], now: datetime
    ) -> StoredSave | None:
        with self._cursor() as cur:
            stored = self._load(cur, save_id, SELECT_LOCKED)
            if stored is None:
                return None
            data = decide(stored)
            after = StoredSave(save_id, stored.revision + 1, data, now, stored.created_at)
            cur.execute(UPDATE, (after.revision, to_json(data), _naive(now), save_id))
            return after

    @staticmethod
    def _load(cur, save_id: str, query: str) -> StoredSave | None:
        cur.execute(query, (save_id,))
        row = cur.fetchone()
        if row is None:
            return None
        revision, data, updated_at, created_at = row
        return StoredSave(save_id, revision, json.loads(data), _utc(updated_at), _utc(created_at))
