from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.db import ping
from app.domain.health import health_response

router = APIRouter()


@router.get("/health")
def health(request: Request) -> JSONResponse:
    status, body = health_response(request.app.state.db_ping())
    return JSONResponse(body, status_code=status)


def default_db_ping(settings):
    return lambda: ping(settings)
