import pytest
from fastapi.testclient import TestClient

from app.errors import ApiError
from app.main import create_app
from tests.fakes import FakeCatalogRepo
from tests.test_catalog_domain import TIER, UPGRADE

KEY = "test-admin-key"
ADMIN = {"X-Admin-Key": KEY}
STAGES = [
    {"number": 1, "name": "The Basement", "description": "", "cost": 0},
    {"number": 2, "name": "The Garage", "description": "", "cost": 500},
]
INTERN = {**TIER, "id": "intern", "name": "Unpaid Intern", "display_order": 1}
KEYBOARD = {
    **UPGRADE,
    "id": "mech-keyboard",
    "required_stage": 1,
    "effect": "click_add",
    "value": 1,
    "display_order": 10,
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("CATALOG_ADMIN_KEY", KEY)
    repo = FakeCatalogRepo(STAGES, [TIER, INTERN], [UPGRADE, KEYBOARD])
    app = create_app(run_migrations_on_startup=False, db_ping=lambda: True, repo=repo)
    return TestClient(app, raise_server_exceptions=False)


def body_without_id(row):
    return {k: v for k, v in row.items() if k != "id"}


def test_catalog_returns_everything_in_order(client):
    res = client.get("/catalog")
    assert res.status_code == 200
    body = res.json()
    assert [s["number"] for s in body["stages"]] == [1, 2]
    assert [t["id"] for t in body["tiers"]] == ["intern", "junior-dev"]
    assert [u["id"] for u in body["upgrades"]] == ["mech-keyboard", "slack-huddles"]
    assert body["tiers"][1] == TIER


def test_reads_are_public(client):
    assert client.get("/tiers/junior-dev").json() == TIER
    assert client.get("/upgrades/slack-huddles").json() == UPGRADE
    assert client.get("/stages/2").json()["name"] == "The Garage"
    assert len(client.get("/stages").json()) == 2


@pytest.mark.parametrize(
    ("path", "error"),
    [
        ("/stages/3", "stage_not_found"),
        ("/stages/9", "stage_not_found"),
        ("/tiers/nobody", "tier_not_found"),
        ("/tiers/Bad_Id", "tier_not_found"),
        ("/upgrades/nothing", "upgrade_not_found"),
    ],
)
def test_unknown_ids_are_404(client, path, error):
    res = client.get(path)
    assert res.status_code == 404
    assert res.json()["error"] == error


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("put", "/stages/2", {"name": "G", "cost": 1}),
        ("post", "/tiers", {**TIER, "id": "new-tier"}),
        ("put", "/tiers/junior-dev", body_without_id(TIER)),
        ("delete", "/tiers/junior-dev", None),
        ("post", "/upgrades", {**UPGRADE, "id": "new-upgrade"}),
        ("put", "/upgrades/slack-huddles", body_without_id(UPGRADE)),
        ("delete", "/upgrades/slack-huddles", None),
    ],
)
@pytest.mark.parametrize("headers", [{}, {"X-Admin-Key": "wrong"}])
def test_writes_need_the_admin_key(client, method, path, body, headers):
    res = client.request(method, path, json=body, headers=headers)
    assert res.status_code == 401
    assert res.json()["error"] == "admin_key_required"
    # Nothing changed.
    assert client.get("/tiers/junior-dev").status_code == 200


def test_writes_refused_when_no_key_configured(monkeypatch):
    monkeypatch.delenv("CATALOG_ADMIN_KEY", raising=False)
    app = create_app(run_migrations_on_startup=False, repo=FakeCatalogRepo(STAGES))
    res = TestClient(app).put(
        "/stages/2", json={"name": "G", "cost": 1}, headers={"X-Admin-Key": ""}
    )
    assert res.status_code == 401


def test_put_stage(client):
    res = client.put("/stages/2", json={"name": "Big Garage", "cost": 750}, headers=ADMIN)
    assert res.status_code == 200
    assert res.json() == {"number": 2, "name": "Big Garage", "description": "", "cost": 750}
    assert client.get("/stages/2").json()["cost"] == 750


def test_put_stage_rules(client):
    res = client.put("/stages/1", json={"name": "Basement", "cost": 5}, headers=ADMIN)
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"
    assert (
        client.put("/stages/6", json={"name": "Moon", "cost": 1}, headers=ADMIN).status_code == 404
    )
    assert (
        client.put("/stages/3", json={"name": "Cowork", "cost": 1}, headers=ADMIN).status_code
        == 404
    )


