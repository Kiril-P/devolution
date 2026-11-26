"""The contracts endpoints (spec §6, §10) with an in-memory store and a fake clock."""

import threading
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.domain import studio as st
from app.domain.economy import OwnedTier
from app.main import create_app
from tests.fakes import FakeCatalog, FakeClock, MemoryGameStore


@pytest.fixture
def env():
    store, clock = MemoryGameStore(), FakeClock()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        game_store=store,
        clock=clock,
        catalog=FakeCatalog(),
    )
    return TestClient(app, raise_server_exceptions=False), store, clock


FIXED_ID = "6c1d2e3f-0000-4000-8000-00000000c0de"


def fixed_game(store, clock) -> str:
    """A contracts game with a known id: offers and events are rolled from the id, so a
    random one would change the board and the events from run to run."""
    sg = st.new_studio_game(FIXED_ID, clock())
    store.create(replace(sg.game, studio=sg.studio))
    return FIXED_ID


def contracts_game(client) -> str:
    res = client.post("/games", json={"rules": "contracts"})
    assert res.status_code == 201
    return res.json()["id"]


def test_a_new_game_is_classic_unless_asked(env):
    client, store, _ = env
    for body in (None, {}, {"rules": "classic"}):
        res = client.post("/games", json=body) if body is not None else client.post("/games")
        assert res.status_code == 201
        assert "studio" not in res.json()
        assert store.games[res.json()["id"]].studio is None
    assert client.post("/games", json={"rules": "chess"}).status_code == 422


def test_a_contracts_game_starts_with_a_board(env):
    client, store, _ = env
    res = client.post("/games", json={"rules": "contracts"})
    body = res.json()
    assert [o["id"] for o in body["studio"]["board"]] == ["j1", "j2", "j3"]
    assert body["studio"]["slots"] == 1 and body["cash_per_second"] == 0
    assert store.games[body["id"]].studio["seq"] == 3


def test_take_a_job_ship_it_and_reload(env):
    client, store, clock = env
    gid = fixed_game(store, clock)
    body = client.post(f"/games/{gid}/contracts", json={"offer_id": "j1"}).json()
    assert body["studio"]["job"]["id"] == "j1"
    clock.advance(5)
    body = client.post(f"/games/{gid}/code", json={"clicks": 60}).json()
    assert body["studio"]["delivered"] == 1
    assert body["studio"]["deliveries"][-1]["outcome"] == "early"
    clock.advance(10)
    loaded = client.get(f"/games/{gid}").json()
    assert loaded["cash"] == pytest.approx(25 * 1.1)  # list price plus the early tip
    assert loaded["studio"]["rep"] == 2 and "away" not in loaded
    assert store.games[gid].loc == 60  # the clicks still count for upgrades


def test_every_contracts_action(env):
    client, store, clock = env
    gid = fixed_game(store, clock)
    g = store.games[gid]
    # A small team so events and jobs move on their own.
    store.games[gid] = replace(g, stage=3, cash=500.0, tiers={"intern": OwnedTier("I", 3, 1, 0, 2)})
    assert client.post(f"/games/{gid}/contracts", json={"offer_id": "j3"}).status_code == 200
    assert client.post(f"/games/{gid}/focus", json={"job_id": "j3"}).status_code == 200
    review = client.post(f"/games/{gid}/reviews", json={"job_id": "j3", "spotted": 2, "missed": 0})
    assert review.json()["studio"]["jobs"][0]["reviewed"] is True
    again = client.post(f"/games/{gid}/reviews", json={"job_id": "j3", "spotted": 2, "missed": 0})
    assert (again.status_code, again.json()["error"]) == (409, "already_reviewed")
    walked = client.post(f"/games/{gid}/walkaways", json={"offer_id": "j1"}).json()
    assert walked["studio"]["deliveries"][-1]["outcome"] == "walked"
    dropped = client.post(f"/games/{gid}/drops").json()
    assert dropped["studio"]["jobs"] == [] and dropped["studio"]["deliveries"][-1]["rep"] == -1
    locked = client.put(f"/games/{gid}/autopilot", json={"on": True})
    assert (locked.status_code, locked.json()["error"]) == (409, "autopilot_locked")
    assert client.put(f"/games/{gid}/autopilot", json={"on": False}).status_code == 200
    # The first event comes after 75 s (pizza, for this game id).
    clock.advance(80)
    ev = client.get(f"/games/{gid}").json()["studio"]["event"]
    assert ev["kind"] == "pizza"
    claimed = client.post(f"/games/{gid}/events/{ev['id']}/claims").json()
    assert claimed["studio"]["pizza_in"] == 60 and claimed["studio"]["mult"] == 3
    gone = client.post(f"/games/{gid}/events/{ev['id']}/claims", json={})
    assert (gone.status_code, gone.json()["error"]) == (404, "event_gone")
    # Hiring still works on a contracts game, and it keeps the studio.
    hired = client.post(f"/games/{gid}/hires", json={"tier_id": "intern", "owned": 3})
    assert hired.status_code == 200 and "studio" in hired.json()


