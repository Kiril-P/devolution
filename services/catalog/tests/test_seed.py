"""The committed seed migration matches the fixture and the generator."""

import importlib.util
from pathlib import Path

from app.domain.migrations import split_batches
from tests.fakes import load_fixture

ROOT = Path(__file__).resolve().parent.parent
SEED = ROOT / "migrations" / "0004_v3_seed.sql"


def load_generator():
    spec = importlib.util.spec_from_file_location("gen_seed", ROOT / "scripts" / "gen_seed.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_committed_seed_is_up_to_date():
    # Only true until 0004 is merged. After that, never regenerate or edit 0004 (AGENTS.md):
    # when the defaults change, delete this test and add a new numbered migration instead.
    gen = load_generator()
    assert SEED.read_text(encoding="utf-8") == gen.build_sql(load_fixture()), (
        "Run scripts/gen_seed.py and commit migrations/0004_v3_seed.sql."
    )


def test_seed_has_one_insert_per_definition_and_one_batch_per_kind():
    content = load_fixture()
    count = 1 + sum(len(v) for k, v in content.items() if k != "balance")
    sql = SEED.read_text(encoding="utf-8")
    assert sql.count("INSERT INTO definitions") == count
    assert len(split_batches(sql)) == 13


def test_sql_string_doubles_quotes():
    gen = load_generator()
    assert gen.sql_string("don't") == "N'don''t'"
    assert gen.insert("role", "x1", {"a": "it's"}, 5) == (
        "INSERT INTO definitions (kind, id, data, display_order) VALUES "
        """(N'role', N'x1', N'{"a":"it''s"}', 5);"""
    )


def test_generator_refuses_invalid_content():
    gen = load_generator()
    content = load_fixture()
    content["roles"][0]["hire"] = -1
    try:
        gen.build_sql(content)
    except SystemExit as exc:
        assert "role intern: hire must be" in str(exc)
    else:
        raise AssertionError("expected SystemExit")
