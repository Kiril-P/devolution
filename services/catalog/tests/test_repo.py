"""SqlCatalogRepo's error handling, with pymssql's connection replaced by a stub."""

import pymssql
import pytest

from app.config import load_settings
from app.errors import ApiError
from app.repo import catalog as repo_module
from app.repo.catalog import SqlCatalogRepo


class StubConnection:
    def __init__(self, error: Exception | None = None, rowcount: int = 1) -> None:
        self.error, self.rowcount = error, rowcount
        self.committed = self.rolled_back = self.closed = False

    def cursor(self, as_dict=False):
        return self

    def execute(self, sql, params=None):
        if self.error:
            raise self.error

    def fetchall(self):
        return [{"number": 1}]

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


def make_repo(monkeypatch, conn=None, connect_error=None):
    def fake_connect(settings, database=None, timeout=30):
        if connect_error:
            raise connect_error
        return conn

    monkeypatch.setattr(repo_module, "connect", fake_connect)
    return SqlCatalogRepo(load_settings())


def test_happy_path_commits_and_closes(monkeypatch):
    conn = StubConnection()
    assert make_repo(monkeypatch, conn).list_stages() == [{"number": 1}]
    assert conn.committed and conn.closed and not conn.rolled_back


def test_cannot_connect_is_503(monkeypatch):
    repo = make_repo(monkeypatch, connect_error=pymssql.OperationalError(20009, b"unreachable"))
    with pytest.raises(ApiError) as caught:
        repo.list_stages()
    assert (caught.value.status, caught.value.error) == (503, "db_unavailable")


@pytest.mark.parametrize(
    "error",
    [
        pymssql.OperationalError(40613, b"Database is not currently available"),
        pymssql.OperationalError(20003, b"Adaptive Server connection timed out"),
        pymssql.InterfaceError("Connection is closed."),
        pymssql.OperationalError("Cannot commit transaction: (40613, b'paused')"),
    ],
)
def test_lost_or_paused_database_is_503(monkeypatch, error):
    conn = StubConnection(error)
    with pytest.raises(ApiError) as caught:
        make_repo(monkeypatch, conn).list_stages()
    assert caught.value.status == 503
    assert conn.rolled_back and conn.closed


@pytest.mark.parametrize(
    "error",
    [
        pymssql.OperationalError(8115, b"Arithmetic overflow error converting to int"),
        pymssql.OperationalError(2628, b"String or binary data would be truncated"),
    ],
)
def test_other_server_errors_are_not_503(monkeypatch, error):
    conn = StubConnection(error)
    with pytest.raises(pymssql.OperationalError):
        make_repo(monkeypatch, conn).list_stages()
    assert conn.rolled_back and conn.closed


def test_duplicate_id_on_create_is_false(monkeypatch):
    conn = StubConnection(pymssql.IntegrityError(2627, b"Violation of PRIMARY KEY"))
    row = {c: None for c in repo_module.TIER_COLS}
    assert make_repo(monkeypatch, conn).create_item("tiers", row) is False


def test_other_integrity_errors_re_raise(monkeypatch):
    conn = StubConnection(pymssql.IntegrityError(547, b"CHECK constraint"))
    row = {c: None for c in repo_module.TIER_COLS}
    with pytest.raises(pymssql.IntegrityError):
        make_repo(monkeypatch, conn).create_item("tiers", row)


def test_non_operational_errors_are_not_503(monkeypatch):
    conn = StubConnection(pymssql.ProgrammingError(207, b"Invalid column name"))
    with pytest.raises(pymssql.ProgrammingError):
        make_repo(monkeypatch, conn).list_stages()


def test_update_and_delete_send_the_id_last(monkeypatch):
    calls = []

    class Recording(StubConnection):
        def execute(self, sql, params=None):
            calls.append((sql, params))

    repo = make_repo(monkeypatch, Recording())
    row = {c: c for c in repo_module.UPGRADE_COLS}
    assert repo.update_item("upgrades", "duck", row)
    assert repo.delete_item("upgrades", "duck")
    update_sql, update_params = calls[0]
    assert update_sql.count("%s") == len(update_params) == len(repo_module.UPGRADE_COLS)
    assert update_params[-1] == "duck" and "id" not in update_params
    assert calls[1][1] == ("duck",)


def test_every_insert_has_one_placeholder_per_column():
    for sql in repo_module.SQL.values():
        assert sql["insert"].count("%s") == len(sql["cols"])
        assert sql["update"].count("%s") == len(sql["cols"])
