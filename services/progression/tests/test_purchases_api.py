"""Hires, upgrades and expansions (spec §6): catalog first, then the locked change."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.domain.economy import OwnedTier, OwnedUpgrade
from app.main import create_app
from tests.fakes import FakeCatalog, FakeClock, MemoryGameStore

UNKNOWN = "4f1c2a3e-0000-4000-8000-000000000000"


@pytest.fixture
def env():
    store, clock, catalog = MemoryGameStore(), FakeClock(), FakeCatalog()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        game_store=store,
        clock=clock,
        catalog=catalog,
    )
    client = TestClient(app, raise_server_exceptions=False)
    gid = client.post("/games").json()["id"]
    return client, store, catalog, gid


def with_game(store, gid, **kw):
    store.games[gid] = replace(store.games[gid], **kw)


def error(res) -> tuple[int, str]:
    return res.status_code, res.json()["error"]


# --- hires ------------------------------------------------------------------------------


def test_hire(env):
    client, store, _, gid = env
    with_game(store, gid, stage=2, cash=300.0)
    body = client.post(f"/games/{gid}/hires", json={"tier_id": "junior-dev", "owned": 0}).json()
    assert body["cash"] == 180
    assert body["staff"][0]["tier_id"] == "junior-dev"
    body = client.post(f"/games/{gid}/hires", json={"tier_id": "junior-dev", "owned": 1}).json()
    assert body["cash"] == 180 - 138
    assert body["staff"][0]["quantity"] == 2


def test_hire_refreshes_the_snapshot_from_catalog(env):
    client, store, catalog, gid = env
    old = OwnedTier("Junior Developer", 1, 4.0, 3.5, 3)
    with_game(store, gid, stage=3, cash=500.0, tiers={"junior-dev": old})
    client.post(f"/games/{gid}/hires", json={"tier_id": "junior-dev", "owned": 1})
    assert store.games[gid].tiers["junior-dev"].lps == 10  # catalog's value, for both units


@pytest.mark.parametrize(
    ("game", "payload", "expected"),
    [
        ({"stage": 2, "cash": 1e6}, {"tier_id": "nobody", "owned": 0}, (404, "tier_not_found")),
        ({"stage": 1, "cash": 1e6}, {"tier_id": "junior-dev", "owned": 0}, (409, "stage_locked")),
        ({"stage": 2, "cash": 1e6}, {"tier_id": "junior-dev", "owned": 3}, (409, "stale_quantity")),
        (
            {"stage": 2, "cash": 10.0},
            {"tier_id": "junior-dev", "owned": 0},
            (409, "insufficient_cash"),
        ),
        ({}, {"tier_id": "x", "owned": 0}, (422, "validation_error")),
        (
            {"stage": 5, "cash": 1e13, "tiers": {"mike": OwnedTier("Mike", 1, 6.5e7, 1, 5, 2)}},
            {"tier_id": "mike", "owned": 1},
            (409, "max_quantity_reached"),
        ),
        ({}, {"tier_id": "intern", "owned": 1.5}, (422, "validation_error")),
    ],
)
def test_hire_refusals(env, game, payload, expected):
    client, store, _, gid = env
    with_game(store, gid, **game)
    before = store.games[gid]
    assert error(client.post(f"/games/{gid}/hires", json=payload)) == expected
    assert store.games[gid] == before


# --- upgrades ---------------------------------------------------------------------------


def test_buy_upgrade(env):
    client, store, _, gid = env
    with_game(store, gid, loc=80.0)
    body = client.post(f"/games/{gid}/upgrades", json={"upgrade_id": "mech-keyboard"}).json()
    assert body["loc"] == 30
    assert body["upgrades"] == ["mech-keyboard"]
    assert body["loc_per_click"] == 2


@pytest.mark.parametrize(
    ("loc", "upgrade_id", "expected"),
    [
        (1e6, "gold-plated-mouse", (404, "upgrade_not_found")),
        (10.0, "mech-keyboard", (409, "insufficient_loc")),
        (1e6, "Bad Id!", (422, "validation_error")),
        (1e6, "slack-huddles", (409, "stage_locked")),  # needs stage 2
    ],
)
def test_upgrade_refusals(env, loc, upgrade_id, expected):
    client, store, _, gid = env
    with_game(store, gid, loc=loc)
    before = store.games[gid]
    assert error(client.post(f"/games/{gid}/upgrades", json={"upgrade_id": upgrade_id})) == expected
    assert store.games[gid] == before


def test_an_upgrade_is_bought_once(env):
    client, store, _, gid = env
    with_game(store, gid, loc=200.0)
    client.post(f"/games/{gid}/upgrades", json={"upgrade_id": "mech-keyboard"})
    res = client.post(f"/games/{gid}/upgrades", json={"upgrade_id": "mech-keyboard"})
    assert error(res) == (409, "already_owned")


# --- expansions -------------------------------------------------------------------------


def test_expand(env):
    client, store, _, gid = env
    with_game(store, gid, cash=600.0)
    body = client.post(f"/games/{gid}/expansions", json={"stage": 2}).json()
    assert (body["stage"], body["cash"]) == (2, 100)


@pytest.mark.parametrize("stage", [1, 3, 7])
def test_stale_stage_is_refused_before_calling_catalog(env, stage):
    client, _, catalog, gid = env
    res = client.post(f"/games/{gid}/expansions", json={"stage": stage})
    assert error(res) == (409, "stale_stage")
    assert catalog.calls == []


def test_stage_not_found(env):
    client, store, _, gid = env
    with_game(store, gid, stage=3, cash=1e9)  # the fake catalog has no stage 4
    assert error(client.post(f"/games/{gid}/expansions", json={"stage": 4})) == (
        404,
        "stage_not_found",
    )


@pytest.mark.parametrize("stage", [0, 256, 2.0, "2"])
def test_expansion_body_is_validated(env, stage):
    client, _, _, gid = env
    res = client.post(f"/games/{gid}/expansions", json={"stage": stage})
    assert error(res) == (422, "validation_error")


def test_expansion_needs_cash(env):
    client, store, _, gid = env
    with_game(store, gid, cash=499.0)
    res = client.post(f"/games/{gid}/expansions", json={"stage": 2})
    assert error(res) == (409, "insufficient_cash")


# --- unknown game, catalog down ---------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("hires", {"tier_id": "intern", "owned": 0}),
        ("upgrades", {"upgrade_id": "mech-keyboard"}),
        ("expansions", {"stage": 2}),
    ],
)
def test_unknown_game_is_404_without_calling_catalog(env, path, payload):
    client, _, catalog, _ = env
    res = client.post(f"/games/{UNKNOWN}/{path}", json=payload)
    assert error(res) == (404, "game_not_found")
    assert catalog.calls == []


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("hires", {"tier_id": "intern", "owned": 0}),
        ("upgrades", {"upgrade_id": "mech-keyboard"}),
        ("expansions", {"stage": 2}),
    ],
)
def test_catalog_down_is_503_and_changes_nothing(env, path, payload):
    client, store, catalog, gid = env
    with_game(store, gid, cash=1e6, loc=1e6)
    catalog.down = True
    before = store.games[gid]
    res = client.post(f"/games/{gid}/{path}", json=payload)
    assert error(res) == (503, "catalog_unavailable")
    assert store.games[gid] == before


def test_catalog_down_the_rest_still_works(env):
    """GA §6 partial failure: coding, idle progress and lay-offs need no catalog."""
    client, store, catalog, gid = env
    with_game(store, gid, stage=2, tiers={"intern": OwnedTier("Unpaid Intern", 2, 1, 0, 2)})
    catalog.down = True
    assert client.post(f"/games/{gid}/code", json={"clicks": 10}).json()["loc"] == 10
    client.app.state.clock.advance(100)  # two interns, 1 LoC/s each, billed at $0.50
    body = client.get(f"/games/{gid}").json()
    assert (body["loc"], body["cash"]) == (210, 105)
    res = client.post(f"/games/{gid}/layoffs", json={"tier_id": "intern", "owned": 2})
    assert res.status_code == 200
    assert res.json()["staff"][0]["quantity"] == 1
    assert catalog.calls == []


def test_stale_hire_is_refused_before_calling_catalog(env):
    """A double click while catalog is down is stale_quantity, not 503."""
    client, store, catalog, gid = env
    with_game(store, gid, stage=2, cash=1e6)
    catalog.down = True
    res = client.post(f"/games/{gid}/hires", json={"tier_id": "junior-dev", "owned": 1})
    assert error(res) == (409, "stale_quantity")
    assert catalog.calls == []


# --- the window between the plain read and the lock --------------------------------------


def test_a_hire_that_lands_during_the_catalog_call_is_stale(env):
    """Another hire commits while we wait for catalog: the locked re-check refuses ours."""
    client, store, catalog, gid = env
    with_game(store, gid, stage=2, cash=1000.0)
    fetch = catalog.tier

    def racing(tier_id):
        junior = OwnedTier("Junior Developer", 1, 10, 3.5, 3)
        with_game(store, gid, cash=880.0, tiers={"junior-dev": junior})
        return fetch(tier_id)

    catalog.tier = racing
    res = client.post(f"/games/{gid}/hires", json={"tier_id": "junior-dev", "owned": 0})
    assert error(res) == (409, "stale_quantity")
    assert store.games[gid].cash == 880
    assert store.games[gid].tiers["junior-dev"].quantity == 1


def test_an_expansion_that_lands_during_the_catalog_call_is_stale(env):
    client, store, catalog, gid = env
    with_game(store, gid, cash=1000.0)
    fetch = catalog.stage

    def racing(number):
        with_game(store, gid, stage=2, cash=500.0)  # someone else built the Garage
        return fetch(number)

    catalog.stage = racing
    res = client.post(f"/games/{gid}/expansions", json={"stage": 2})
    assert error(res) == (409, "stale_stage")
    assert (store.games[gid].stage, store.games[gid].cash) == (2, 500)


def test_an_upgrade_bought_during_the_catalog_call_is_already_owned(env):
    client, store, catalog, gid = env
    with_game(store, gid, loc=200.0)
    fetch = catalog.upgrade

    def racing(upgrade_id):
        keyboard = OwnedUpgrade("Mechanical Keyboard", "click_add", 1)
        with_game(store, gid, loc=150.0, upgrades={upgrade_id: keyboard})  # bought meanwhile
        return fetch(upgrade_id)

    catalog.upgrade = racing
    res = client.post(f"/games/{gid}/upgrades", json={"upgrade_id": "mech-keyboard"})
    assert error(res) == (409, "already_owned")
    assert store.games[gid].loc == 150


# --- numbers that would break the game -----------------------------------------------------


def test_a_hire_whose_numbers_overflow_saves_nothing(env):
    """A catalog tier with global_mult 1e160 (allowed: the spec only says >= 1): the second
    unit makes the rates overflow. The hire must roll back, not save a game that can never
    be loaded again."""
    from app.domain.economy import TierDef

    client, store, catalog, gid = env
    catalog.tiers["huge"] = TierDef("huge", "Huge", 1, 1, 1, 1.15, 1, 0, 1e160)
    with_game(store, gid, cash=100.0)
    assert client.post(f"/games/{gid}/hires", json={"tier_id": "huge", "owned": 0}).is_success
    before = store.games[gid]
    res = client.post(f"/games/{gid}/hires", json={"tier_id": "huge", "owned": 1})
    assert error(res) == (500, "internal")
    assert store.games[gid] == before
    assert client.get(f"/games/{gid}").status_code == 200
