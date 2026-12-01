"""The game's content (definitions) from catalog: `GET {CATALOG_URL}/content`.

The validator needs the definitions to check every save. They change rarely, so the last
good copy is kept for TTL seconds. When catalog can't be reached or answers with
something that isn't content, progression keeps using the last good copy, or, before it
ever had one, the defaults bundled with the service (app/domain/default_content.json,
a copy of services/progression/tests/fixtures/content.json). Saving never fails because
catalog is down.
"""

import json
import logging
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

import httpx2 as httpx

log = logging.getLogger(__name__)

DEFAULT_CONTENT_PATH = Path(__file__).resolve().parent.parent / "domain" / "default_content.json"
TTL_SECONDS = 60.0
# The lists and objects the validator reads; anything else catalog serves is ignored.
REQUIRED = {
    "balance": dict,
    "roles": list,
    "offices": list,
    "upgrades": list,
    "genres": list,
    "topics": list,
    "platforms": list,
    "features": list,
    "contracts": list,
    "rivals": list,
    "events": list,
    "achievements": list,
}


class ContentSource(Protocol):
    def get(self) -> dict: ...


# The balance numbers the validator divides by or indexes with: content without them
# would make every save fail, so it never replaces the last good copy.
REQUIRED_BALANCE = ("start_year", "seconds_per_day", "days_per_month", "apps", "contracts")


def load_default_content() -> dict:
    return json.loads(DEFAULT_CONTENT_PATH.read_text(encoding="utf-8"))


def looks_like_content(body) -> bool:
    if not isinstance(body, dict):
        return False
    if not all(isinstance(body.get(k), t) for k, t in REQUIRED.items()):
        return False
    return all(k in body["balance"] for k in REQUIRED_BALANCE) and bool(body["offices"])


class CatalogUnavailable(Exception):
    pass


class HttpContent:
    """Content from catalog, cached for `ttl` seconds. Only one request at a time asks
    catalog; the others meanwhile use the copy they have."""

    def __init__(
        self,
        base_url: str,
        timeout: float,
        transport: httpx.BaseTransport | None = None,
        ttl: float = TTL_SECONDS,
        clock: Callable[[], float] = time.monotonic,
        default: Callable[[], dict] = load_default_content,
    ) -> None:
        self.timeout = timeout
        self.ttl = ttl
        self.clock = clock
        self.default = default
        # Each phase (connect, every read) gets half the budget, and the body loop checks
        # the total, so a slow connect followed by a slow body stays close to `timeout`.
        self.client = httpx.Client(base_url=base_url, timeout=timeout / 2, transport=transport)
        self.lock = threading.Lock()
        self.content: dict | None = None
        self.fresh_until = -float("inf")
        self.last_forced = -float("inf")

    def close(self) -> None:
        self.client.close()

    def get(self) -> dict:
        if self.content is not None and self.clock() < self.fresh_until:
            return self.content
        if not self.lock.acquire(blocking=self.content is None):
            return self.content  # someone else is asking catalog right now
        try:
            if self.content is None or self.clock() >= self.fresh_until:
                self._refresh()
            return self.content
        finally:
            self.lock.release()

    def refresh(self, every: float = 5.0) -> dict | None:
        """Ask catalog now, ignoring the cache (at most once every `every` seconds, so a
        stream of refused saves can't hammer it). The new content, or None."""
        now = self.clock()
        if now - self.last_forced < every or not self.lock.acquire(blocking=False):
            return None
        try:
            self.last_forced = now
            content = self._fetch()
            self.content = content
            self.fresh_until = now + self.ttl
            return content
        except CatalogUnavailable:
            return None
        finally:
            self.lock.release()

    def _refresh(self) -> None:
        # Fresh or not, don't ask again for `ttl` seconds: a down catalog costs one
        # timeout a minute, not one per save.
        self.fresh_until = self.clock() + self.ttl
        try:
            self.content = self._fetch()
        except CatalogUnavailable as exc:
            log.warning("catalog content unavailable (%s), using the %s copy", exc,
                        "last" if self.content is not None else "bundled")  # fmt: skip
            if self.content is None:
                self.content = self.default()

    def _fetch(self) -> dict:
        """Read the whole body before `timeout` seconds pass (httpx's own timeouts are
        per phase, so a body that drips in could take much longer)."""
        deadline = time.monotonic() + self.timeout
        try:
            with self.client.stream("GET", "/content") as res:
                body = bytearray()
                for chunk in res.iter_bytes():
                    if time.monotonic() > deadline:
                        raise CatalogUnavailable(f"no answer in {self.timeout} s")
                    body += chunk
                status = res.status_code
        except httpx.HTTPError as exc:
            raise CatalogUnavailable(type(exc).__name__) from exc
        if status != 200:
            raise CatalogUnavailable(f"HTTP {status}")
        try:
            content = json.loads(bytes(body), parse_constant=_no_constants)
        except ValueError as exc:
            raise CatalogUnavailable("the body is not JSON") from exc
        if not looks_like_content(content):
            raise CatalogUnavailable("the body is not content")
        return content


def _no_constants(name: str):
    raise ValueError(f"{name} is not JSON")
