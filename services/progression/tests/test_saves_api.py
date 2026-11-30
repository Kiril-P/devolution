"""POST/GET/PUT /saves with an in-memory store, a fake clock and fixed content."""

import copy
import json

import pytest
from fastapi.testclient import TestClient

from app.api.saves import MAX_BODY_BYTES
from app.main import create_app
from tests.fakes import FakeClock, FakeContent, MemorySaveStore, past_the_opening

MISSING = "4f1c2a3e-0000-4000-8000-000000000000"


@pytest.fixture
def env():
    store, clock = MemorySaveStore(), FakeClock()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=store,
        clock=clock,
        content=FakeContent(),
    )
    return TestClient(app), store, clock


def create(client: TestClient) -> dict:
    res = client.post("/saves")
    assert res.status_code == 201
    return res.json()


def test_create_starts_a_new_game(env):
    client, store, clock = env
    body = create(client)
    assert body["revision"] == 1
    save = body["save"]
    assert save["id"] == body["id"] and save["version"] == 3
    assert save["cash"] == 2000 and save["day"] == 0
    assert 0 <= save["seed"] < 2**32
    assert store.saves[body["id"]].updated_at == clock.now
    assert create(client)["id"] != body["id"]


def test_get_returns_the_stored_save(env):
    client, _, _ = env
    body = create(client)
    res = client.get(f"/saves/{body['id']}")
    assert res.status_code == 200
    assert res.json() == body


@pytest.mark.parametrize("save_id", [MISSING, "not-a-uuid"])
def test_unknown_save_is_404(env, save_id):
    client, _, _ = env
    res = client.get(f"/saves/{save_id}")
    assert res.status_code == 404
    assert res.json()["error"] == "save_not_found"
    res = client.put(f"/saves/{save_id}", json={"revision": 1, "save": {}})
    assert res.status_code == 404
    assert res.json()["error"] == "save_not_found"


