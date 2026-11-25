"""SQL for stages, tiers and upgrades. Rows go in and out as plain dicts.

Unit tests replace this class with the in-memory fake in tests/fakes.py, which has the
same methods. Connection failures and timeouts become `503 db_unavailable` (spec §3).
"""

from collections.abc import Iterator
from contextlib import contextmanager

import pymssql

from app.config import Settings
from app.db import connect
from app.domain.catalog import is_transient_db_error
from app.errors import ApiError

STAGE_COLS = ("number", "name", "description", "cost")
TIER_COLS = (
    "id", "name", "description", "display_order", "unlock_stage", "home_stage",
    "base_cost", "cost_growth", "lps", "wage", "global_mult", "max_quantity",
)  # fmt: skip
UPGRADE_COLS = (
    "id", "name", "description", "category", "required_stage", "cost_loc",
    "effect", "target_tier", "value", "display_order",
)  # fmt: skip
# Fixed table and column names only; values always go in as parameters.
TABLES = {
    "tiers": (TIER_COLS, "display_order, id"),
    "upgrades": (UPGRADE_COLS, "required_stage, display_order, id"),
}
DUPLICATE_KEY = 2627  # SQL Server: violation of PRIMARY KEY constraint


def db_unavailable() -> ApiError:
    return ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")


def _error_number(exc: Exception) -> int | None:
    """pymssql puts the SQL Server / DB-Lib error number first in `args`."""
    return exc.args[0] if exc.args and isinstance(exc.args[0], int) else None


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
            if isinstance(exc, pymssql.InterfaceError) or is_transient_db_error(_error_number(exc)):
                raise db_unavailable() from exc
            raise
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()

    # Stages: fixed rows 1-5, so only read and update.
    def list_stages(self) -> list[dict]:
        with self._cursor() as cur:
            cur.execute(f"SELECT {', '.join(STAGE_COLS)} FROM stages ORDER BY number")
            return cur.fetchall()

    def get_stage(self, number: int) -> dict | None:
        with self._cursor() as cur:
            cur.execute(f"SELECT {', '.join(STAGE_COLS)} FROM stages WHERE number = %d", (number,))
            return cur.fetchone()

    def update_stage(self, number: int, data: dict) -> bool:
        with self._cursor() as cur:
            cur.execute(
                "UPDATE stages SET name = %s, description = %s, cost = %s, "
                "updated_at = SYSUTCDATETIME() WHERE number = %d",
                (data["name"], data["description"], data["cost"], number),
            )
            return cur.rowcount == 1

    # Tiers and upgrades share the same four operations.
    def list_items(self, table: str) -> list[dict]:
        cols, order = TABLES[table]
        with self._cursor() as cur:
            cur.execute(f"SELECT {', '.join(cols)} FROM {table} ORDER BY {order}")
            return cur.fetchall()

    def get_item(self, table: str, item_id: str) -> dict | None:
        cols, _ = TABLES[table]
        with self._cursor() as cur:
            cur.execute(f"SELECT {', '.join(cols)} FROM {table} WHERE id = %s", (item_id,))
            return cur.fetchone()

    def create_item(self, table: str, data: dict) -> bool:
        """False when the id already exists."""
        cols, _ = TABLES[table]
        placeholders = ", ".join(["%s"] * len(cols))
        try:
            with self._cursor() as cur:
                cur.execute(
                    f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders})",
                    tuple(data[c] for c in cols),
                )
        except pymssql.IntegrityError as exc:
            if _error_number(exc) == DUPLICATE_KEY:
                return False
            raise
        return True

    def update_item(self, table: str, item_id: str, data: dict) -> bool:
        cols = [c for c in TABLES[table][0] if c != "id"]
        assignments = ", ".join(f"{c} = %s" for c in cols)
        with self._cursor() as cur:
            cur.execute(
                f"UPDATE {table} SET {assignments}, updated_at = SYSUTCDATETIME() WHERE id = %s",
                (*(data[c] for c in cols), item_id),
            )
            return cur.rowcount == 1

    def delete_item(self, table: str, item_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute(f"DELETE FROM {table} WHERE id = %s", (item_id,))
            return cur.rowcount == 1
