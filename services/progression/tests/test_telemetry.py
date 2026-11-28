"""Balancing telemetry (#126): events from save pairs, and the endpoints writing them."""

import copy
import json

import pytest
from fastapi.testclient import TestClient

from app.domain import telemetry
from app.domain.saves import new_save, xp_for
from app.main import create_app
from tests.fakes import (
    FIXTURES,
    FakeClock,
    FakeContent,
    MemoryEventStore,
    MemorySaveStore,
    load_content,
    past_the_opening,
)

C = load_content()
ENGINE = json.loads((FIXTURES / "engine_transitions.json").read_text(encoding="utf-8"))
SID = "4f1c2a3e-0000-4000-8000-000000000001"


def start() -> dict:
    return new_save(SID, 7, C)


def after(save: dict, **changes) -> dict:
    nxt = copy.deepcopy(save)
    nxt.update(changes)
    return nxt


def types(events: list[dict]) -> list[str]:
    return [e["type"] for e in events]


def test_game_key_is_stable_short_and_not_the_id():
    key = telemetry.game_key(SID)
    assert key == telemetry.game_key(SID) and len(key) == 12
    assert key not in SID and key != telemetry.game_key(SID[:-1] + "2")


def test_nothing_happened_means_no_events():
    save = start()
    assert telemetry.events_between(C, save, after(save, day=1)) == []


def test_every_event_carries_the_studio_state():
    save = start()
    nxt = after(save, day=3, staff={"intern": 2}, cash=1500)
    (hired,) = telemetry.events_between(C, save, nxt)
    assert hired == {
        "type": "hired",
        "day": 3,
        "level": 1,
        "data": {"cash": 1500, "xp": 0, "office": 1, "team": 2, "role": "intern", "n": 2},
    }


def test_level_office_and_strike_changes():
    save = after(start(), staff={"intern": 3})
    nxt = after(save, xp=xp_for(C, 3), office=2, strike=True)
    events = telemetry.events_between(C, save, nxt)
    assert types(events) == ["level_up", "office_moved", "strike_started"]
    assert events[0]["data"]["from"] == 1 and events[0]["data"]["to"] == 3
    assert events[0]["level"] == 3
    assert (events[1]["data"]["from"], events[1]["data"]["to"]) == (1, 2)
    assert types(telemetry.events_between(C, nxt, after(nxt, strike=False))) == ["strike_ended"]


def test_hires_and_lay_offs_per_role():
    save = after(start(), staff={"intern": 3, "junior-dev": 1})
    nxt = after(save, staff={"intern": 1, "senior-dev": 2})
    events = telemetry.events_between(C, save, nxt)
    assert [(e["type"], e["data"]["role"], e["data"]["n"]) for e in events] == [
        ("let_go", "intern", 2),
        ("let_go", "junior-dev", 1),
        ("hired", "senior-dev", 2),
    ]


def test_new_purchases_only():
    save = after(start(), upgrades=["a"], unlocked=["genre:x"], achievements=["hello-world"])
    nxt = after(
        save,
        upgrades=["a", "b", "c"],
        unlocked=["genre:x", "topic:y"],
        researched=["rpg"],
        achievements=["hello-world", "shipped-it"],
    )
    got = [(e["type"], e["data"]["id"]) for e in telemetry.events_between(C, save, nxt)]
    assert got == [
        ("upgrade_bought", "b"),
        ("upgrade_bought", "c"),
        ("unlock_bought", "topic:y"),
        ("researched", "rpg"),
        ("achievement", "shipped-it"),
    ]


def test_contracts_and_shipped_apps():
    save = start()
    app = {
        "id": "a4",
        "spec": {
            "size": "small",
            "genre": "game",
            "topic": "space",
            "platforms": ["pc"],
            "features": ["cloud", "chat"],
            "model": "paid",
            "sequel_of": None,
        },
        "review": 7.5,
        "appeal": 1.2,
        "lifetime": 9000,
        "open_bugs": 1,
    }
    stats = {**save["stats"], "contracts_done": 2}
    events = telemetry.events_between(C, save, after(save, stats=stats, apps=[app]))
    assert types(events) == ["contract_delivered", "app_shipped"]
    assert events[0]["data"]["n"] == 2
    shipped = events[1]["data"]
    assert (shipped["size"], shipped["genre"], shipped["platforms"], shipped["features"]) == (
        "small",
        "game",
        1,
        2,
    )
    assert shipped["sequel"] is False and shipped["review"] == 7.5
    # The same app on the next save is not shipped again.
    nxt = after(save, apps=[app])
    assert telemetry.events_between(C, nxt, after(nxt, day=1)) == []


