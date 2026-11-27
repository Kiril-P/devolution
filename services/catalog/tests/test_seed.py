"""The committed seed migration matches the fixture and the generator."""

import importlib.util
import json
import re
from pathlib import Path

from app.domain.catalog import definition_problem
from app.domain.migrations import split_batches
from tests.fakes import load_fixture

ROOT = Path(__file__).resolve().parent.parent
SEED = ROOT / "migrations" / "0004_v3_seed.sql"


def load_generator():
    spec = importlib.util.spec_from_file_location("gen_seed", ROOT / "scripts" / "gen_seed.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


INSERT = re.compile(
    r"^INSERT INTO definitions .* VALUES \(N'(\w+)', N'([a-z0-9-]+)', N'(.*)', (-?\d+)\);$"
)
DESKS = ROOT / "migrations" / "0007_desks_remote.sql"


def seeded(sql: str) -> dict[tuple[str, str], tuple[dict, int]]:
    """(kind, id) -> (data, display_order) for every INSERT line of a seed migration."""
    out = {}
    for line in sql.splitlines():
        if m := INSERT.match(line.strip()):
            out[(m[1], m[2])] = (json.loads(m[3].replace("''", "'")), int(m[4]))
    return out


def after_0007(rows: dict) -> dict:
    """What 0007_desks_remote.sql does to the rows, step by step (see the file)."""
    rows = {k: (dict(d), o) for k, (d, o) in rows.items()}
    seats = {"basement": (0, 3), "garage": (4, 8), "coworking": (10, 30), "campus": (24, 120),
             "orbital": (60, 100000)}  # fmt: skip
    for (kind, item), (data, _) in rows.items():
        if kind == "office":
            cap = data.pop("cap")
            data["desks"], data["remote"] = seats.get(item, (0, cap))
    balance = rows[("balance", "default")][0]
    del balance["qa_tester_speedup"]
    balance["remote_output"] = 0.5
    del rows[("role", "qa-tester")], rows[("role", "ai-debugger")]
    rows[("upgrade", "qa-automation")][0]["description"] = "The team fixes bugs in the background."
    rows.update(seeded(DESKS.read_text(encoding="utf-8")))
    return rows


def test_seed_migrations_end_at_the_fixture():
    # 0004 is merged and never changes (AGENTS.md); later migrations change the defaults.
    gen = load_generator()
    want = {(k, i): (d, o) for k, i, d, o in gen.rows(load_fixture())}
    assert after_0007(seeded(SEED.read_text(encoding="utf-8"))) == want


def test_0007_names_every_office_and_inserts_valid_rows():
    sql = DESKS.read_text(encoding="utf-8")
    for office in load_fixture()["offices"]:
        assert f"(N'{office['id']}', {office['desks']}, {office['remote']})" in sql
    for (kind, _), (data, _) in seeded(sql).items():
        assert definition_problem(kind, data) is None


def test_seed_has_one_insert_per_definition_and_one_batch_per_kind():
    sql = SEED.read_text(encoding="utf-8")
    assert sql.count("INSERT INTO definitions") == len(seeded(sql)) == 249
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
