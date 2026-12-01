"""HttpContent: GET /content from catalog, cached for 60 s, with fallbacks."""

import json
import logging

import httpx2 as httpx
import pytest

from app.clients.catalog import HttpContent, load_default_content, looks_like_content
from app.main import create_app
from tests.fakes import FakeContent, MemorySaveStore, load_content

CONTENT = load_content()


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make(handler) -> tuple[HttpContent, list[str], Clock]:
    calls: list[str] = []
    clock = Clock()

    def record(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return handler(request)

    source = HttpContent(
        "http://catalog:8000",
        timeout=2.0,
        transport=httpx.MockTransport(record),
        clock=clock,
        default=lambda: {"bundled": True},
    )
    return source, calls, clock


def serve(content: dict):
    return lambda request: httpx.Response(200, json=content)


def test_the_bundled_default_is_the_fixture():
    assert load_default_content() == CONTENT
    assert looks_like_content(CONTENT)


def test_reads_content_once_per_minute():
    source, calls, clock = make(serve(CONTENT))
    assert source.get() == CONTENT
    clock.now += 59
    assert source.get() == CONTENT
    assert calls == ["/content"]
    clock.now += 2
    source.get()
    assert calls == ["/content", "/content"]


def unavailable_handlers():
    def raise_(exc):
        def handler(request):
            raise exc

        return handler

    return [
        lambda request: httpx.Response(500, json={"error": "internal"}),
        lambda request: httpx.Response(404, json={"error": "not_found"}),
        lambda request: httpx.Response(200, content=b"not json"),
        lambda request: httpx.Response(200, content=b'{"balance": NaN}'),
        lambda request: httpx.Response(200, json={"roles": []}),
        lambda request: httpx.Response(200, json=[1, 2]),
        raise_(httpx.ConnectError("refused")),
        raise_(httpx.ReadTimeout("slow")),
    ]


@pytest.mark.parametrize("handler", unavailable_handlers())
def test_without_a_good_copy_the_bundled_default_is_used(handler):
    source, _, _ = make(handler)
    assert source.get() == {"bundled": True}


@pytest.mark.parametrize("handler", unavailable_handlers())
def test_when_catalog_fails_the_last_good_copy_is_kept(handler):
    answers = [serve(CONTENT), handler]
    source, calls, clock = make(lambda request: answers[min(len(calls), 2) - 1](request))
    assert source.get() == CONTENT
    clock.now += 61
    assert source.get() == CONTENT
    assert len(calls) == 2


def test_a_failure_waits_a_minute_before_asking_again(caplog):
    source, calls, clock = make(lambda request: httpx.Response(503))
    with caplog.at_level(logging.WARNING):
        source.get()
        source.get()
    assert calls == ["/content"]
    assert "catalog content unavailable" in caplog.text
    clock.now += 61
    source.get()
    assert len(calls) == 2


def test_new_content_replaces_the_cached_copy():
    versions = [CONTENT, {**CONTENT, "achievements": []}]
    source, calls, clock = make(lambda request: httpx.Response(200, json=versions[len(calls) - 1]))
    assert source.get()["achievements"] == CONTENT["achievements"]
    clock.now += 61
    assert source.get()["achievements"] == []


def test_a_dripping_body_is_abandoned_at_the_deadline(monkeypatch):
    body = json.dumps(CONTENT).encode()

    class Drip(httpx.SyncByteStream):
        def __iter__(self):  # good content, but the second half comes too late
            yield body[:100]
            yield body[100:]

        def close(self):
            pass

    source, _, _ = make(lambda request: httpx.Response(200, stream=Drip()))
    ticks = iter([0.0, 0.0, 5.0, 5.0])
    monkeypatch.setattr("app.clients.catalog.time.monotonic", lambda: next(ticks, 10.0))
    assert source.get() == {"bundled": True}


def test_a_request_while_another_is_refreshing_uses_the_copy_it_has():
    source, calls, clock = make(serve(CONTENT))
    source.get()
    clock.now += 61
    source.lock.acquire()  # someone else is asking catalog
    try:
        assert source.get() == CONTENT
    finally:
        source.lock.release()
    assert calls == ["/content"]


def test_the_app_closes_the_catalog_client_on_shutdown():
    closed = []

    class Closing(FakeContent):
        def close(self):
            closed.append(True)

    from fastapi.testclient import TestClient

    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        content=Closing(),
    )
    with TestClient(app):
        pass
    assert closed == [True]


def test_the_real_client_closes():
    source = HttpContent("http://catalog:8000", 2.0)
    source.close()
    assert source.client.is_closed


def test_httpx_request_lines_stay_out_of_the_log(capsys):
    create_app(run_migrations_on_startup=False, db_ping=lambda: True, content=FakeContent())
    source, _, _ = make(serve(CONTENT))
    source.get()
    out = capsys.readouterr().out
    assert "HTTP Request" not in out
    assert all(json.loads(line) for line in out.splitlines() if line.startswith("{"))


def test_content_without_the_balance_numbers_never_replaces_a_good_copy():
    broken = {**CONTENT, "balance": {}}
    assert not looks_like_content(broken)
    assert not looks_like_content({**CONTENT, "offices": []})


def test_refresh_asks_catalog_now_but_not_twice_in_five_seconds():
    source, calls, clock = make(serve(CONTENT))
    source.get()
    assert source.refresh() == CONTENT
    assert source.refresh() is None
    clock.now += 6
    assert source.refresh() == CONTENT
    assert calls == ["/content"] * 3


def test_refresh_returns_none_when_catalog_is_down():
    source, _, _ = make(lambda request: httpx.Response(503))
    assert source.refresh() is None
