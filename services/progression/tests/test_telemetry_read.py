"""Reading balancing telemetry back (#126): summarize() and the two GET endpoints."""

from datetime import timedelta

from fastapi.testclient import TestClient

from app.domain import telemetry
from app.main import create_app
from tests.fakes import T0, FakeClock, FakeContent, MemoryEventStore, MemorySaveStore


def row(game: str, kind: str, minutes: float = 0, day: float = 0, level: int = 1, **data):
    base = {"cash": 100, "xp": 0, "office": 1, "team": 0}
    return {
        "game": game,
        "type": kind,
        "at": T0 + timedelta(minutes=minutes),
        "day": day,
        "level": level,
        "data": base | data,
    }


def app_row(game, size, model, review, lifetime):
    return row(game, "app_shipped", size=size, model=model, review=review, lifetime=lifetime)


ROWS = [
    row("g1", "game_started"),
    row("g2", "game_started"),
    row("g1", "level_up", minutes=10, day=200, level=2, to=2),
    row("g2", "level_up", minutes=30, day=400, level=2, to=2),
    row("g3", "level_up", minutes=99, day=600, level=2, to=2),  # its start isn't in the rows
    row("g1", "office_moved", minutes=20, day=300, level=2, to=2),
    row("g1", "upgrade_bought", day=10, level=1, id="coffee"),
    row("g2", "upgrade_bought", day=30, level=3, id="coffee"),
    row("g2", "upgrade_bought", day=50, id="linter"),
    row("g1", "unlock_bought", id="genre:rpg"),
    row("g1", "researched", id="rpg"),
    row("g1", "hired", level=1, role="intern", n=3),
    row("g2", "hired", level=3, role="intern", n=1),
    row("g2", "let_go", role="intern", n=2),
    row("g2", "let_go", role="junior-dev", n=1),
    row("g1", "strike_started", day=100),
    row("g1", "strike_ended", day=104),
    row("g2", "strike_started", day=50),
    app_row("g1", "small", "paid", 6.0, 1000),
    app_row("g2", "small", "ads", 8.0, 3000),
    row("g1", "month", month=1, cash=500, bank=10, loc_written=100, earned=50),
    row("g2", "month", month=1, cash=700, bank=30, loc_written=300, earned=70),
    row("g1", "save_rejected", problems=["cash: too much", "day: too far", "cash: again"]),
]


def test_spread():
    assert telemetry.spread([]) == {"n": 0, "p25": None, "median": None, "p75": None}
    assert telemetry.spread([5]) == {"n": 1, "p25": 5, "median": 5, "p75": 5}
    assert telemetry.spread([4, 1, 3, 2]) == {"n": 4, "p25": 1.75, "median": 2.5, "p75": 3.25}


def test_summary_of_no_events():
    out = telemetry.summarize([])
    assert out["games"] == 0 and out["levels"] == {} and out["strikes"]["rate"] is None


def test_odd_rows_are_skipped_not_fatal():
    odd = [
        row("g1", "month"),
        row("g1", "hired", role=["x"]),
        row("g1", "app_shipped", size="small"),
    ]
    out = telemetry.summarize(odd)
    assert out["months"] == {} and out["hires"] == {}
    assert out["apps"]["by_size"]["small"] == {"n": 1, "review": None, "lifetime": None}


def test_summary_numbers():
    out = telemetry.summarize(ROWS)
    assert out["games"] == 3
    assert out["events"]["upgrade_bought"] == 3
    level2 = out["levels"]["2"]
    assert level2["games"] == 3
    assert level2["day"]["median"] == 400
    assert level2["minutes"] == {"n": 2, "p25": 15.0, "median": 20.0, "p75": 25.0}
    assert out["offices"]["2"]["minutes"]["median"] == 20
    assert list(out["upgrades"]) == ["coffee", "linter"]  # most bought first
    assert out["upgrades"]["coffee"] == {"n": 2, "level": 2, "day": 20}
    assert out["unlocks"]["genre:rpg"]["n"] == 1 and out["research"]["rpg"]["n"] == 1
    assert out["hires"] == {
        "intern": {"hired": 4, "let_go": 2, "level": 2},
        "junior-dev": {"hired": 0, "let_go": 1, "level": None},
    }
    assert out["strikes"] == {
        "games": 2,
        "rate": 0.667,
        "started": 2,
        "days": {"n": 1, "p25": 4, "median": 4, "p75": 4},
    }
    assert out["apps"]["by_size"]["small"] == {"n": 2, "review": 7.0, "lifetime": 2000}
    assert set(out["apps"]["by_model"]) == {"ads", "paid"}
    month = out["months"]["1"]
    assert (month["games"], month["cash"], month["bank"], month["earned"]) == (2, 600, 20, 60)
    assert out["rejections"] == {"cash": 2, "day": 1}


# ---------------------------------------------------------------- the endpoints


def make(events: MemoryEventStore) -> TestClient:
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        clock=FakeClock(),
        content=FakeContent(),
        event_store=events,
    )
    return TestClient(app)


def stored(n: int) -> MemoryEventStore:
    events = MemoryEventStore()
    for i in range(n):
        kind = "hired" if i % 2 else "upgrade_bought"
        data = {"role": "intern", "n": 1} if i % 2 else {"id": "coffee"}
        event = {"type": kind, "day": i, "level": 1, "data": data}
        events.add("abcdef012345", T0 + timedelta(minutes=i), [event])
    return events


def test_summary_endpoint_uses_new_games():
    events = MemoryEventStore()
    client = make(events)
    client.post("/saves")
    res = client.get("/telemetry/summary")
    assert res.status_code == 200
    out = res.json()
    assert (out["games"], out["rows"], out["truncated"], out["since"]) == (1, 1, False, None)
    assert out["events"] == {"game_started": 1}


def test_summary_since_filters_by_time():
    client = make(stored(4))
    since = (T0 + timedelta(minutes=2)).isoformat()
    out = client.get("/telemetry/summary", params={"since": since}).json()
    assert out["rows"] == 2 and out["since"] == since


def test_events_endpoint_filters_and_pages():
    client = make(stored(5))
    first = client.get("/telemetry/events", params={"limit": 2}).json()
    assert [e["id"] for e in first["events"]] == [1, 2] and first["next"] == 2
    assert first["events"][0]["at"] == T0.isoformat()
    assert first["events"][0]["game"] == "abcdef012345"
    rest = client.get("/telemetry/events", params={"after": first["next"]}).json()
    assert [e["id"] for e in rest["events"]] == [3, 4, 5] and rest["next"] is None
    hires = client.get("/telemetry/events", params={"type": "hired"}).json()["events"]
    assert {e["type"] for e in hires} == {"hired"} and len(hires) == 2


def test_events_endpoint_checks_its_parameters():
    client = make(MemoryEventStore())
    for params in ({"limit": 0}, {"limit": 5001}, {"after": -1}, {"since": "yesterday"}):
        res = client.get("/telemetry/events", params=params)
        assert res.status_code == 422 and res.json()["error"] == "validation_error"
