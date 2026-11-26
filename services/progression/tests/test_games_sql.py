"""SqlGameStore against a real SQL Server.

Skipped unless TEST_DB_HOST is set. Only runs against a SQL Server on this machine
(127.0.0.1, localhost or ::1). Each run creates its own database `progression_test_<random>`
and drops only that one at the end, so it never touches a database it didn't make. Use a
throwaway container, never Azure (compose's databases have no published port, so start a
separate one):

    docker run -d --rm --name devolution-test-mssql --platform linux/amd64 \
      -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD="$PW" -p 127.0.0.1:14330:1433 \
      mcr.microsoft.com/mssql/server:2022-CU28-ubuntu-22.04
    TEST_DB_HOST=127.0.0.1 TEST_DB_PORT=14330 TEST_DB_PASSWORD="$PW" pytest tests/test_games_sql.py
    docker stop devolution-test-mssql
"""

import os
import threading
import uuid
from dataclasses import replace
from datetime import timedelta

import pymssql
import pytest

from app.config import Settings
from app.db import connect
from app.domain import economy as eco
from app.domain.economy import OwnedTier, OwnedUpgrade
from app.migrate import run_migrations
from app.repo.games import SqlGameStore
from tests.fakes import T0

if os.environ.get("TEST_DB_REQUIRED") and not os.environ.get("TEST_DB_HOST"):
    raise RuntimeError("TEST_DB_REQUIRED is set but TEST_DB_HOST is not")  # CI: never skip
pytestmark = pytest.mark.skipif(
    not os.environ.get("TEST_DB_HOST"), reason="needs TEST_DB_HOST (local SQL Server)"
)
TEST_DB = f"progression_test_{uuid.uuid4().hex[:12]}"
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}


@pytest.fixture(scope="module")
def settings():
    s = Settings(
        db_host=os.environ.get("TEST_DB_HOST", ""),
        db_port=int(os.environ.get("TEST_DB_PORT", "1433")),
        db_name=TEST_DB,
        db_user=os.environ.get("TEST_DB_USER", "sa"),
        db_password=os.environ.get("TEST_DB_PASSWORD", ""),
        cors_origins=[],
        log_level="WARNING",
        db_auto_create=True,
    )
    assert s.db_host in LOCAL_HOSTS, "these tests only run against a local SQL Server"
    run_migrations(s)  # db_auto_create makes the new, uniquely named database
    yield s
    conn = connect(s, database="master")
    conn.autocommit(True)
    conn.cursor().execute(
        f"IF DB_ID('{TEST_DB}') IS NOT NULL BEGIN "
        f"ALTER DATABASE [{TEST_DB}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; "
        f"DROP DATABASE [{TEST_DB}] END"
    )
    conn.close()


@pytest.fixture
def store(settings) -> SqlGameStore:
    return SqlGameStore(settings)


def fresh(store: SqlGameStore, **kw) -> eco.Game:
    game = eco.new_game(str(uuid.uuid4()), T0)
    store.create(game)
    if kw:
        store.transact(game.id, lambda g: replace(g, **kw))
    return store.peek(game.id)


def test_round_trip(store):
    junior = OwnedTier("Junior Developer", 2, 10.0, 3.5, 3, 1.0)
    keyboard = OwnedUpgrade("Mechanical Keyboard", "click_add", 1.0, None)
    boost = OwnedUpgrade("Stack Overflow Tab", "tier_mult", 2.0, "junior-dev")
    g = fresh(
        store,
        stage=2,
        loc=9070.5,
        cash=1280.25,
        tiers={"junior-dev": junior},
        upgrades={"mech-keyboard": keyboard, "stack-overflow": boost},
    )
    assert (g.stage, g.loc, g.cash) == (2, 9070.5, 1280.25)
    assert g.last_settled_at == T0
    assert g.tiers == {"junior-dev": junior}
    assert g.upgrades == {"mech-keyboard": keyboard, "stack-overflow": boost}


def test_unknown_game(store):
    missing = "4f1c2a3e-0000-4000-8000-000000000000"
    assert store.peek(missing) is None
    assert store.transact(missing, lambda g: g) is None


