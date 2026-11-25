"""One JSON line per request on stdout (spec §3). Never logs bodies or headers."""

import json
import logging
import sys
import time

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import SERVICE_NAME

request_log = logging.getLogger("request")


def configure_logging(level: str) -> None:
    # App/startup logs go to stderr; request lines go to stdout as raw JSON.
    logging.basicConfig(level=level, stream=sys.stderr, format="%(levelname)s %(name)s %(message)s")
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    request_log.handlers = [handler]
    request_log.propagate = False
    request_log.setLevel(logging.INFO)
    # httpx logs every outgoing request at INFO; keep the log to one JSON line per request.
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)


def build_log_line(
    method: str, path: str, route: str | None, status: int, duration_ms: float
) -> str:
    return json.dumps(
        {
            "svc": SERVICE_NAME,
            "method": method,
            "path": path,
            "route": route or path,
            "status": status,
            "duration_ms": round(duration_ms, 1),
        }
    )


class RequestLogMiddleware:
    """Pure ASGI middleware, so it sees the final status even for unhandled errors."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        start = time.perf_counter()
        status = 500

        async def send_wrapper(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            route = getattr(scope.get("route"), "path", None)
            duration_ms = (time.perf_counter() - start) * 1000
            request_log.info(
                build_log_line(scope["method"], scope["path"], route, status, duration_ms)
            )
