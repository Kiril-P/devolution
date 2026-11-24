"""Pure helpers for the migration runner: which files to apply, in what order."""

import re

MIGRATION_FILE = re.compile(r"^(\d{4})_[a-z0-9_]+\.sql$")
GO_LINE = re.compile(r"^[ \t]*GO[ \t]*;?[ \t]*$", re.IGNORECASE | re.MULTILINE)


def parse_version(filename: str) -> int | None:
    match = MIGRATION_FILE.match(filename)
    return int(match.group(1)) if match else None


def pending_migrations(filenames: list[str], applied: set[int]) -> list[tuple[int, str]]:
    """Return (version, filename) pairs not yet applied, sorted by version.

    Raises ValueError on two files with the same version number, and on a .sql file
    whose name doesn't match NNNN_description.sql (so it can't be skipped silently).
    """
    found: dict[int, str] = {}
    for name in filenames:
        version = parse_version(name)
        if version is None:
            if name.endswith(".sql"):
                raise ValueError(f"migration file name must match NNNN_description.sql: {name}")
            continue
        if version in found:
            raise ValueError(f"duplicate migration version {version}: {found[version]}, {name}")
        found[version] = name
    return [(v, found[v]) for v in sorted(found) if v not in applied]


def split_batches(sql: str) -> list[str]:
    """Split a migration on `GO` lines, like sqlcmd and SSMS do. Empty batches are dropped."""
    return [batch.strip() for batch in GO_LINE.split(sql) if batch.strip()]
