"""The /games endpoints (spec §6) with an in-memory store and a fake clock."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.domain.economy import OwnedTier
from app.errors import ApiError
from app.main import create_app
from tests.fakes import T0, FakeCatalog, FakeClock, MemoryGameStore

JUNIOR = OwnedTier("Junior Developer", 2, 10, 3.5, 3)
INTERN = OwnedTier("Unpaid Intern", 1, 1, 0, 2)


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


def new_game(client) -> str:
    res = client.post("/games")
    assert res.status_code == 201
    return res.json()["id"]


def test_create_returns_a_fresh_game_state(env):
    client, store, _ = env
    res = client.post("/games")
    body = res.json()
    assert res.status_code == 201
    assert body["stage"] == 1 and body["loc"] == 0 and body["cash"] == 0
    assert body["staff"] == [] and body["upgrades"] == []
    assert body["server_time"] == "2026-11-23T22:00:00.000Z"
    assert body["id"] in store.games


def test_load_settles_to_now(env):
    client, store, clock = env
    gid = new_game(client)
    store.games[gid] = replace(store.games[gid], stage=2, tiers={"intern": INTERN})
    clock.advance(100)
    body = client.get(f"/games/{gid}").json()
    assert body["loc"] == 100
    assert body["cash"] == 50
    assert body["server_time"] == "2026-11-23T22:01:40.000Z"
    # And it was saved: loading again at the same time changes nothing.
    assert client.get(f"/games/{gid}").json()["loc"] == 100


def test_progress_survives_payroll_running_out_while_away(env):
    client, store, clock = env
    gid = new_game(client)
    store.games[gid] = replace(
        store.games[gid], stage=2, cash=1280.0, tiers={"intern": INTERN, "junior-dev": JUNIOR}
    )
    clock.advance(3600)  # cash lasts 853.3 s at −$1.50/s
    body = client.get(f"/games/{gid}").json()
    t0 = 1280 / 1.5
    assert body["cash"] == 0
    assert body["quiet_quitting"] is True
    assert body["loc"] == pytest.approx(11 * t0 + 3 * (3600 - t0))
    assert body["payroll_runs_out_in"] is None


def test_load_reports_what_the_settle_covered(env):
    client, store, clock = env
    gid = new_game(client)
    store.games[gid] = replace(
        store.games[gid], stage=2, cash=1280.0, tiers={"intern": INTERN, "junior-dev": JUNIOR}
    )
    clock.advance(3600)
    away = client.get(f"/games/{gid}").json()["away"]
    t0 = 1280 / 1.5
    assert away["seconds"] == 3600 and away["capped"] is False
    assert away["loc"] == pytest.approx(11 * t0 + 3 * (3600 - t0))
    assert away["cash_change"] == -1280
    assert away["quiet_quitting_started"] is True
    assert away["payroll_ran_out_after"] == pytest.approx(t0)
    # Not stored: loading again straight away covers nothing.
    again = client.get(f"/games/{gid}").json()["away"]
    assert again["seconds"] == 0 and again["loc"] == 0


def test_only_loading_returns_away(env):
    client, _, clock = env
    gid = new_game(client)
    clock.advance(60)
    assert "away" not in client.post(f"/games/{gid}/code", json={"clicks": 1}).json()
    assert "away" not in client.post("/games").json()


def test_write_code_adds_loc_and_bills_cash(env):
    client, _, _ = env
    gid = new_game(client)
    body = client.post(f"/games/{gid}/code", json={"clicks": 12}).json()
    assert body["loc"] == 12
    assert body["cash"] == 6
    assert body["total_cash_earned"] == 6


@pytest.mark.parametrize(("clicks", "loc"), [(500, 60), (-5, 0), (0, 0)])
def test_write_code_clamps(env, clicks, loc):
    client, _, _ = env
    gid = new_game(client)
    assert client.post(f"/games/{gid}/code", json={"clicks": clicks}).json()["loc"] == loc


@pytest.mark.parametrize("bad", [3.0, "3", True, None, [3]])
def test_write_code_needs_a_json_integer(env, bad):
    client, _, _ = env
    gid = new_game(client)
    res = client.post(f"/games/{gid}/code", json={"clicks": bad})
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_write_code_settles_first(env):
    client, store, clock = env
    gid = new_game(client)
    store.games[gid] = replace(store.games[gid], stage=2, tiers={"intern": INTERN})
    clock.advance(100)  # the intern wrote 100 LoC while nobody was looking
    body = client.post(f"/games/{gid}/code", json={"clicks": 12}).json()
    assert body["loc"] == 112
    assert body["cash"] == 56
    assert store.games[gid].last_settled_at == clock.now


def test_lay_off_settles_with_the_staff_from_before(env):
    """Laying off the only intern must not throw away what the intern wrote while away."""
    client, store, clock = env
    gid = new_game(client)
    store.games[gid] = replace(store.games[gid], stage=2, tiers={"intern": INTERN})
    clock.advance(100)
    body = client.post(f"/games/{gid}/layoffs", json={"tier_id": "intern", "owned": 1}).json()
    assert body["loc"] == 100
    assert body["cash"] == 50
    assert body["staff"] == []


def test_a_body_that_is_not_utf8_is_422(env):
    client, _, _ = env
    res = client.post(
        "/games/4f1c2a3e-0000-4000-8000-000000000000/code",
        content=b'{"clicks": "\xff"}',
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_lay_off(env):
    client, store, _ = env
    gid = new_game(client)
    store.games[gid] = replace(store.games[gid], stage=2, tiers={"junior-dev": JUNIOR})
    body = client.post(f"/games/{gid}/layoffs", json={"tier_id": "junior-dev", "owned": 2}).json()
    assert body["staff"][0]["quantity"] == 1


@pytest.mark.parametrize(
    ("payload", "status", "error"),
    [
        ({"tier_id": "junior-dev", "owned": 5}, 409, "stale_quantity"),
        ({"tier_id": "mike", "owned": 0}, 409, "not_owned"),
        ({"tier_id": "Junior Dev", "owned": 2}, 422, "validation_error"),
        ({"tier_id": "junior-dev", "owned": -1}, 422, "validation_error"),
        ({"tier_id": "junior-dev"}, 422, "validation_error"),
    ],
)
def test_lay_off_refusals(env, payload, status, error):
    client, store, _ = env
    gid = new_game(client)
    store.games[gid] = replace(store.games[gid], tiers={"junior-dev": JUNIOR})
    res = client.post(f"/games/{gid}/layoffs", json=payload)
    assert res.status_code == status
    assert res.json()["error"] == error
    assert store.games[gid].tiers["junior-dev"].quantity == 2


def test_a_refused_action_saves_nothing(env):
    client, store, clock = env
    gid = new_game(client)
    clock.advance(60)
    client.post(f"/games/{gid}/layoffs", json={"tier_id": "intern", "owned": 0})
    assert store.games[gid].last_settled_at == T0  # not settled to T0 + 60 s


@pytest.mark.parametrize("gid", ["4f1c2a3e-0000-4000-8000-000000000000", "not-a-uuid", "1"])
@pytest.mark.parametrize(
    ("method", "path", "payload"),
    [
        ("get", "", None),
        ("post", "/code", {"clicks": 1}),
        ("post", "/layoffs", {"tier_id": "intern", "owned": 1}),
    ],
)
def test_unknown_game_is_404(env, gid, method, path, payload):
    client, _, _ = env
    res = client.request(method.upper(), f"/games/{gid}{path}", json=payload)
    assert res.status_code == 404
    assert res.json() == {"error": "game_not_found", "message": "There is no game with that id."}


def test_database_down_is_503(env):
    client, store, _ = env

    def down(*_args, **_kwargs):
        raise ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")

    store.transact = down
    store.create = down
    assert client.post("/games").json()["error"] == "db_unavailable"
    res = client.get("/games/4f1c2a3e-0000-4000-8000-000000000000")
    assert res.status_code == 503