def test_updates_and_lay_offs_are_saved(store):
    g = fresh(store, stage=2, cash=1000.0)
    tier = eco.TierDef("junior-dev", "Junior Developer", 2, 3, 120, 1.15, 10, 3.5)
    store.transact(g.id, lambda g: eco.hire(g, tier, 0))
    store.transact(g.id, lambda g: eco.hire(g, tier, 1))
    store.transact(g.id, lambda g: eco.lay_off(g, "junior-dev", 2))
    g = store.peek(g.id)
    assert g.cash == 1000 - 120 - 138
    assert g.tiers["junior-dev"].quantity == 1


def test_a_failed_change_saves_nothing(store):
    g = fresh(store, cash=50.0)

    def spend_then_fail(game):
        raise eco.GameRuleError("insufficient_cash", "no")

    with pytest.raises(eco.GameRuleError):
        store.transact(g.id, spend_then_fail)
    assert store.peek(g.id).cash == 50


def test_a_write_that_fails_part_way_saves_nothing(store):
    """The games row is updated first; a later tier insert breaks a CHECK constraint.
    The rollback must undo the games update and the tier update too."""
    junior = OwnedTier("Junior Developer", 2, 10.0, 3.5, 3, 1.0)
    g = fresh(store, stage=2, cash=50.0, tiers={"junior-dev": junior})
    broken = OwnedTier("Broken", -1, 1.0, 1.0, 2, 1.0)  # quantity >= 0 is a CHECK

    def write_then_break(game):
        tiers = {"junior-dev": replace(junior, quantity=5), "broken": broken}
        return replace(game, cash=10.0, tiers=tiers)

    with pytest.raises(pymssql.IntegrityError):
        store.transact(g.id, write_then_break)
    after = store.peek(g.id)
    assert after.cash == 50
    assert after.tiers == {"junior-dev": junior}


def test_two_purchases_at_once_cannot_spend_the_same_cash(store):
    """UPDLOCK makes the second transaction wait for the first (spec §6)."""
    g = fresh(store, stage=2, cash=150.0)  # enough for one junior ($120), not two
    tier = eco.TierDef("junior-dev", "Junior Developer", 2, 3, 120, 1.15, 10, 3.5)
    inside, release = threading.Event(), threading.Event()
    results: list[str] = []

    def slow_hire(game):
        inside.set()
        release.wait(5)  # hold the lock while the second request arrives
        return eco.hire(game, tier, 0)

    def attempt(change):
        try:
            store.transact(g.id, change)
            results.append("ok")
        except eco.GameRuleError as e:
            results.append(e.code)

    first = threading.Thread(target=attempt, args=(slow_hire,))
    first.start()
    assert inside.wait(5)
    second = threading.Thread(target=attempt, args=(lambda game: eco.hire(game, tier, 0),))
    second.start()
    second.join(0.5)
    assert second.is_alive(), "the second purchase should wait for the lock"
    release.set()
    first.join(10)
    second.join(10)
    # The second one sees the first hire: owned is now 1, so its owned=0 is stale.
    assert sorted(results) == ["ok", "stale_quantity"]
    final = store.peek(g.id)
    assert final.cash == 30
    assert final.tiers["junior-dev"].quantity == 1


def test_endpoints_on_sql(store):
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.fakes import FakeClock

    clock = FakeClock()
    app = create_app(
        run_migrations_on_startup=False, db_ping=lambda: True, game_store=store, clock=clock
    )
    client = TestClient(app)
    gid = client.post("/games").json()["id"]
    client.post(f"/games/{gid}/code", json={"clicks": 60})
    clock.advance(30)
    body = client.get(f"/games/{gid}").json()
    assert (body["loc"], body["cash"]) == (60, 30)
    assert body["server_time"] == "2026-11-23T22:00:30.000Z"


def test_the_clock_survives_the_round_trip(store):
    """The stored last_settled_at must equal the one settle used, or the next request
    counts the difference again. pymssql keeps milliseconds, so the clock is cut to them."""
    import uuid

    from app.main import utc_now_ms

    now = utc_now_ms()
    game = eco.new_game(str(uuid.uuid4()), now)
    store.create(game)
    assert store.peek(game.id).last_settled_at == now
    later = now + timedelta(milliseconds=7)
    store.transact(game.id, lambda g: eco.settle(g, later))
    assert store.peek(game.id).last_settled_at == max(now, later)


