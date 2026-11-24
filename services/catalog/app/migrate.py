"""Apply migrations/NNNN_*.sql in order and record them in schema_migrations (spec §3)."""

import logging
import time
from pathlib import Path

import pymssql

from app.config import Settings
from app.db import connect
from app.domain.migrations import pending_migrations, split_batches

log = logging.getLogger(__name__)
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"
RETRY_BUDGET_SECONDS = 90


def _connect_with_retry(settings: Settings, database: str | None = None):
    """Retry for up to ~90 s: covers SQL Server still booting locally and Azure SQL
    serverless resuming (errors 40613 / 20002 / 20003)."""
    deadline = time.monotonic() + RETRY_BUDGET_SECONDS
    delay = 1.0
    while True:
        try:
            return connect(settings, database=database)
        except pymssql.Error as exc:
            if time.monotonic() + delay > deadline:
                raise
            log.warning("db not ready (%s), retrying in %.0fs", type(exc).__name__, delay)
            time.sleep(delay)
            delay = min(delay * 2, 10)


def _ensure_database(settings: Settings) -> None:
    """Local only (DB_AUTO_CREATE=true): create the database on a fresh SQL Server."""
    conn = _connect_with_retry(settings, database="master")
    try:
        conn.autocommit(True)
        cur = conn.cursor()
        cur.execute(
            "IF DB_ID(%s) IS NULL EXEC('CREATE DATABASE [' + %s + ']')",
            (settings.db_name, settings.db_name),
        )
    finally:
        conn.close()


def run_migrations(settings: Settings) -> list[int]:
    if settings.db_auto_create:
        _ensure_database(settings)
    conn = _connect_with_retry(settings)
    try:
        cur = conn.cursor()
        cur.execute(
            "IF OBJECT_ID('schema_migrations') IS NULL "
            "CREATE TABLE schema_migrations ("
            "version INT NOT NULL CONSTRAINT pk_schema_migrations PRIMARY KEY, "
            "applied_at DATETIME2 NOT NULL "
            "CONSTRAINT df_schema_migrations_applied_at DEFAULT SYSUTCDATETIME())"
        )
        conn.commit()
        cur.execute("SELECT version FROM schema_migrations")
        applied = {row[0] for row in cur.fetchall()}
        files = sorted(p.name for p in MIGRATIONS_DIR.glob("*.sql"))
        done = []
        for version, name in pending_migrations(files, applied):
            sql = (MIGRATIONS_DIR / name).read_text(encoding="utf-8")
            try:
                # Each GO-separated batch runs in the same transaction: a failing
                # file rolls back as a whole.
                for batch in split_batches(sql):
                    cur.execute(batch)
                cur.execute("INSERT INTO schema_migrations (version) VALUES (%d)", (version,))
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            log.info("applied migration %s", name)
            done.append(version)
        return done
    finally:
        conn.close()
