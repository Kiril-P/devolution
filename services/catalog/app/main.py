from collections.abc import Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import catalog, health
from app.config import SERVICE_NAME, load_settings
from app.errors import CatchAllMiddleware, register_error_handlers
from app.logging_setup import RequestLogMiddleware, configure_logging
from app.migrate import run_migrations
from app.repo.catalog import SqlCatalogRepo


def create_app(
    run_migrations_on_startup: bool = True,
    db_ping: Callable[[], bool] | None = None,
    repo=None,
) -> FastAPI:
    settings = load_settings()
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        if run_migrations_on_startup:
            run_migrations(settings)
        yield

    app = FastAPI(title=SERVICE_NAME, lifespan=lifespan)
    app.state.db_ping = db_ping or health.default_db_ping(settings)
    # Unit tests pass the in-memory fake from tests/fakes.py.
    app.state.repo = repo or SqlCatalogRepo(settings)
    app.state.admin_key = settings.admin_key

    # The middleware added last runs first: RequestLog → CORS → CatchAll → routes.
    app.add_middleware(CatchAllMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type", "X-Admin-Key"],
    )
    app.add_middleware(RequestLogMiddleware)
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(catalog.router)
    return app


app = create_app()
