"""Pure health logic: turn a DB check result into a status code and body (spec §3)."""


def health_response(db_ok: bool) -> tuple[int, dict[str, str]]:
    if db_ok:
        return 200, {"status": "ok", "db": "ok"}
    return 503, {"status": "degraded", "db": "unavailable"}
