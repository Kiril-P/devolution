"""SQL for stages, tiers and upgrades. Rows go in and out as plain dicts.

Unit tests replace this class with the in-memory fake in tests/fakes.py, which has the
same methods. Connection failures and timeouts become `503 db_unavailable` (spec §3).

Every query is a constant string: nothing in the SQL comes from a variable, values always
go in as parameters (and Bandit B608, which CI runs, has nothing to flag).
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
DUPLICATE_KEY = 2627  # SQL Server: violation of PRIMARY KEY constraint

_STAGE_SELECT = "SELECT number, name, description, cost FROM stages"
_TIER_SELECT = (
    "SELECT id, name, description, display_order, unlock_stage, home_stage,"
    " base_cost, cost_growth, lps, wage, global_mult, max_quantity FROM tiers"
)
_UPGRADE_SELECT = (
    "SELECT id, name, description, category, required_stage, cost_loc,"
    " effect, target_tier, value, display_order FROM upgrades"
)

# The same five statements for each table. Parameters follow the column order above
# (for UPDATE: every column except id, then the id).
SQL = {
    "tiers": {
        "cols": TIER_COLS,
        "list": _TIER_SELECT + " ORDER BY display_order, id",
        "get": _TIER_SELECT + " WHERE id = %s",
        "insert": (
            "INSERT INTO tiers (id, name, description, display_order, unlock_stage,"
            " home_stage, base_cost, cost_growth, lps, wage, global_mult, max_quantity)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
        ),
        "update": (
            "UPDATE tiers SET name = %s, description = %s, display_order = %s,"
            " unlock_stage = %s, home_stage = %s, base_cost = %s, cost_growth = %s,"
            " lps = %s, wage = %s, global_mult = %s, max_quantity = %s,"
            " updated_at = SYSUTCDATETIME() WHERE id = %s"
        ),
        "delete": "DELETE FROM tiers WHERE id = %s",
    },
    "upgrades": {
        "cols": UPGRADE_COLS,
        "list": _UPGRADE_SELECT + " ORDER BY required_stage, display_order, id",
        "get": _UPGRADE_SELECT + " WHERE id = %s",
        "insert": (
            "INSERT INTO upgrades (id, name, description, category, required_stage,"
            " cost_loc, effect, target_tier, value, display_order)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
        ),
        "update": (
            "UPDATE upgrades SET name = %s, description = %s, category = %s,"
            " required_stage = %s, cost_loc = %s, effect = %s, target_tier = %s,"
            " value = %s, display_order = %s, updated_at = SYSUTCDATETIME() WHERE id = %s"
        ),
        "delete": "DELETE FROM upgrades WHERE id = %s",
    },
}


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

    # Stages: fixed rows 1-5, so only read and update.
    def list_stages(self) -> list[dict]:
        with self._cursor() as cur:
            cur.execute(_STAGE_SELECT + " ORDER BY number")
            return cur.fetchall()

    def get_stage(self, number: int) -> dict | None:
        with self._cursor() as cur:
            cur.execute(_STAGE_SELECT + " WHERE number = %d", (number,))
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
        with self._cursor() as cur:
            cur.execute(SQL[table]["list"])
            return cur.fetchall()

    def get_item(self, table: str, item_id: str) -> dict | None:
        with self._cursor() as cur:
            cur.execute(SQL[table]["get"], (item_id,))
            return cur.fetchone()

    def create_item(self, table: str, data: dict) -> bool:
        """False when the id already exists."""
        sql = SQL[table]
        try:
            with self._cursor() as cur:
                cur.execute(sql["insert"], tuple(data[c] for c in sql["cols"]))
        except pymssql.IntegrityError as exc:
            if _error_number(exc) == DUPLICATE_KEY:
                return False
            raise
        return True

    def update_item(self, table: str, item_id: str, data: dict) -> bool:
        sql = SQL[table]
        values = tuple(data[c] for c in sql["cols"] if c != "id")
        with self._cursor() as cur:
            cur.execute(sql["update"], (*values, item_id))
            return cur.rowcount == 1

    def delete_item(self, table: str, item_id: str) -> bool:
        with self._cursor() as cur:
            cur.execute(SQL[table]["delete"], (item_id,))
            return cur.rowcount == 1
