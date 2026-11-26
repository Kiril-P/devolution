"""Settings read from environment variables (spec §3). No defaults for secrets."""

import os
from dataclasses import dataclass

SERVICE_NAME = "catalog"


@dataclass(frozen=True)
class Settings:
    db_host: str
    db_port: int
    db_name: str
    db_user: str
    db_password: str
    cors_origins: list[str]
    log_level: str
    # Local only: create DB_NAME if it does not exist (Azure creates the DB for us).
    db_auto_create: bool
    # Needed for POST/PUT/DELETE. Empty means every write is refused with 401.
    admin_key: str


def _split(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def load_settings() -> Settings:
    return Settings(
        db_host=os.environ.get("DB_HOST", "localhost"),
        db_port=int(os.environ.get("DB_PORT", "1433")),
        db_name=os.environ.get("DB_NAME", SERVICE_NAME),
        db_user=os.environ.get("DB_USER", "sa"),
        db_password=os.environ.get("DB_PASSWORD", ""),
        cors_origins=_split(os.environ.get("CORS_ORIGINS", "")),
        log_level=os.environ.get("LOG_LEVEL", "INFO").upper(),
        db_auto_create=os.environ.get("DB_AUTO_CREATE", "false").lower() == "true",
        admin_key=os.environ.get("CATALOG_ADMIN_KEY", ""),
    )