def test_two_upgrades_at_once_cannot_spend_the_same_loc(store):
    g = fresh(store, loc=80.0)  # enough for one 50-LoC upgrade, not two
    a = eco.UpgradeDef("mech-keyboard", "Mechanical Keyboard", 1, 50, "click_add", 1)
    b = eco.UpgradeDef("rubber-duck", "Rubber Duck", 1, 50, "click_add", 1)
    barrier = threading.Barrier(2)
    results: list[str] = []

    def buy(upgrade):
        barrier.wait(5)  # both start together; UPDLOCK decides the order
        try:
            store.transact(g.id, lambda game: eco.buy_upgrade(game, upgrade))
            results.append("ok")
        except eco.GameRuleError as e:
            results.append(e.code)

    threads = [threading.Thread(target=buy, args=(u,)) for u in (a, b)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert sorted(results) == ["insufficient_loc", "ok"]
    final = store.peek(g.id)
    assert final.loc == 30
    assert len(final.upgrades) == 1


# --- Contracts (spec §10): the studios table --------------------------------------------


def test_a_classic_game_has_no_studio(store):
    assert fresh(store).studio is None


def test_a_studio_round_trips_as_json(store):
    import uuid

    from app.domain import studio as st

    sg = st.new_studio_game(str(uuid.uuid4()), T0)
    store.create(replace(sg.game, studio=sg.studio))
    assert store.peek(sg.game.id).studio == sg.studio
    taken = st.accept_offer(sg, "j1", 1, T0)
    store.transact(sg.game.id, lambda g: replace(g, studio=taken.studio))
    assert store.peek(sg.game.id).studio["jobs"][0]["id"] == "j1"


def test_a_studio_is_added_to_a_game_that_had_none(store):
    from app.domain import studio as st

    g = fresh(store)
    sg = st.with_new_studio(g)
    store.transact(g.id, lambda game: replace(game, studio=sg.studio))
    assert store.peek(g.id).studio == sg.studio


def test_two_accepts_at_once_cannot_fill_the_same_slot(store):
    """Stage 1 has one job slot; UPDLOCK makes the second accept see the first job."""
    import uuid

    from app.domain import studio as st

    sg = st.new_studio_game(str(uuid.uuid4()), T0)
    store.create(replace(sg.game, studio=sg.studio))
    first_id, second_id = (o["id"] for o in sg.studio["board"][:2])
    inside, release = threading.Event(), threading.Event()
    results: list[str] = []

    def accept(offer_id, hold=False):
        def change(game):
            if hold:
                inside.set()
                release.wait(5)
            taken = st.accept_offer(st.StudioGame(game, game.studio), offer_id, 1, T0)
            return replace(taken.game, studio=taken.studio)

        try:
            store.transact(sg.game.id, change)
            results.append("ok")
        except eco.GameRuleError as e:
            results.append(e.code)

    first = threading.Thread(target=accept, args=(first_id, True))
    first.start()
    assert inside.wait(5)
    second = threading.Thread(target=accept, args=(second_id,))
    second.start()
    second.join(0.5)
    assert second.is_alive(), "the second accept should wait for the lock"
    release.set()
    first.join(10)
    second.join(10)
    assert sorted(results) == ["ok", "slot_busy"]
    assert [j["id"] for j in store.peek(sg.game.id).studio["jobs"]] == [first_id]


def test_contracts_endpoints_on_sql(store):
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.fakes import FakeClock

    clock = FakeClock()
    app = create_app(
        run_migrations_on_startup=False, db_ping=lambda: True, game_store=store, clock=clock
    )
    client = TestClient(app)
    gid = client.post("/games", json={"rules": "contracts"}).json()["id"]
    assert client.post(f"/games/{gid}/contracts", json={"offer_id": "j1"}).status_code == 200
    clock.advance(5)
    body = client.post(f"/games/{gid}/code", json={"clicks": 60}).json()
    assert body["studio"]["delivered"] == 1
    # The list price plus the early tip (a retainer, if one was signed, adds to cash).
    assert client.get(f"/games/{gid}").json()["studio"]["deliveries"][-1]["paid"] == pytest.approx(
        27.5
    )
