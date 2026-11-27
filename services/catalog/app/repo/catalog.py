"""SQL for the `definitions` table. Rows go in and out as plain dicts:
{"kind": str, "id": str, "data": dict, "display_order": int}.

Unit tests replace this class with the in-memory fake in tests/fakes.py, which has the
same methods. Connection failures and timeouts become `503 db_unavailable` (spec §3).

Every query is a constant string: nothing in the SQL comes from a variable, values always
go in as parameters (and Bandit B608, which CI runs, has nothing to flag).
"""

import json
from collections.abc import Iterator
from contextlib import contextmanager

import pymssql

from app.config import Settings
from app.db import connect
from app.domain.catalog import is_transient_db_error, to_json
from app.errors import ApiError

DUPLICATE_KEY = 2627  # SQL Server: violation of PRIMARY KEY constraint

_SELECT = "SELECT kind, id, data, display_order FROM definitions"
LIST_ALL = _SELECT + " ORDER BY kind, display_order, id"
LIST_KIND = _SELECT + " WHERE kind = %s ORDER BY display_order, id"
GET = _SELECT + " WHERE kind = %s AND id = %s"
INSERT = "INSERT INTO definitions (kind, id, data, display_order) VALUES (%s, %s, %s, %d)"
UPDATE = (
    "UPDATE definitions SET data = %s, display_order = %d, updated_at = SYSUTCDATETIME()"
    " WHERE kind = %s AND id = %s"
)
# For kinds without an `order` field: the row keeps its display_order in the same
# statement, so nothing read earlier (a row deleted and re-created since) can overwrite it.
UPDATE_KEEP_ORDER = (
    "UPDATE definitions SET data = %s, updated_at = SYSUTCDATETIME() WHERE kind = %s AND id = %s"
)
DELETE = "DELETE FROM definitions WHERE kind = %s AND id = %s"


def db_unavailable() -> ApiError:
    return ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")


def _error_number(exc: Exception) -> int | None:
    """pymssql puts the SQL Server / DB-Lib error number first in `args`."""
    return exc.args[0] if exc.args and isinstance(exc.args[0], int) else None


def _is_unavailable(exc: pymssql.Error) -> bool:
    if isinstance(exc, pymssql.InterfaceError):
        return True  # the connection is gone or was never made
    if not isinstance(exc, pymssql.OperationalError):
        return False
    text = str(exc.args[1] if len(exc.args) > 1 else exc)
    return is_transient_db_error(_error_number(exc), text)


def _row(raw: dict | None) -> dict | None:
    """The stored JSON text becomes a dict again."""
    if raw is None:
        return None
    return {**raw, "data": json.loads(raw["data"])}


class SqlCatalogRepo:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @contextmanager
    def _cursor(self) -> Iterator[pymssql.Cursor]:
        try:
            conn = connect(self.settings, timeout=10)
        except pymssql.Error as exc:
            raise db_unavailable() from exc
        try:
            cur = conn.cursor(as_dict=True)
            yield cur
            conn.commit()
        except pymssql.Error as exc:
            conn.rollback()
            # Only a lost connection or a paused Azure SQL is "waking up" (spec §3). Any
            # other server error is a bug, so it re-raises and becomes 500 `internal`:
            # the browser retries every 503, and retrying a bug never helps.
            if _is_unavailable(exc):
                raise db_unavailable() from exc
            raise
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()

    def list_rows(self, kind: str | None = None) -> list[dict]:
        """Every row (for /content), or one kind's rows, by display_order then id."""
        with self._cursor() as cur:
            if kind is None:
                cur.execute(LIST_ALL)
            else:
                cur.execute(LIST_KIND, (kind,))
            return [_row(r) for r in cur.fetchall()]

    def get_row(self, kind: str, item_id: str) -> dict | None:
        with self._cursor() as cur:
            cur.execute(GET, (kind, item_id))
            return _row(cur.fetchone())

    def create_row(self, kind: str, item_id: str, data: dict, order: int) -> bool:
        """False when (kind, id) already exists."""
        try:
            with self._cursor() as cur:
                cur.execute(INSERT, (kind, item_id, to_json(data), order))
        except pymssql.IntegrityError as exc:
            if _error_number(exc) == DUPLICATE_KEY:
                return False
            raise
        return True

    def update_row(self, kind: str, item_id: str, data: dict, order: int | None) -> bool:
        """`order` None keeps the row's current display_order."""
        with self._cursor() as cur:
            if order is None:
                cur.execute(UPDATE_KEEP_ORDER, (to_json(data), kind, item_id))
            else:
                cur.execute(UPDATE, (to_json(data), order, kind, item_id))
            return cur.rowcount == 1

    def delete_row(self, kind: str, item_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute(DELETE, (kind, item_id))
            return cur.rowcount == 1
