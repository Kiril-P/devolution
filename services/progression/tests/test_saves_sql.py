"""SqlSaveStore against a real SQL Server.

Skipped unless TEST_DB_HOST is set. Only runs against a SQL Server on this machine
(127.0.0.1, localhost or ::1). Each run creates its own database `progression_test_<random>`
and drops only that one at the end, so it never touches a database it didn't make. Use a
throwaway container, never Azure (compose's databases have no published port, so start a
separate one):

    docker run -d --rm --name devolution-test-mssql --platform linux/amd64 \
      -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD="$PW" -p 127.0.0.1:14330:1433 \
      mcr.microsoft.com/mssql/server:2022-CU28-GDR1-ubuntu-22.04
    TEST_DB_HOST=127.0.0.1 TEST_DB_PORT=14330 TEST_DB_PASSWORD="$PW" pytest tests/test_saves_sql.py
    docker stop devolution-test-mssql
"""

import json
import os
import threading
import uuid
from datetime import timedelta

import pymssql
import pytest

from app.config import Settings
from app.db import connect
from app.domain.saves import new_save
from app.migrate import run_migrations
from app.repo.saves import SqlSaveStore
from tests.fakes import T0, FakeClock, FakeContent, load_content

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
def store(settings) -> SqlSaveStore:
    return SqlSaveStore(settings)


def fresh(store: SqlSaveStore) -> dict:
    save = new_save(str(uuid.uuid4()), 7, load_content())
    store.create(save["id"], save, T0)
    return save


def test_round_trip(store):
    save = fresh(store)
    stored = store.get(save["id"])
    assert (stored.id, stored.revision, stored.data, stored.updated_at) == (save["id"], 1, save, T0)
    assert stored.created_at == T0


def test_unknown_save(store):
    missing = "4f1c2a3e-0000-4000-8000-000000000000"
    assert store.get(missing) is None
    assert store.update(missing, lambda s: s.data, T0) is None


def test_an_update_bumps_the_revision_and_the_time(store):
    save = fresh(store)
    later = T0 + timedelta(seconds=10, milliseconds=7)
    after = store.update(save["id"], lambda s: {**s.data, "cash": 1600}, later)
    assert after.revision == 2
    stored = store.get(save["id"])
    assert (stored.revision, stored.data["cash"], stored.updated_at) == (2, 1600, later)


def test_a_refused_update_saves_nothing(store):
    save = fresh(store)

    def refuse(stored):
        raise ValueError("rejected")

    with pytest.raises(ValueError):
        store.update(save["id"], refuse, T0 + timedelta(seconds=1))
    assert store.get(save["id"]).revision == 1


def test_a_save_that_is_not_json_is_never_written(store):
    save = fresh(store)
    with pytest.raises(ValueError):
        store.update(save["id"], lambda s: {**s.data, "cash": float("nan")}, T0)
    assert store.get(save["id"]).data == save


def test_the_table_refuses_what_isnt_json(store):
    save = fresh(store)
    conn = connect(store.settings)
    try:
        with pytest.raises(pymssql.IntegrityError):
            conn.cursor().execute(
                "UPDATE saves SET data = %s WHERE id = %s", ("{not json", save["id"])
            )
    finally:
        conn.rollback()
        conn.close()


def test_two_writes_at_once_build_on_each_other(store):
    """UPDLOCK makes the second write wait for the first and then see revision 2."""
    save = fresh(store)
    inside, release = threading.Event(), threading.Event()
    seen: list[int] = []

    def write(hold: bool):
        def decide(stored):
            seen.append(stored.revision)
            if hold:
                inside.set()
                release.wait(5)
            return stored.data

        store.update(save["id"], decide, T0 + timedelta(seconds=1))

    first = threading.Thread(target=write, args=(True,))
    first.start()
    assert inside.wait(5)
    second = threading.Thread(target=write, args=(False,))
    second.start()
    second.join(0.5)
    assert second.is_alive(), "the second write should wait for the lock"
    release.set()
    first.join(10)
    second.join(10)
    assert seen == [1, 2]
    assert store.get(save["id"]).revision == 3


def test_the_clock_survives_the_round_trip(store):
    """The stored updated_at must equal the request's clock, or the next save gets a
    fraction of a millisecond too much. pymssql keeps milliseconds, so the clock is cut."""
    from app.main import utc_now_ms

    now = utc_now_ms()
    save = new_save(str(uuid.uuid4()), 7, load_content())
    store.create(save["id"], save, now)
    assert store.get(save["id"]).updated_at == now


