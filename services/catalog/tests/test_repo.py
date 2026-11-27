"""SqlCatalogRepo's SQL and error handling, with pymssql's connection replaced by a stub."""

import json

import pymssql
import pytest

from app.config import load_settings
from app.errors import ApiError
from app.repo import catalog as repo_module
from app.repo.catalog import SqlCatalogRepo

STORED = {"kind": "role", "id": "intern", "data": '{"id":"intern","name":"Intern"}',
          "display_order": 10}  # fmt: skip


class StubConnection:
    def __init__(self, error: Exception | None = None, rowcount: int = 1) -> None:
        self.error, self.rowcount = error, rowcount
        self.committed = self.rolled_back = self.closed = False
        self.calls: list[tuple[str, tuple | None]] = []

    def cursor(self, as_dict=False):
        return self

    def execute(self, sql, params=None):
        self.calls.append((sql, params))
        if self.error:
            raise self.error

    def fetchall(self):
        return [dict(STORED)]

    def fetchone(self):
        return dict(STORED)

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


def test_happy_path_commits_closes_and_parses_json(monkeypatch):
    conn = StubConnection()
    rows = make_repo(monkeypatch, conn).list_rows()
    assert rows == [{**STORED, "data": {"id": "intern", "name": "Intern"}}]
    assert conn.calls == [(repo_module.LIST_ALL, None)]
    assert conn.committed and conn.closed and not conn.rolled_back


def test_list_one_kind_and_get(monkeypatch):
    conn = StubConnection()
    repo = make_repo(monkeypatch, conn)
    repo.list_rows("role")
    assert repo.get_row("role", "intern")["data"]["name"] == "Intern"
    assert conn.calls == [(repo_module.LIST_KIND, ("role",)), (repo_module.GET, ("role", "intern"))]


def test_get_missing_row_is_none(monkeypatch):
    class Empty(StubConnection):
        def fetchone(self):
            return None

    assert make_repo(monkeypatch, Empty()).get_row("role", "nobody") is None


def test_writes_send_json_text_and_parameters(monkeypatch):
    conn = StubConnection()
    repo = make_repo(monkeypatch, conn)
    data = {"id": "café", "n": 1}
    assert repo.create_row("role", "x1", data, 20)
    assert repo.update_row("role", "x1", data, 30)
    assert repo.delete_row("role", "x1")
    text = '{"id":"café","n":1}'
    assert conn.calls == [
        (repo_module.INSERT, ("role", "x1", text, 20)),
        (repo_module.UPDATE, (text, 30, "role", "x1")),
        (repo_module.DELETE, ("role", "x1")),
    ]
    assert json.loads(conn.calls[0][1][2]) == data


def test_update_without_an_order_keeps_the_column(monkeypatch):
    conn = StubConnection()
    assert make_repo(monkeypatch, conn).update_row("contract", "c1", {"id": "c1"}, None)
    assert conn.calls == [(repo_module.UPDATE_KEEP_ORDER, ('{"id":"c1"}', "contract", "c1"))]
    assert "display_order" not in repo_module.UPDATE_KEEP_ORDER


def test_update_and_delete_of_a_missing_row_are_false(monkeypatch):
    repo = make_repo(monkeypatch, StubConnection(rowcount=0))
    assert not repo.update_row("role", "x1", {}, 0)
    assert not repo.delete_row("role", "x1")


def test_cannot_connect_is_503(monkeypatch):
    repo = make_repo(monkeypatch, connect_error=pymssql.OperationalError(20009, b"unreachable"))
    with pytest.raises(ApiError) as caught:
        repo.list_rows()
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
        make_repo(monkeypatch, conn).list_rows()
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
        make_repo(monkeypatch, conn).list_rows()
    assert conn.rolled_back and conn.closed


def test_duplicate_id_on_create_is_false(monkeypatch):
    conn = StubConnection(pymssql.IntegrityError(2627, b"Violation of PRIMARY KEY"))
    assert make_repo(monkeypatch, conn).create_row("role", "intern", {}, 0) is False


def test_other_integrity_errors_re_raise(monkeypatch):
    conn = StubConnection(pymssql.IntegrityError(547, b"CHECK constraint"))
    with pytest.raises(pymssql.IntegrityError):
        make_repo(monkeypatch, conn).create_row("role", "intern", {}, 0)


def test_non_operational_errors_are_not_503(monkeypatch):
    conn = StubConnection(pymssql.ProgrammingError(207, b"Invalid column name"))
    with pytest.raises(pymssql.ProgrammingError):
        make_repo(monkeypatch, conn).list_rows()


def test_placeholders_match_parameters():
    assert repo_module.INSERT.count("%") == 4
    assert repo_module.UPDATE.count("%") == 4
    assert repo_module.UPDATE_KEEP_ORDER.count("%") == 3
    assert repo_module.GET.count("%s") == 2
    assert repo_module.DELETE.count("%s") == 2
