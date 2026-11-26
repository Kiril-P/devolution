from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import games, health
from app.clients.catalog import Catalog, HttpCatalog
from app.config import SERVICE_NAME, load_settings
from app.errors import CatchAllMiddleware, register_error_handlers
from app.logging_setup import RequestLogMiddleware, configure_logging
from app.migrate import run_migrations
from app.repo.games import GameStore, SqlGameStore


def utc_now_ms() -> datetime:
    """Now, cut to whole milliseconds: pymssql stores datetimes with milliseconds, so a
    finer `now` would be settled up to and then stored a fraction of a millisecond
    earlier, and the next request would count that fraction again (spec §4.4)."""
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def create_app(
    run_migrations_on_startup: bool = True,
    db_ping: Callable[[], bool] | None = None,
    game_store: GameStore | None = None,
    clock: Callable[[], datetime] | None = None,
    catalog: Catalog | None = None,
) -> FastAPI:
    settings = load_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if run_migrations_on_startup:
            run_migrations(settings)
        yield
        close = getattr(app.state.catalog, "close", None)
        if close:
            close()  # the catalog client's open connections

    app = FastAPI(title=SERVICE_NAME, lifespan=lifespan)
    app.state.db_ping = db_ping or health.default_db_ping(settings)
    app.state.game_store = game_store or SqlGameStore(settings)
    # The server's UTC clock is the only clock the rules use (spec §4.4).
    app.state.clock = clock or utc_now_ms
    app.state.catalog = catalog or HttpCatalog(
        settings.catalog_url, settings.catalog_timeout_seconds
    )

    # The middleware added last runs first: RequestLog → CORS → CatchAll → routes.
    app.add_middleware(CatchAllMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
    )
    app.add_middleware(RequestLogMiddleware)
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(games.router)
    return app


app = create_app()