def test_endpoints_on_sql(store):
    from fastapi.testclient import TestClient

    from app.main import create_app

    clock = FakeClock()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=store,
        clock=clock,
        content=FakeContent(),
    )
    client = TestClient(app)
    created = client.post("/saves").json()
    sid = created["id"]
    clock.advance(10)
    # Five days of play (hiring waits for three contracts delivered by hand).
    nxt = {**created["save"], "day": 5}
    assert client.put(f"/saves/{sid}", json={"revision": 1, "save": nxt}).json() == {
        "id": sid,
        "revision": 2,
    }
    assert client.get(f"/saves/{sid}").json()["save"] == nxt
    stale = client.put(f"/saves/{sid}", json={"revision": 1, "save": nxt})
    assert (stale.status_code, stale.json()["revision"]) == (409, 2)
    cheat = client.put(f"/saves/{sid}", json={"revision": 2, "save": {**nxt, "cash": 1e9}})
    assert (cheat.status_code, cheat.json()["error"]) == (422, "rejected_save")


def test_events_are_stored_and_the_table_refuses_what_isnt_json(settings):
    from app.repo.events import SqlEventStore

    events = [
        {"type": "hired", "day": 3.5, "level": 1, "data": {"role": "intern", "n": 2}},
        {"type": "month", "day": 30, "level": 2, "data": {"month": 1}},
    ]
    SqlEventStore(settings).add("0123456789ab", T0, events)
    conn = connect(settings)
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT type, at, day, level, data FROM save_events WHERE game = %s ORDER BY id",
            ("0123456789ab",),
        )
        rows = cur.fetchall()
        assert [(r[0], r[2], r[3], json.loads(r[4])) for r in rows] == [
            ("hired", 3.5, 1, {"role": "intern", "n": 2}),
            ("month", 30.0, 2, {"month": 1}),
        ]
        assert rows[0][1] == T0.replace(tzinfo=None)
        with pytest.raises(pymssql.IntegrityError):
            cur.execute(
                "INSERT INTO save_events (game, type, day, level, data) VALUES (%s, %s, 0, 1, %s)",
                ("0123456789ab", "x", "not json"),
            )
    finally:
        conn.close()


def test_events_read_back_filtered_and_paged(settings):
    from app.repo.events import SqlEventStore

    store, game = SqlEventStore(settings), uuid.uuid4().hex[:12]
    later = T0 + timedelta(minutes=5)
    store.add(game, T0, [{"type": "game_started", "day": 0, "level": 1, "data": {}}])
    store.add(game, later, [{"type": "hired", "day": 2, "level": 1, "data": {"n": 1}}] * 2)
    since_later = [r for r in store.read(None, later, 0, 100) if r["game"] == game]
    assert [r["type"] for r in since_later] == ["hired", "hired"]
    assert since_later[0]["at"] == later and since_later[0]["data"] == {"n": 1}
    first = store.read("hired", T0, 0, 1)
    assert len(first) == 1 and first[0]["type"] == "hired"
    rest = store.read("hired", T0, first[0]["id"], 100)
    assert first[0]["id"] not in [r["id"] for r in rest] and len(rest) >= 1
    assert [r["type"] for r in store.read(None, None, 0, 1000) if r["game"] == game] == [
        "game_started",
        "hired",
        "hired",
    ]


def test_events_of_one_game_with_their_own_times(settings):
    from app.repo.events import SqlEventStore

    store = SqlEventStore(settings)
    mine, other = uuid.uuid4().hex[:12], uuid.uuid4().hex[:12]
    earlier = T0 - timedelta(seconds=30)
    store.add(
        mine,
        T0,
        [
            {
                "type": "session_start",
                "day": 1,
                "level": 1,
                "data": {"session": "s"},
                "at": earlier,
            },
            {"type": "window_opened", "day": 1, "level": 1, "data": {"window": "jobs"}},
        ],
    )
    store.add(other, T0, [{"type": "session_start", "day": 0, "level": 1, "data": {}}])
    rows = store.read(None, None, 0, 1000, mine)
    assert [(r["type"], r["at"]) for r in rows] == [
        ("session_start", earlier),
        ("window_opened", T0),
    ]
    assert {r["game"] for r in rows} == {mine}
    assert [r["game"] for r in store.read("session_start", None, 0, 1000, other)] == [other]


def test_events_of_one_build(settings):
    from app.repo.events import SqlEventStore

    store, game = SqlEventStore(settings), uuid.uuid4().hex[:12]
    build = uuid.uuid4().hex[:7]
    store.add(
        game,
        T0,
        [
            {"type": "game_started", "day": 0, "level": 1, "data": {"build": build}},
            {"type": "hired", "day": 1, "level": 1, "data": {"build": "other00"}},
            {"type": "hired", "day": 2, "level": 1, "data": {}},
        ],
    )
    rows = store.read(None, None, 0, 1000, game, build)
    assert [(r["type"], r["data"]) for r in rows] == [("game_started", {"build": build})]
    assert len(store.read(None, None, 0, 1000, game)) == 3
