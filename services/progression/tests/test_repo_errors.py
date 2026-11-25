"""Which database errors are 503 db_unavailable and which stay real errors (spec §3)."""

import pymssql
import pytest

from app.main import utc_now_ms
from app.repo.games import is_transient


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
        ValueError("not a database error"),
    ],
)
def test_real_errors_are_not_transient(exc):
    assert not is_transient(exc)


def test_clock_has_whole_milliseconds():
    assert utc_now_ms().microsecond % 1000 == 0
    assert utc_now_ms().utcoffset().total_seconds() == 0
