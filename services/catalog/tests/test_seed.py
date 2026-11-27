"""The committed seed migration matches the fixture and the generator."""

import importlib.util
import json
import re
from pathlib import Path

from app.domain.catalog import LIST_KINDS
from app.domain.migrations import split_batches
from tests.fakes import load_fixture

ROOT = Path(__file__).resolve().parent.parent
SEED = ROOT / "migrations" / "0004_v3_seed.sql"


def load_generator():
    spec = importlib.util.spec_from_file_location("gen_seed", ROOT / "scripts" / "gen_seed.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


INSERT = re.compile(r"VALUES \(N'(\w+)', N'([\w-]+)', N'((?:[^']|'')*)', -?\d+\);")
UPDATE = re.compile(
    r"UPDATE definitions\nSET data = JSON_MODIFY\(data, '([$.\w]+)', (.+?)\), "
    r"updated_at = SYSUTCDATETIME\(\)\nWHERE kind = N'(\w+)'(?: AND id = N'([\w-]+)')?"
    r"(?: AND JSON_VALUE\(data, '[$.\w]+'\) (?:= N'([^']*)'|(IS NULL)))?;"
)


def sql_value(text: str):
    """A JSON_MODIFY value: a number, N'text' or JSON_QUERY(N'json')."""
    if text.startswith("JSON_QUERY(N'"):
        return json.loads(text[len("JSON_QUERY(N'") : -2].replace("''", "'"))
    if text.startswith("N'"):
        return text[2:-1].replace("''", "'")
    return json.loads(text)


def replay(sql: str, rows: dict) -> int:
    """Applies a migration's guarded JSON_MODIFY updates to `rows`; returns how many matched."""
    count = 0
    for path, value, kind, row_id, equals, missing in UPDATE.findall(sql):
        count += 1
        keys = path.split(".")[1:]
        for (k, i), data in rows.items():
            if k != kind or (row_id and i != row_id):
                continue
            *parents, last = keys
            target = data
            for key in parents:
                target = target[key]
            if missing and last in target:
                continue
            if equals and json.dumps(target.get(last)) != equals:
                continue
            target[last] = sql_value(value)
    return count


def test_0004_and_the_later_seeds_give_the_fixture():
    """0004 is merged and never changes (AGENTS.md): every later change to the defaults is
    a migration of guarded JSON_MODIFY updates. Replaying them on 0004 gives the fixture."""
    rows = {
        (kind, row_id): json.loads(data.replace("''", "'"))
        for kind, row_id, data in INSERT.findall(SEED.read_text(encoding="utf-8"))
    }
    for path in sorted(ROOT.glob("migrations/*.sql")):
        if int(path.name[:4]) > 4:
            sql = path.read_text(encoding="utf-8")
            assert replay(sql, rows) == sql.count("UPDATE definitions"), path.name
    content = load_fixture()
    expected = {("balance", "default"): content["balance"]}
    for kind, key in LIST_KINDS.items():
        expected.update({(kind, item["id"]): item for item in content[key]})
    assert rows == expected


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
