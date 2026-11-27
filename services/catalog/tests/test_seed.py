"""The committed seed migration matches the fixture and the generator."""

import copy
import importlib.util
import re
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


ROI = ROOT / "migrations" / "0005_app_roi.sql"
OLD_ROI = {"small": 0.8, "medium": 1, "large": 1.3}


def test_0004_and_0005_give_the_fixture():
    """0004 is merged and never changes (AGENTS.md); later default changes are new
    migrations. 0004 is the fixture with the old app ROI, and 0005 sets the current one."""
    content = load_fixture()
    old = copy.deepcopy(content)
    for size, roi in OLD_ROI.items():
        old["balance"]["apps"][size]["roi"] = roi
    assert SEED.read_text(encoding="utf-8") == load_generator().build_sql(old)
    sql = ROI.read_text(encoding="utf-8")
    sets = dict(re.findall(r"'\$\.apps\.(\w+)\.roi', ([\d.]+)\)", sql))
    guards = dict(re.findall(r"'\$\.apps\.(\w+)\.roi'\) = N'([\d.]+)'", sql))
    assert {k: float(v) for k, v in sets.items()} == {
        size: content["balance"]["apps"][size]["roi"] for size in OLD_ROI
    }
    assert {k: float(v) for k, v in guards.items()} == OLD_ROI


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