def played(save: dict, seconds: float, **changes) -> dict:
    """The save after `seconds` of play, nothing happening (no staff, so no salaries)."""
    nxt = copy.deepcopy(save)
    nxt["day"] += seconds / 2
    nxt["paid_month"] = int(nxt["day"] // 30)
    nxt.update(changes)
    return nxt


def test_put_stores_a_valid_save_and_bumps_the_revision(env):
    client, store, clock = env
    body = create(client)
    clock.advance(10)
    save = past_the_opening(store, body["id"])
    nxt = played(save, 10, cash=1600, staff={"intern": 1})
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": nxt})
    assert res.status_code == 200
    assert res.json() == {"id": body["id"], "revision": 2}
    stored = store.saves[body["id"]]
    assert (stored.revision, stored.data, stored.updated_at) == (2, nxt, clock.now)
    assert client.get(f"/saves/{body['id']}").json()["save"] == nxt


def test_put_on_an_old_revision_is_409_with_the_stored_save(env):
    client, _, clock = env
    body = create(client)
    clock.advance(10)
    first = played(body["save"], 10)
    assert (
        client.put(f"/saves/{body['id']}", json={"revision": 1, "save": first}).status_code == 200
    )
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": played(first, 0)})
    assert res.status_code == 409
    out = res.json()
    assert out["error"] == "stale_revision" and out["message"]
    assert (out["revision"], out["save"]) == (2, first)


def test_a_cheating_save_is_422_with_the_problems_and_the_stored_save(env):
    client, store, clock = env
    body = create(client)
    clock.advance(10)
    cheat = played(body["save"], 10, cash=1e9)
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": cheat})
    assert res.status_code == 422
    out = res.json()
    assert out["error"] == "rejected_save" and out["message"]
    assert any(p.startswith("cash:") for p in out["problems"])
    assert (out["revision"], out["save"]) == (1, body["save"])
    assert store.saves[body["id"]].revision == 1  # nothing stored


def test_the_server_clock_limits_the_days(env):
    client, _, clock = env
    body = create(client)
    clock.advance(10)
    res = client.put(
        f"/saves/{body['id']}", json={"revision": 1, "save": played(body["save"], 3600)}
    )
    assert res.status_code == 422
    assert any(p.startswith("day:") for p in res.json()["problems"])
    clock.advance(3600)
    res = client.put(
        f"/saves/{body['id']}", json={"revision": 1, "save": played(body["save"], 3600)}
    )
    assert res.status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        b"not json",
        b"[1, 2]",
        b'{"revision": 1}',
        b'{"revision": "1", "save": {}}',
        b'{"revision": true, "save": {}}',
        b'{"revision": 0, "save": {}}',
        b'{"revision": 1, "save": {"cash": NaN}}',
    ],
)
def test_a_malformed_body_is_422_validation_error(env, payload):
    client, _, _ = env
    body = create(client)
    res = client.put(
        f"/saves/{body['id']}", content=payload, headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_a_body_over_the_cap_is_413(env):
    client, _, _ = env
    body = create(client)
    big = json.dumps({"revision": 1, "save": {"x": "a" * MAX_BODY_BYTES}})
    res = client.put(
        f"/saves/{body['id']}", content=big, headers={"Content-Type": "application/json"}
    )
    assert res.status_code == 413
    assert res.json()["error"] == "payload_too_large"


def test_a_streamed_body_over_the_cap_is_413(env):
    client, _, _ = env
    body = create(client)

    def chunks():
        yield b'{"revision": 1, "save": {"x": "'
        for _ in range(MAX_BODY_BYTES // 10_000 + 1):
            yield b"a" * 10_000
        yield b'"}}'

    res = client.put(f"/saves/{body['id']}", content=chunks())
    assert res.status_code == 413


def test_cors_allows_put(env, monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        content=FakeContent(),
    )
    res = TestClient(app).options(
        f"/saves/{MISSING}",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "PUT"},
    )
    assert res.status_code == 200
    assert "PUT" in res.headers["access-control-allow-methods"]


def test_each_request_is_one_log_line_with_the_route(capsys):
    # A new app, made after capsys replaced stdout: the request log binds stdout then.
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=MemorySaveStore(),
        content=FakeContent(),
    )
    client = TestClient(app)
    create(client)
    client.get(f"/saves/{MISSING}")
    lines = [json.loads(x) for x in capsys.readouterr().out.splitlines() if x.startswith("{")]
    assert [(x["method"], x["route"], x["status"]) for x in lines] == [
        ("POST", "/saves", 201),
        ("GET", "/saves/{save_id}", 404),
    ]


class EditedContent(FakeContent):
    """Cached content with junior devs at $1,500; catalog meanwhile cut them to $1,200."""

    def __init__(self) -> None:
        super().__init__()
        self.newer = copy.deepcopy(self.content)
        next(r for r in self.newer["roles"] if r["id"] == "junior-dev")["hire"] = 1200
        self.refreshed = 0

    def refresh(self):
        self.refreshed += 1
        self.content = self.newer
        return self.newer


def test_a_refused_save_is_checked_again_with_fresh_definitions():
    store, clock = MemorySaveStore(), FakeClock()
    content = EditedContent()
    app = create_app(
        run_migrations_on_startup=False,
        db_ping=lambda: True,
        save_store=store,
        clock=clock,
        content=content,
    )
    client = TestClient(app)
    body = create(client)
    save = past_the_opening(store, body["id"])
    save["staff"] = {"junior-dev": 1}
    save["cash"] -= 1200  # the browser already uses the new price
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": save})
    assert res.status_code == 200, res.json()
    assert content.refreshed == 1


def test_the_per_save_slack_doesnt_add_up_over_the_game(env):
    client, _, clock = env
    body = create(client)
    save = copy.deepcopy(body["save"])
    clock.advance(10)
    save["day"] = 10  # 10 s allow at most 10.33 days (pace margin plus the per-save slack)
    res = client.put(f"/saves/{body['id']}", json={"revision": 1, "save": save})
    assert res.status_code == 200, res.json()
    clock.advance(10)
    save["day"] = 20  # fine for this save alone, but 20 s can't hold 20 days
    res = client.put(f"/saves/{body['id']}", json={"revision": 2, "save": save})
    assert res.status_code == 422
    assert any("old" in p for p in res.json()["problems"]), res.json()