@pytest.mark.parametrize(
    "path, payload, code",
    [
        ("contracts", {"offer_id": "j99"}, "offer_gone"),
        ("walkaways", {"offer_id": "j99"}, "offer_gone"),
        ("drops", {"job_id": "j99"}, "no_job"),
        ("focus", {"job_id": "j99"}, "no_job"),
    ],
)
def test_unknown_offers_and_jobs_are_404(env, path, payload, code):
    client, _, _ = env
    gid = contracts_game(client)
    res = client.post(f"/games/{gid}/{path}", json=payload)
    assert (res.status_code, res.json()["error"]) == (404, code)


def test_a_pitch_too_high_and_a_busy_slot(env):
    client, _, _ = env
    gid = contracts_game(client)
    walked = client.post(f"/games/{gid}/contracts", json={"offer_id": "j1", "pitch": 1.8})
    assert (walked.status_code, walked.json()["error"]) == (409, "client_walked")
    assert client.post(f"/games/{gid}/contracts", json={"offer_id": "j1"}).status_code == 200
    busy = client.post(f"/games/{gid}/contracts", json={"offer_id": "j2"})
    assert (busy.status_code, busy.json()["error"]) == (409, "slot_busy")


@pytest.mark.parametrize(
    "method, path, payload",
    [
        ("post", "contracts", {"offer_id": "j1"}),
        ("post", "walkaways", {"offer_id": "j1"}),
        ("post", "drops", {}),
        ("post", "focus", {"job_id": "j1"}),
        ("post", "reviews", {"job_id": "j1", "spotted": 1, "missed": 0}),
        ("post", "events/j1/claims", {}),
        ("put", "autopilot", {"on": False}),
    ],
)
def test_a_classic_game_refuses_contracts_and_is_unchanged(env, method, path, payload):
    client, store, _ = env
    gid = client.post("/games").json()["id"]
    before = store.games[gid]
    res = getattr(client, method)(f"/games/{gid}/{path}", json=payload)
    assert (res.status_code, res.json()["error"]) == (409, "wrong_rules")
    assert store.games[gid] == before


@pytest.mark.parametrize(
    "path, payload",
    [
        ("contracts", {"offer_id": "j1; DROP"}),
        ("contracts", {"offer_id": "j1", "pitch": "high"}),
        ("contracts", {"offer_id": "j1", "pitch": 11}),
        ("reviews", {"job_id": "j1", "spotted": 4, "missed": 0}),
        ("reviews", {"job_id": "j1", "spotted": 1.5, "missed": 0}),
        ("events/j1/claims", {"part": -1}),
    ],
)
def test_bodies_are_validated(env, path, payload):
    client, _, _ = env
    gid = contracts_game(client)
    res = client.post(f"/games/{gid}/{path}", json=payload)
    assert res.status_code == 422


def test_an_unknown_game_is_404(env):
    client, _, _ = env
    res = client.post(
        "/games/4f1c2a3e-0000-4000-8000-000000000000/contracts", json={"offer_id": "j1"}
    )
    assert (res.status_code, res.json()["error"]) == (404, "game_not_found")


def test_two_accepts_at_once_fill_one_slot(env):
    client, store, clock = env
    gid = fixed_game(store, clock)
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def accept(offer_id):
        barrier.wait(5)
        codes.append(
            client.post(f"/games/{gid}/contracts", json={"offer_id": offer_id}).status_code
        )

    threads = [threading.Thread(target=accept, args=(o,)) for o in ("j1", "j3")]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert sorted(codes) == [200, 409]
    assert len(store.games[gid].studio["jobs"]) == 1