def test_stages_cannot_be_created_or_deleted(client):
    assert client.post("/stages", json=STAGES[1], headers=ADMIN).status_code == 405
    assert client.delete("/stages/2", headers=ADMIN).status_code == 405


@pytest.mark.parametrize(
    ("table", "row", "kind"),
    [("tiers", TIER, "tier"), ("upgrades", UPGRADE, "upgrade")],
)
def test_crud_round_trip(client, table, row, kind):
    new = {**row, "id": f"new-{kind}", "name": "Fresh"}
    res = client.post(f"/{table}", json=new, headers=ADMIN)
    assert res.status_code == 201
    assert res.json() == new
    assert client.get(f"/{table}/new-{kind}").json() == new

    again = client.post(f"/{table}", json=new, headers=ADMIN)
    assert again.status_code == 409
    assert again.json()["error"] == f"{kind}_exists"

    changed = {**body_without_id(new), "name": "Renamed"}
    res = client.put(f"/{table}/new-{kind}", json=changed, headers=ADMIN)
    assert res.status_code == 200
    assert res.json()["name"] == "Renamed"
    assert client.get(f"/{table}/new-{kind}").json()["name"] == "Renamed"

    res = client.delete(f"/{table}/new-{kind}", headers=ADMIN)
    assert res.status_code == 204
    assert res.content == b""
    assert client.get(f"/{table}/new-{kind}").status_code == 404
    assert client.delete(f"/{table}/new-{kind}", headers=ADMIN).status_code == 404
    missing = client.put(f"/{table}/new-{kind}", json=changed, headers=ADMIN)
    assert missing.status_code == 404
    assert missing.json()["error"] == f"{kind}_not_found"


@pytest.mark.parametrize(
    ("table", "body"),
    [
        ("tiers", {**TIER, "id": "x"}),
        ("tiers", {**TIER, "id": "Big-Boss"}),
        ("tiers", {**TIER, "id": "bad-stages", "unlock_stage": 4, "home_stage": 2}),
        ("tiers", {**TIER, "id": "no-cost", "base_cost": 0}),
        ("tiers", {**TIER, "id": "no-lps", "lps": None}),
        ("upgrades", {**UPGRADE, "id": "too-strong", "value": 0.9}),
        ("upgrades", {**UPGRADE, "id": "bad-target", "target_tier": "intern"}),
        ("upgrades", {**UPGRADE, "id": "bad-effect", "effect": "teleport"}),
        ("upgrades", {k: v for k, v in UPGRADE.items() if k != "effect"}),
    ],
)
def test_create_rejects_invalid_definitions(client, table, body):
    res = client.post(f"/{table}", json=body, headers=ADMIN)
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_nan_is_rejected(client):
    res = client.post(
        "/tiers",
        content='{"id":"nan-tier","name":"N","unlock_stage":1,"home_stage":1,"base_cost":NaN,'
        '"cost_growth":1.15,"lps":1,"wage":0}',
        headers={**ADMIN, "Content-Type": "application/json"},
    )
    assert res.status_code == 422


def test_put_tier_validates(client):
    bad = {**body_without_id(TIER), "cost_growth": 9}
    res = client.put("/tiers/junior-dev", json=bad, headers=ADMIN)
    assert res.status_code == 422
    assert "cost_growth" in res.json()["message"]


def test_put_unknown_id_is_404_even_with_a_bad_body(client):
    bad = {**body_without_id(TIER), "cost_growth": 9}
    res = client.put("/tiers/nobody", json=bad, headers=ADMIN)
    assert res.status_code == 404
    assert res.json()["error"] == "tier_not_found"


def test_db_errors_become_503_or_500(monkeypatch):
    class BrokenRepo(FakeCatalogRepo):
        def __init__(self, error):
            super().__init__()
            self.error = error

        def list_items(self, table):
            raise self.error

    waking = ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")
    for error, status, code in [(waking, 503, "db_unavailable"), (RuntimeError(), 500, "internal")]:
        app = create_app(run_migrations_on_startup=False, repo=BrokenRepo(error))
        res = TestClient(app, raise_server_exceptions=False).get("/tiers")
        assert res.status_code == status
        assert res.json()["error"] == code
