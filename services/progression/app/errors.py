"""Every non-2xx response is {"error": "<snake_code>", "message": "..."} (spec §3)."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger(__name__)

# The detail FastAPI gives the HTTPException it raises when it can't read a request body.
BODY_PARSE_ERROR = "There was an error parsing the body"


class ApiError(Exception):
    def __init__(self, status: int, error: str, message: str) -> None:
        self.status, self.error, self.message = status, error, message


def error_body(error: str, message: str) -> dict[str, str]:
    return {"error": error, "message": message}


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(error_body(exc.error, exc.message), status_code=exc.status)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code == 400 and exc.detail == BODY_PARSE_ERROR:
            # FastAPI's answer to a body that isn't valid UTF-8. Spec §3: a malformed
            # request is 422 validation_error, the same as malformed JSON.
            return JSONResponse(
                error_body("validation_error", "Invalid request: the body is not valid JSON"),
                status_code=422,
            )
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
        # Keep the exception's headers, e.g. `Allow` on a 405.
        return JSONResponse(
            error_body(code, str(exc.detail)), status_code=exc.status_code, headers=exc.headers
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {}
        where = ".".join(str(p) for p in first.get("loc", []))
        message = f"Invalid request: {where} {first.get('msg', '')}".strip()
        return JSONResponse(error_body("validation_error", message), status_code=422)


class CatchAllMiddleware:
    """Innermost middleware: turns unexpected exceptions into the spec §3 500 body.

    It sits inside CORSMiddleware, so the 500 still carries the CORS headers and the
    browser can read it. (A FastAPI `exception_handler(Exception)` runs outside CORS.)
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_wrapper(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            log.exception("unhandled error")
            if started:
                raise
            body = error_body("internal", "Something broke on our side.")
            await JSONResponse(body, status_code=500)(scope, receive, send)
