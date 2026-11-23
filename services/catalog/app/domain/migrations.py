"""Pure helpers for the migration runner: which files to apply, in what order."""

import re

MIGRATION_FILE = re.compile(r"^(\d{4})_[a-z0-9_]+\.sql$")


def parse_version(filename: str) -> int | None:
    match = MIGRATION_FILE.match(filename)
    return int(match.group(1)) if match else None


def pending_migrations(filenames: list[str], applied: set[int]) -> list[tuple[int, str]]:
    """Return (version, filename) pairs not yet applied, sorted by version.

    Raises ValueError on two files with the same version number.
    """
    found: dict[int, str] = {}
    for name in filenames:
        version = parse_version(name)
        if version is None:
            continue
        if version in found:
            raise ValueError(f"duplicate migration version {version}: {found[version]}, {name}")
        found[version] = name
    return [(v, found[v]) for v in sorted(found) if v not in applied]
