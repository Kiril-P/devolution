"""The committed seed migrations end at the fixture, and the generator writes them."""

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


def test_seed_migrations_end_at_the_fixture():
    # 0004 inserts the first defaults; each later seed migration upserts what changed.
    gen = load_generator()
    want = {(k, i): (d, o) for k, i, d, o in gen.rows(load_fixture())}
    assert gen.seeded_rows(gen.seed_files()) == want, (
        "The defaults changed: run scripts/gen_seed.py NNNN_description (the next number)."
    )


def test_upsert_writes_only_changed_and_new_rows():
    gen = load_generator()
    content = load_fixture()
    before = {(k, i): (d, o) for k, i, d, o in gen.rows(content)}
    content["roles"][0] = {**content["roles"][0], "lps": 99}
    content["roles"].append({**content["roles"][1], "id": "new-role", "order": 999})
    sql = gen.build_upsert_sql(before, content)
    assert sql.count("IF EXISTS") == 2
    after = gen.seeded_rows([sql])
    assert after[("role", "intern")][0]["lps"] == 99
    assert after[("role", "new-role")][1] == 999
    assert len(split_batches(sql)) == 1


def test_upsert_refuses_no_change_and_removed_rows():
    gen = load_generator()
    content = load_fixture()
    before = {(k, i): (d, o) for k, i, d, o in gen.rows(content)}
    for change, message in [
        (lambda c: None, "nothing changed"),
        (lambda c: c["roles"].pop(), "rows removed"),
    ]:
        changed = load_fixture()
        change(changed)
        try:
            gen.build_upsert_sql(before, changed)
        except SystemExit as exc:
            assert message in str(exc)
        else:
            raise AssertionError("expected SystemExit")


def test_seed_has_one_insert_per_definition_and_one_batch_per_kind():
    sql = SEED.read_text(encoding="utf-8")
    assert sql.count("INSERT INTO definitions") == len(load_generator().seeded_rows([sql]))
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
