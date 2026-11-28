"""Playtest telemetry: projects started and cancelled, the browser's own events
(POST /telemetry/client), one game's events, and the new summary sections."""

import copy
import json
from datetime import timedelta

from fastapi.testclient import TestClient

from app.api.telemetry import Limiter
from app.domain import telemetry
from app.domain.saves import new_save
from app.main import create_app
from tests.fakes import T0, FakeClock, FakeContent, MemoryEventStore, MemorySaveStore, load_content

C = load_content()
SID = "4f1c2a3e-0000-4000-8000-000000000001"


def project(pid: str, kind: str = "contract", loc: int = 100, done: int = 0) -> dict:
    offer = {"tier": "small"} if kind == "contract" else None
    return {
        "id": pid,
        "kind": kind,
        "loc": loc,
        "done": done,
        "contract": {"offer": offer} if offer else None,
        "app": {"size": "medium"} if kind == "app" else None,
    }


def test_projects_started_and_cancelled():
    save = new_save(SID, 7, C)
    prev = copy.deepcopy(save) | {"projects": [project("p1", done=40), project("p2", done=100)]}
    nxt = copy.deepcopy(save) | {"day": 2, "projects": [project("p3", "app", loc=500)]}
    events = {e["type"]: e for e in telemetry.events_between(C, prev, nxt)}
    started, cancelled = events["project_started"]["data"], events["project_cancelled"]["data"]
    assert (started["id"], started["kind"], started["tier"], started["loc"]) == (
        "p3",
        "app",
        "medium",
        500,
    )
    # p1 left unfinished: cancelled. p2 was finished: delivered, not cancelled.
    assert (cancelled["id"], cancelled["tier"], cancelled["done"]) == ("p1", "small", 0.4)
    kinds = [e["type"] for e in telemetry.events_between(C, prev, nxt)]
    assert kinds.count("project_cancelled") == 1


def test_client_events_are_checked_and_flattened():
    save = new_save(SID, 7, C)
    batch = [
        {"type": "window_opened", "ms_ago": 5, "data": {"window": "upgrades", "session": "x"}},
        {"type": "client_error", "data": {"message": "e" * 500, "line": 3}},
    ]
    (a, ea), (b, eb) = telemetry.client_events(C, save, "s1", batch)
    assert (a, b) == (5, 0)
    assert ea["type"] == "window_opened" and ea["data"]["window"] == "upgrades"
    assert ea["data"]["session"] == "s1"  # the batch's session wins
    assert len(eb["data"]["message"]) == telemetry.MAX_CLIENT_STRING
    assert ea["data"]["cash"] == save["cash"] and ea["level"] == 1


def test_client_events_refuse_what_is_not_on_the_list():
    save = new_save(SID, 7, C)
    bad = [
        [],
        [{"type": "level_up"}],
        [{"type": "window_opened", "data": {"nested": {"a": 1}}}],
        [{"type": "window_opened", "data": {str(i): i for i in range(13)}}],
        [{"type": "window_opened", "ms_ago": -1}],
        [{"type": "window_opened"}] * 51,
        "nope",
    ]
    for batch in bad:
        try:
            telemetry.client_events(C, save, "s", batch)
        except ValueError:
            continue
        raise AssertionError(f"accepted {batch!r}")
    ((ago, _),) = telemetry.client_events(C, save, "s", [{"type": "session_end", "ms_ago": 10**9}])
    assert ago == telemetry.MAX_CLIENT_AGE_MS


def test_limiter_counts_per_game_per_minute():
    now = [0.0]
    limit = Limiter(10, clock=lambda: now[0])
    assert limit.allow("a", 6) and limit.allow("a", 4) and not limit.allow("a", 1)
    assert limit.allow("b", 10)
    now[0] = 61
    assert limit.allow("a", 10)


# ---------------------------------------------------------------- the endpoints


def make(events: MemoryEventStore) -> tuple[TestClient, FakeClock]:
    clock = FakeClock()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        clock=clock,
        content=FakeContent(),
        event_store=events,
    )
    return TestClient(app), clock


