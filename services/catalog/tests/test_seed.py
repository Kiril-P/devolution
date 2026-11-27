"""The committed seed migrations end at the fixture, and the generator writes them."""

import copy
import importlib.util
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


ROI = ROOT / "migrations" / "0005_app_roi.sql"
OLD_ROI = {"small": 0.8, "medium": 1, "large": 1.3}


def test_seed_migrations_end_at_the_fixture():
    # 0004 inserts the first defaults; each later seed migration changes what changed.
    gen = load_generator()
    want = {(k, i): (d, o) for k, i, d, o in gen.rows(load_fixture())}
    assert gen.seeded_rows(gen.seed_files()) == want, (
        "The defaults changed: run scripts/gen_seed.py NNNN_description (the next number)."
    )


def test_0005_only_changes_the_old_roi_defaults():
    content = load_fixture()
    sql = ROI.read_text(encoding="utf-8")
    sets = dict(re.findall(r"'\$\.apps\.(\w+)\.roi', ([\d.]+)\)", sql))
    guards = dict(re.findall(r"'\$\.apps\.(\w+)\.roi'\) = N'([\d.]+)'", sql))
    assert {k: float(v) for k, v in sets.items()} == {
        size: content["balance"]["apps"][size]["roi"] for size in OLD_ROI
    }
    assert {k: float(v) for k, v in guards.items()} == OLD_ROI


def test_guarded_change_keeps_an_edited_value():
    gen = load_generator()
    content = load_fixture()
    old = copy.deepcopy(content)
    for size, roi in OLD_ROI.items():
        old["balance"]["apps"][size]["roi"] = roi
    old["balance"]["apps"]["small"]["roi"] = 2.5  # a designer's edit
    rows = gen.seeded_rows([gen.build_sql(old), ROI.read_text(encoding="utf-8")])
    apps = rows[("balance", "default")][0]["apps"]
    assert apps["small"]["roi"] == 2.5
    assert apps["medium"]["roi"] == content["balance"]["apps"]["medium"]["roi"]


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


DESKS = ROOT / "migrations" / "0008_desks_remote.sql"


def test_0008_names_every_office_and_inserts_valid_rows():
    gen = load_generator()
    sql = DESKS.read_text(encoding="utf-8")
    for office in load_fixture()["offices"]:
        assert f"(N'{office['id']}', {office['desks']}, {office['remote']})" in sql
    assert gen.REPLAY_LINE.findall(sql) == ["desks_remote"]
    for (kind, _), (data, _) in gen.seeded_rows([sql]).items():
        assert definition_problem(kind, data) is None


def test_0008_keeps_an_editor_office_cap_as_remote_seats():
    gen = load_generator()
    content = load_fixture()
    old = copy.deepcopy(content)
    for office in old["offices"]:
        office["cap"] = office.pop("desks") + office.pop("remote")
    old["offices"].append({**old["offices"][0], "id": "loft", "number": 99, "cap": 7})
    seed = "".join(gen.insert(*row) + "\n" for row in gen.rows(old))  # not validated: old shape
    rows = gen.seeded_rows([seed, DESKS.read_text(encoding="utf-8")])
    assert rows[("office", "loft")][0]["desks"] == 0
    assert rows[("office", "loft")][0]["remote"] == 7
    assert "cap" not in rows[("office", "garage")][0]
    assert ("role", "qa-tester") not in rows
