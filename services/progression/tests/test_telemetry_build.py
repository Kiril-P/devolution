"""Which build each telemetry event came from, the `?build=` filter, and smoke-test games
left out of the summary."""

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.domain import telemetry
from app.main import create_app
from tests.fakes import T0, FakeClock, FakeContent, MemoryEventStore, MemorySaveStore


def make(events: MemoryEventStore, build: str | None = "abc1234") -> TestClient:
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        clock=FakeClock(),
        content=FakeContent(),
        event_store=events,
        build=build,
    )
    return TestClient(app)


def post(client: TestClient, sid: str, events: list, **extra):
    body = {"save_id": sid, "session": "sess-1", "events": events, **extra}
    return client.post("/telemetry/client", json=body)


def row(game: str, kind: str, **data) -> dict:
    return {"game": game, "type": kind, "at": T0, "day": 0, "level": 1, "data": data}


def test_build_comes_from_app_build_or_is_dev(monkeypatch):
    monkeypatch.delenv("APP_BUILD", raising=False)
    assert load_settings().build == "dev"
    monkeypatch.setenv("APP_BUILD", " 1a2b3c4 ")
    assert load_settings().build == "1a2b3c4"


def test_valid_builds():
    for ok in ("dev", "1a2b3c4", "v1.2_rc-3", "x" * 40):
        assert telemetry.valid_build(ok)
    for bad in ("", "x" * 41, "a b", "a/b", "<script>", 7, None):
        assert not telemetry.valid_build(bad)


def test_stamped_adds_the_build_and_keeps_the_rest():
    events = [{"type": "hired", "day": 1, "level": 1, "data": {"n": 1, "build": "fake"}}]
    out = telemetry.stamped(events, "abc1234", smoke=True)
    assert out[0]["data"] == {"n": 1, "build": "abc1234", "smoke": True}
    assert events[0]["data"]["build"] == "fake"  # the input is not changed


def test_save_events_carry_the_server_build():
    events = MemoryEventStore()
    client = make(events)
    client.post("/saves")
    (_, _, started), *_ = events.rows
    assert started["type"] == "game_started" and started["data"]["build"] == "abc1234"
    assert "smoke" not in started["data"]


def test_smoke_header_only_marks_the_game_started_event():
    events = MemoryEventStore()
    client = make(events)
    res = client.post("/saves", headers={"X-Devolution-Smoke": "1"})
    assert res.status_code == 201 and res.json()["revision"] == 1
    assert events.rows[-1][2]["data"]["smoke"] is True
    client.post("/saves", headers={"X-Devolution-Smoke": "yes"})  # only "1" counts
    assert "smoke" not in events.rows[-1][2]["data"]


def test_client_events_carry_the_build_and_a_differing_client_build():
    events = MemoryEventStore()
    client = make(events)
    sid = client.post("/saves").json()["id"]
    same = [{"type": "session_start", "data": {"build": "x", "smoke": True}}]
    assert post(client, sid, same, build="abc1234").status_code == 202
    data = events.rows[-1][2]["data"]
    assert data["build"] == "abc1234" and data["session"] == "sess-1"
    assert "smoke" not in data and "client_build" not in data  # the browser can't set them
    assert post(client, sid, [{"type": "session_start"}], build="old9999").status_code == 202
    data = events.rows[-1][2]["data"]
    assert data["build"] == "abc1234" and data["client_build"] == "old9999"
    assert post(client, sid, [{"type": "session_start"}]).status_code == 202  # older bundles
    assert "client_build" not in events.rows[-1][2]["data"]


@pytest.mark.parametrize("bad", ["", "x" * 41, "a b", 12, ["dev"]])
def test_client_build_is_validated(bad):
    events = MemoryEventStore()
    client = make(events)
    sid = client.post("/saves").json()["id"]
    res = post(client, sid, [{"type": "session_start"}], build=bad)
    assert res.status_code == 422 and res.json()["error"] == "validation_error"


def test_summary_builds_breakdown():
    rows = [
        row("g1", "game_started", build="aaa1111"),
        row("g1", "hired", build="aaa1111"),
        row("g2", "game_started", build="bbb2222"),
        row("g0", "game_started"),  # before builds were recorded
    ]
    assert telemetry.summarize(rows)["builds"] == {
        "aaa1111": {"games": 1, "events": 2},
        "bbb2222": {"games": 1, "events": 1},
        "unknown": {"games": 1, "events": 1},
    }


def test_smoke_games():
    rows = [
        row("g1", "game_started", smoke=True),
        row("g2", "game_started"),
        row("g3", "session_start", smoke=True),  # only game_started counts
    ]
    assert telemetry.smoke_games(rows) == {"g1"}


def test_summary_and_events_filter_by_build_and_drop_smoke_games():
    events = MemoryEventStore()
    old, new = make(events, build="old1111"), make(events, build="new2222")
    old.post("/saves")
    new.post("/saves")
    new.post("/saves", headers={"X-Devolution-Smoke": "1"})

    out = new.get("/telemetry/summary").json()
    assert out["games"] == 2 and out["smoke_games"] == 1 and out["include_smoke"] is False
    assert out["builds"] == {
        "new2222": {"games": 1, "events": 1},
        "old1111": {"games": 1, "events": 1},
    }
    every = new.get("/telemetry/summary", params={"include_smoke": 1}).json()
    assert every["games"] == 3 and every["builds"]["new2222"]["games"] == 2

    one = new.get("/telemetry/summary", params={"build": "old1111"}).json()
    assert one["build"] == "old1111" and one["games"] == 1 and list(one["builds"]) == ["old1111"]
    rows = new.get("/telemetry/events", params={"build": "new2222"}).json()["events"]
    assert len(rows) == 2 and {r["data"]["build"] for r in rows} == {"new2222"}

    for path in ("/telemetry/summary", "/telemetry/events"):
        res = new.get(path, params={"build": "not a build"})
        assert res.status_code == 422 and res.json()["error"] == "validation_error"