def test_one_month_snapshot_when_the_month_turns():
    save = after(start(), day=29.5)
    (month,) = telemetry.events_between(C, save, after(save, day=31, bank=40))
    assert month["type"] == "month"
    assert (month["data"]["month"], month["data"]["bank"]) == (1, 40)
    assert telemetry.events_between(C, after(save, day=31), after(save, day=59)) == []


def test_rejected_saves_keep_a_few_short_problems():
    problems = [f"cash: problem {i} " + "x" * 300 for i in range(8)]
    (rejected,) = telemetry.save_rejected(C, start(), problems)
    assert rejected["type"] == "save_rejected"
    assert rejected["data"]["count"] == 8
    kept = rejected["data"]["problems"]
    assert len(kept) == telemetry.MAX_PROBLEMS
    assert all(len(p) == telemetry.MAX_PROBLEM_CHARS for p in kept)


@pytest.mark.parametrize("pair", ENGINE["transitions"], ids=lambda p: f"day{p['prev']['day']:.0f}")
def test_real_engine_saves_give_well_formed_events_without_save_ids(pair):
    events = telemetry.events_between(C, pair["prev"], pair["next"])
    text = json.dumps(events, allow_nan=False)
    assert pair["next"]["id"] not in text
    for e in events:
        assert set(e) == {"type", "day", "level", "data"}
        assert len(e["type"]) <= 30  # the column's size


# ---------------------------------------------------------------- the endpoints


def client_with(events: MemoryEventStore):
    clock, store = FakeClock(), MemorySaveStore()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=store,
        clock=clock,
        content=FakeContent(),
        event_store=events,
    )
    return TestClient(app), clock, store


def played(save: dict, seconds: float, **changes) -> dict:
    nxt = after(save, day=save["day"] + seconds / 2, **changes)
    nxt["paid_month"] = int(nxt["day"] // 30)
    return nxt


def test_endpoints_record_new_games_accepted_and_rejected_saves():
    events = MemoryEventStore()
    client, clock, store = client_with(events)
    body = client.post("/saves").json()
    clock.advance(10)
    nxt = played(past_the_opening(store, body["id"]), 10, cash=1600, staff={"intern": 1})
    assert client.put(f"/saves/{body['id']}", json={"revision": 1, "save": nxt}).status_code == 200
    clock.advance(10)
    cheat = played(nxt, 10, cash=1e9)
    assert (
        client.put(f"/saves/{body['id']}", json={"revision": 2, "save": cheat}).status_code == 422
    )
    assert events.types() == ["game_started", "hired", "save_rejected"]
    key = telemetry.game_key(body["id"])
    assert all(game == key for game, _, _ in events.rows)
    assert events.rows[-1][1] == clock.now
    assert body["id"] not in json.dumps([e for _, _, e in events.rows])


def test_a_stale_save_records_nothing():
    events = MemoryEventStore()
    client, clock, store = client_with(events)
    body = client.post("/saves").json()
    clock.advance(10)
    nxt = played(past_the_opening(store, body["id"]), 10, staff={"intern": 1}, cash=1600)
    client.put(f"/saves/{body['id']}", json={"revision": 1, "save": nxt})
    stale = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": nxt})
    assert stale.status_code == 409
    assert events.types() == ["game_started", "hired"]


def test_a_broken_event_store_never_breaks_saving(caplog):
    client, clock, store = client_with(MemoryEventStore(broken=True))
    body = client.post("/saves").json()
    assert body["revision"] == 1
    clock.advance(10)
    nxt = played(past_the_opening(store, body["id"]), 10, staff={"intern": 1}, cash=1600)
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": nxt})
    assert res.json() == {"id": body["id"], "revision": 2}
    assert "telemetry events not stored (ConnectionError)" in caplog.text
    assert "db down" not in caplog.text
