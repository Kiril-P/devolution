"""Which database errors are 503 db_unavailable and which stay real errors (spec §3)."""

import pymssql
import pytest

import app.repo.games as repo
from app.domain import economy as eco
from app.errors import ApiError
from app.main import utc_now_ms
from app.repo.games import SqlGameStore, is_transient


@pytest.mark.parametrize(
    "exc",
    [
        pymssql.OperationalError(40613, b"Database 'progression' is not currently available."),
        pymssql.OperationalError(1205, b"Transaction was deadlocked"),
        pymssql.OperationalError(
            20009,
            b"DB-Lib error message 20009, severity 9:\nUnable to connect: server unavailable",
        ),
        pymssql.OperationalError(
            b"DB-Lib error message 20003, severity 6:\nAdaptive Server connection timed out"
        ),
        pymssql.InterfaceError("Connection is closed."),
        pymssql.OperationalError(
            20017, b"DB-Lib error message 20017, severity 9:\nUnexpected EOF from the server (x)\n"
        ),
        pymssql.OperationalError(
            20004, b"DB-Lib error message 20004:\nRead from the server failed"
        ),
        # What pymssql's commit() raises: the server's number only survives in the text.
        pymssql.OperationalError(
            "Cannot commit transaction: (40613, b\"Database 'progression' is not available.\")"
        ),
        pymssql.OperationalError("Cannot commit transaction: 1205"),
    ],
)
def test_connection_trouble_is_transient(exc):
    assert is_transient(exc)


@pytest.mark.parametrize(
    "exc",
    [
        pymssql.OperationalError(8115, b"Arithmetic overflow error converting float."),
        pymssql.OperationalError(229, b"The SELECT permission was denied."),
        pymssql.IntegrityError(547, b"The UPDATE statement conflicted with the CHECK constraint"),
        pymssql.ProgrammingError(208, b"Invalid object name 'games'."),
        pymssql.OperationalError("Cannot commit transaction: (547, b'CHECK constraint')"),
        ValueError("not a database error"),
    ],
)
def test_real_errors_are_not_transient(exc):
    assert not is_transient(exc)


def test_clock_has_whole_milliseconds():
    assert utc_now_ms().microsecond % 1000 == 0
    assert utc_now_ms().utcoffset().total_seconds() == 0


# --- SqlGameStore._cursor with a stub connection (no SQL Server needed) -------------------


class StubConn:
    def __init__(
        self, rollback_error: Exception | None = None, commit_error: Exception | None = None
    ):
        self.rollback_error, self.commit_error = rollback_error, commit_error
        self.rolled_back = self.committed = self.closed = False

    def cursor(self):
        return object()

    def commit(self):
        if self.commit_error:
            raise self.commit_error
        self.committed = True

    def rollback(self):
        self.rolled_back = True
        if self.rollback_error:
            raise self.rollback_error

    def close(self):
        self.closed = True


def store_with(monkeypatch, conn=None, connect_error=None) -> SqlGameStore:
    def fake_connect(*_args, **_kwargs):
        if connect_error:
            raise connect_error
        return conn

    monkeypatch.setattr(repo, "connect", fake_connect)
    return SqlGameStore(settings=None)


def test_cannot_connect_is_503(monkeypatch):
    store = store_with(monkeypatch, connect_error=pymssql.OperationalError(20009, b"down"))
    with pytest.raises(ApiError) as e, store._cursor():
        pass
    assert (e.value.status, e.value.error) == (503, "db_unavailable")


def test_a_connection_that_dies_mid_request_is_503_even_if_rollback_fails(monkeypatch):
    conn = StubConn(rollback_error=RuntimeError("DBPROCESS is dead"))
    store = store_with(monkeypatch, conn)
    with pytest.raises(ApiError) as e, store._cursor():
        raise pymssql.OperationalError(20047, b"DB-Lib error message 20047: DBPROCESS is dead")
    assert e.value.status == 503
    assert conn.closed


def test_a_real_db_error_is_reraised_after_rollback(monkeypatch):
    conn = StubConn()
    store = store_with(monkeypatch, conn)
    with pytest.raises(pymssql.OperationalError), store._cursor():
        raise pymssql.OperationalError(8115, b"Arithmetic overflow")
    assert conn.rolled_back and conn.closed and not conn.committed


def test_a_rule_error_is_rolled_back_and_kept_even_if_rollback_fails(monkeypatch):
    conn = StubConn(rollback_error=RuntimeError("gone"))
    store = store_with(monkeypatch, conn)
    with pytest.raises(eco.GameRuleError), store._cursor():
        raise eco.GameRuleError("insufficient_cash", "no")
    assert conn.closed and not conn.committed


def test_success_commits(monkeypatch):
    conn = StubConn()
    with store_with(monkeypatch, conn)._cursor():
        pass
    assert conn.committed and conn.closed and not conn.rolled_back


def test_azure_pausing_during_commit_is_503(monkeypatch):
    conn = StubConn(
        commit_error=pymssql.OperationalError("Cannot commit transaction: (40613, b'paused')")
    )
    with pytest.raises(ApiError) as e, store_with(monkeypatch, conn)._cursor():
        pass
    assert e.value.status == 503
    assert conn.rolled_back and conn.closed


def test_a_real_commit_failure_stays_an_error(monkeypatch):
    conn = StubConn(commit_error=pymssql.OperationalError("Cannot commit transaction: 547"))
    with pytest.raises(pymssql.OperationalError), store_with(monkeypatch, conn)._cursor():
        pass
    assert conn.rolled_back and conn.closed