def post(client: TestClient, sid: str, events: list, session: str = "sess-1"):
    return client.post(
        "/telemetry/client", json={"save_id": sid, "session": session, "events": events}
    )


def test_client_endpoint_stores_events_for_a_real_save():
    events = MemoryEventStore()
    client, _ = make(events)
    sid = client.post("/saves").json()["id"]
    res = post(
        client,
        sid,
        [
            {"type": "session_start", "data": {"w": 1440, "h": 900}},
            {"type": "window_opened", "ms_ago": 2000, "data": {"window": "upgrades"}},
        ],
    )
    assert res.status_code == 202 and res.json() == {"stored": 2}
    game, at, e = events.rows[-1]
    assert game == telemetry.game_key(sid) and e["type"] == "window_opened"
    assert at == T0 - timedelta(seconds=2)  # its own time, not the batch's
    assert sid not in json.dumps([r[2] for r in events.rows])


def test_client_endpoint_refusals():
    events = MemoryEventStore()
    client, _ = make(events)
    sid = client.post("/saves").json()["id"]
    unknown = "4f1c2a3e-0000-4000-8000-0000000000ff"
    assert post(client, unknown, [{"type": "session_start"}]).status_code == 404
    assert post(client, "not-a-uuid", [{"type": "session_start"}]).status_code == 404
    assert post(client, sid, [{"type": "level_up"}]).status_code == 422
    assert post(client, sid, [{"type": "session_start"}], session="").status_code == 422
    huge = [{"type": "client_error", "data": {"message": "x" * 200}}] * 50
    assert post(client, sid, huge * 4).status_code == 413
    assert client.post("/telemetry/client", content=b"[1]").status_code == 422
    ok = [{"type": "session_ping"}] * 50
    assert [post(client, sid, ok).status_code for _ in range(3)] == [202, 202, 429]


def test_events_and_summary_for_one_game():
    events = MemoryEventStore()
    client, clock = make(events)
    a = client.post("/saves").json()["id"]
    b = client.post("/saves").json()["id"]
    post(client, a, [{"type": "session_start"}, {"type": "window_opened", "data": {"window": "w"}}])
    clock.advance(60)
    post(client, a, [{"type": "session_ping", "data": {"active": 50, "idle": 10, "hidden": 0}}])
    post(
        client,
        a,
        [{"type": "session_end", "data": {"active": 120, "idle": 60, "hidden": 30}}],
    )
    post(client, b, [{"type": "client_error", "data": {"message": "boom"}}])
    key = telemetry.game_key(a)
    res = client.get(f"/telemetry/events?game={key}")
    assert {e["game"] for e in res.json()["events"]} == {key}
    assert len(res.json()["events"]) == 5  # game_started + 4
    assert client.get("/telemetry/events?game=nothex").status_code == 422

    one = client.get(f"/telemetry/summary?game={key}").json()
    assert one["game"] == key and one["games"] == 1
    assert one["sessions"]["started"] == 1 and one["sessions"]["measured"] == 1
    assert one["sessions"]["active"]["median"] == 2.0  # the end's total, in minutes
    assert one["windows"] == {"w": 1} and one["client_errors"] == {}
    every = client.get("/telemetry/summary").json()
    assert every["games"] == 2 and every["client_errors"] == {"boom": 1}


def test_summary_projects_section():
    rows = [
        {"game": "g", "type": t, "at": T0, "day": 0, "level": 1, "data": d}
        for t, d in [
            ("project_started", {"kind": "contract", "tier": "small"}),
            ("project_started", {"kind": "contract", "tier": "small"}),
            ("project_cancelled", {"kind": "contract", "tier": "small"}),
            ("project_started", {"kind": "app", "tier": "large"}),
        ]
    ]
    assert telemetry.summarize(rows)["projects"] == {
        "app:large": {"started": 1, "cancelled": 0},
        "contract:small": {"started": 2, "cancelled": 1},
    }
