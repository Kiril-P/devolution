import pytest

from app.domain.health import health_response
from app.domain.migrations import parse_version, pending_migrations, split_batches


def test_health_ok():
    assert health_response(True) == (200, {"status": "ok", "db": "ok"})


def test_health_degraded():
    assert health_response(False) == (503, {"status": "degraded", "db": "unavailable"})


def test_parse_version():
    assert parse_version("0001_create_definitions.sql") == 1
    assert parse_version("0012_seed.sql") == 12
    assert parse_version("README.md") is None
    assert parse_version("1_bad.sql") is None


def test_pending_migrations_sorted_and_skips_applied():
    files = ["0003_c.sql", "0001_a.sql", "0002_b.sql", "notes.txt"]
    assert pending_migrations(files, applied={1}) == [(2, "0002_b.sql"), (3, "0003_c.sql")]


def test_pending_migrations_rejects_duplicate_versions():
    with pytest.raises(ValueError):
        pending_migrations(["0001_a.sql", "0001_b.sql"], applied=set())


@pytest.mark.parametrize(
    "name", ["0002_Seed.sql", "0002-seed.sql", "002_seed.sql", "0003_add-wage.sql"]
)
def test_pending_migrations_rejects_misnamed_sql_files(name):
    with pytest.raises(ValueError, match="NNNN_description"):
        pending_migrations([name], applied=set())


def test_split_batches_on_go_lines():
    sql = "ALTER TABLE t ADD c INT;\nGO\nUPDATE t SET c = 1;\n  go;  \nSELECT 1\n"
    assert split_batches(sql) == ["ALTER TABLE t ADD c INT;", "UPDATE t SET c = 1;", "SELECT 1"]


def test_split_batches_ignores_go_inside_words_and_drops_empty_batches():
    sql = "-- GOod comment\nSELECT 'GO'\nGO\nGO\n"
    assert split_batches(sql) == ["-- GOod comment\nSELECT 'GO'"]
