from collections.abc import Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import health, saves
from app.clients.catalog import ContentSource, HttpContent
from app.config import SERVICE_NAME, load_settings
from app.errors import CatchAllMiddleware, register_error_handlers
from app.logging_setup import RequestLogMiddleware, configure_logging
from app.migrate import run_migrations
from app.repo.saves import SaveStore, SqlSaveStore


def utc_now_ms() -> datetime:
    """Now, cut to whole milliseconds: pymssql stores datetimes with milliseconds, so a
    finer `now` would be stored a fraction of a millisecond earlier than the one the
    request used."""
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def create_app(
    run_migrations_on_startup: bool = True,
    db_ping: Callable[[], bool] | None = None,
    save_store: SaveStore | None = None,
    clock: Callable[[], datetime] | None = None,
    content: ContentSource | None = None,
) -> FastAPI:
    settings = load_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if run_migrations_on_startup:
            run_migrations(settings)
        yield
        close = getattr(app.state.content, "close", None)
        if close:
            close()  # the catalog client's open connections

    app = FastAPI(title=SERVICE_NAME, lifespan=lifespan)
    app.state.db_ping = db_ping or health.default_db_ping(settings)
    app.state.save_store = save_store or SqlSaveStore(settings)
    # The server's UTC clock measures the real time between two saves.
    app.state.clock = clock or utc_now_ms
    app.state.content = content or HttpContent(
        settings.catalog_url, settings.catalog_timeout_seconds
    )

    # The middleware added last runs first: RequestLog → CORS → CatchAll → routes.
    app.add_middleware(CatchAllMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["Content-Type"],
    )
    app.add_middleware(RequestLogMiddleware)
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(saves.router)
    return app


app = create_app()
