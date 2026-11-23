"""Opening connections to SQL Server with pymssql."""

import pymssql

from app.config import Settings


def connect(settings: Settings, database: str | None = None, timeout: int = 30):
    return pymssql.connect(
        server=settings.db_host,
        port=settings.db_port,
        user=settings.db_user,
        password=settings.db_password,
        database=database or settings.db_name,
        login_timeout=timeout,
        timeout=timeout,
        autocommit=False,
    )


def ping(settings: Settings, timeout: int = 3) -> bool:
    """True when `SELECT 1` succeeds within `timeout` seconds."""
    try:
        conn = connect(settings, timeout=timeout)
    except Exception:
        return False
    try:
        cur = conn.cursor()
        cur.execute("SELECT 1")
        return cur.fetchone() == (1,)
    except Exception:
        return False
    finally:
        conn.close()
