"""docs/data-model.md matches this service's migrations (#62).

Replays migrations/NNNN_*.sql in order (CREATE TABLE, DROP TABLE, CREATE INDEX) to find the
tables that exist after the last one, then checks the doc names every migration file, every
live table and every constraint and index on them, plus app/migrate.py's schema_migrations.
"""

import re
from pathlib import Path

SERVICE = Path(__file__).resolve().parent.parent
DOC = SERVICE.parent.parent / "docs" / "data-model.md"
MIGRATIONS = sorted((SERVICE / "migrations").glob("*.sql"))

STATEMENT = re.compile(
    r"CREATE TABLE (?P<create>\w+) \((?P<body>.*?)\n\);"
    r"|DROP TABLE (?:IF EXISTS )?(?P<drop>\w+)"
    r"|CREATE INDEX (?P<index>\w+) ON (?P<on>\w+)",
    re.S,
)


def live_tables() -> dict[str, set[str]]:
    """Table name -> names of its constraints and indexes, after every migration."""
    tables: dict[str, set[str]] = {}
    for path in MIGRATIONS:
        sql = re.sub(r"--[^\n]*", "", path.read_text(encoding="utf-8"))
        for m in STATEMENT.finditer(sql):
            if m["create"]:
                tables[m["create"]] = set(re.findall(r"CONSTRAINT (\w+)", m["body"]))
            elif m["drop"]:
                tables.pop(m["drop"], None)
            else:
                tables[m["on"]].add(m["index"])
    migrate = (SERVICE / "app" / "migrate.py").read_text(encoding="utf-8")
    tables["schema_migrations"] = set(re.findall(r"CONSTRAINT (\w+)", migrate))
    return tables


def test_the_replay_finds_the_current_tables():
    tables = live_tables()
    assert "schema_migrations" in tables
    assert all(names for names in tables.values()), tables
    assert not {"games", "studios", "stages", "tiers", "upgrades"} & set(tables)


def test_the_doc_names_every_migration_file():
    doc = DOC.read_text(encoding="utf-8")
    missing = [p.name for p in MIGRATIONS if f"`{p.name}`" not in doc]
    assert not missing, f"add these to docs/data-model.md: {missing}"


def test_the_doc_names_every_live_table_constraint_and_index():
    doc = DOC.read_text(encoding="utf-8")
    missing = [
        f"{table}.{name}" if name else table
        for table, names in sorted(live_tables().items())
        for name in [None, *sorted(names)]
        if f"`{name or table}`" not in doc
    ]
    assert not missing, f"add these to docs/data-model.md: {missing}"
