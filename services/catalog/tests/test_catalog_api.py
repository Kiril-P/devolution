import copy
import json

import pytest
from fastapi.testclient import TestClient

from app.domain.catalog import KINDS, LIST_KINDS
from app.errors import ApiError
from app.main import create_app
from tests.fakes import FakeCatalogRepo, fixture_rows, load_fixture

KEY = "test-admin-key"
ADMIN = {"X-Admin-Key": KEY}
CONTENT = load_fixture()
INTERN = copy.deepcopy(CONTENT["roles"][0])
NEW_ROLE = {**INTERN, "id": "pair-programmer", "name": "Pair Programmer", "order": 15}
NEW_CONTRACT = {**CONTENT["contracts"][0], "id": "pet-shop", "scripted": False}


@pytest.fixture
def repo():
    return FakeCatalogRepo(fixture_rows())


@pytest.fixture
def client(monkeypatch, repo):
    monkeypatch.setenv("CATALOG_ADMIN_KEY", KEY)
    app = create_app(run_migrations_on_startup=False, db_ping=lambda: True, repo=repo)
    return TestClient(app, raise_server_exceptions=False)


def test_content_is_the_full_fixture(client):
    res = client.get("/content")
    assert res.status_code == 200
    body = res.json()
    assert list(body) == list(CONTENT)
    assert body["balance"] == CONTENT["balance"]
    for key in LIST_KINDS.values():
        assert {i["id"] for i in body[key]} == {i["id"] for i in CONTENT[key]}, key
    # Items are served verbatim, in display order.
    assert body["roles"] == CONTENT["roles"]
    assert body["challenges"] == CONTENT["challenges"]


def test_reads_are_public(client):
    roles = client.get("/definitions/role")
    assert roles.status_code == 200
    assert roles.json() == CONTENT["roles"]
    assert client.get("/definitions/role/intern").json() == INTERN
    assert client.get("/definitions/balance").json() == [CONTENT["balance"]]
    assert client.get("/definitions/balance/default").json() == CONTENT["balance"]


@pytest.mark.parametrize(
    ("path", "error"),
    [
        ("/definitions/role/nobody", "definition_not_found"),
        ("/definitions/role/Bad_Id", "definition_not_found"),
        ("/definitions/balance/other", "definition_not_found"),
        ("/definitions/tiers", "unknown_kind"),
        ("/definitions/stage/1", "unknown_kind"),
    ],
)
def test_unknown_things_are_404(client, path, error):
    res = client.get(path)
    assert res.status_code == 404
    assert res.json()["error"] == error


def test_old_v2_routes_are_gone(client):
    for path in ("/catalog", "/tiers", "/upgrades", "/stages"):
        assert client.get(path).status_code == 404


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("post", "/definitions/role", NEW_ROLE),
        ("put", "/definitions/role/intern", INTERN),
        ("delete", "/definitions/role/intern", None),
        ("put", "/definitions/balance/default", CONTENT["balance"]),
    ],
)
@pytest.mark.parametrize("headers", [{}, {"X-Admin-Key": "wrong"}])
def test_writes_need_the_admin_key(client, method, path, body, headers):
    res = client.request(method, path, json=body, headers=headers)
    assert res.status_code == 401
    assert res.json()["error"] == "admin_key_required"
    # Nothing changed.
    assert client.get("/definitions/role/intern").json() == INTERN
    assert client.get("/definitions/role/pair-programmer").status_code == 404


def test_writes_refused_when_no_key_configured(monkeypatch):
    monkeypatch.delenv("CATALOG_ADMIN_KEY", raising=False)
    app = create_app(run_migrations_on_startup=False, repo=FakeCatalogRepo(fixture_rows()))
    res = TestClient(app).put("/definitions/role/intern", json=INTERN, headers={"X-Admin-Key": ""})
    assert res.status_code == 401


def test_crud_round_trip(client):
    res = client.post("/definitions/role", json=NEW_ROLE, headers=ADMIN)
    assert res.status_code == 201
    assert res.json() == NEW_ROLE
    assert client.get("/definitions/role/pair-programmer").json() == NEW_ROLE
    # Placed by its `order` (15): after the intern (10), before the junior dev (20).
    ids = [r["id"] for r in client.get("/content").json()["roles"]]
    assert ids[:3] == ["intern", "pair-programmer", "junior-dev"]

    again = client.post("/definitions/role", json=NEW_ROLE, headers=ADMIN)
    assert again.status_code == 409
    assert again.json()["error"] == "definition_exists"

    renamed = {**NEW_ROLE, "name": "Mob Programmer", "order": 1000}
    res = client.put("/definitions/role/pair-programmer", json=renamed, headers=ADMIN)
    assert res.status_code == 200
    assert res.json() == renamed
    assert client.get("/definitions/role/pair-programmer").json()["name"] == "Mob Programmer"
    assert client.get("/content").json()["roles"][-1]["id"] == "pair-programmer"

    res = client.delete("/definitions/role/pair-programmer", headers=ADMIN)
    assert res.status_code == 204
    assert res.content == b""
    assert client.get("/definitions/role/pair-programmer").status_code == 404
    assert client.delete("/definitions/role/pair-programmer", headers=ADMIN).status_code == 404
    missing = client.put("/definitions/role/pair-programmer", json=renamed, headers=ADMIN)
    assert missing.status_code == 404
    assert missing.json()["error"] == "definition_not_found"


def test_items_without_order_go_last_and_keep_their_place(client, repo):
    assert client.post("/definitions/contract", json=NEW_CONTRACT, headers=ADMIN).status_code == 201
    contracts = client.get("/definitions/contract").json()
    assert contracts[-1] == NEW_CONTRACT
    before = repo.get_row("contract", "bakery-landing")["display_order"]
    changed = {**CONTENT["contracts"][0], "title": "Landing page, now with croissants"}
    res = client.put("/definitions/contract/bakery-landing", json=changed, headers=ADMIN)
    assert res.status_code == 200
    assert repo.get_row("contract", "bakery-landing")["display_order"] == before
    assert client.get("/definitions/contract").json()[0] == changed


def test_put_balance(client):
    balance = {**CONTENT["balance"], "start_cash": 5000}
    res = client.put("/definitions/balance/default", json=balance, headers=ADMIN)
    assert res.status_code == 200
    assert client.get("/content").json()["balance"]["start_cash"] == 5000
    bad = {**CONTENT["balance"], "late_pay": 2}
    res = client.put("/definitions/balance/default", json=bad, headers=ADMIN)
    assert res.status_code == 422
    assert res.json()["message"] == "late_pay must be a number between 0 and 1."


def test_balance_cannot_be_created_or_deleted(client):
    res = client.post("/definitions/balance", json=CONTENT["balance"], headers=ADMIN)
    assert res.status_code == 405
    assert res.json()["error"] == "method_not_allowed"
    assert client.delete("/definitions/balance/default", headers=ADMIN).status_code == 405
    assert client.get("/definitions/balance/default").status_code == 200


@pytest.mark.parametrize(
    ("kind", "body", "message"),
    [
        ("role", {**NEW_ROLE, "id": "x"}, "id must match"),
        ("role", {**NEW_ROLE, "id": "Big-Boss"}, "id must match"),
        ("role", {**NEW_ROLE, "lps": None}, "lps must be a number >= 0."),
        ("role", {k: v for k, v in NEW_ROLE.items() if k != "salary"}, "salary is required."),
        ("role", {**NEW_ROLE, "mood": "happy"}, "mood is not a known field."),
        ("role", [NEW_ROLE], "body must be an object."),
        ("upgrade", {**CONTENT["upgrades"][0], "id": "x2", "effect": "teleport"}, "effect must"),
        ("challenge", {**CONTENT["challenges"][0], "id": "q2", "answer": 3}, "answer must"),
    ],
)
def test_create_rejects_invalid_definitions(client, kind, body, message):
    res = client.post(f"/definitions/{kind}", json=body, headers=ADMIN)
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"
    assert res.json()["message"].startswith(message)


def post_raw(client, kind: str, text: str):
    headers = {**ADMIN, "Content-Type": "application/json"}
    return client.post(f"/definitions/{kind}", content=text.encode(), headers=headers)


@pytest.mark.parametrize(
    ("kind", "text", "message"),
    [
        # 2.0 is a valid JSON number but would be stored as 2.0, not 2.
        ("role", '{"level": 2.0}', "level must be a whole number"),
        ("achievement", '{"order": 30.0}', "order must be a whole number"),
        # These raised inside the checks and came back as 500 `internal`.
        ("role", '{"hire": 1' + "0" * 400 + "}", "hire must be a number >= 0."),
        ("genre", '{"seasonal": {"\u00b2": 0.2}}', "seasonal key '²' must be a month"),
        ("role", '{"name": "Intern \\ud800"}', "name has an unpaired UTF-16 surrogate"),
        ("role", '{"\\ud800": 1}', "\\ud800 is not a known field."),
        ("role", '{"id": "constructor"}', "id can't be 'constructor'"),
        ("role", '{"id": "ab\\n"}', "id must match"),
    ],
)
def test_bad_values_are_422_not_500(client, kind, text, message):
    base = {**NEW_ROLE} if kind == "role" else {**CONTENT[LIST_KINDS[kind]][0], "id": "zz"}
    # Splice the raw JSON over the base item, so the value is sent exactly as written.
    body = json.dumps(base)[:-1] + ", " + text[1:]
    res = post_raw(client, kind, body)
    assert res.status_code == 422, res.text
    assert res.json()["error"] == "validation_error"
    assert res.json()["message"].startswith(message)


def test_create_unknown_kind_is_404(client):
    res = client.post("/definitions/stage", json={"id": "x1"}, headers=ADMIN)
    assert res.status_code == 404
    assert res.json()["error"] == "unknown_kind"


def test_nan_is_rejected(client):
    body = '{"id":"nan-role"' + ',"hire":NaN}'
    res = client.post(
        "/definitions/role", content=body, headers={**ADMIN, "Content-Type": "application/json"}
    )
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_invalid_json_is_422(client):
    res = client.post(
        "/definitions/role",
        content="{not json",
        headers={**ADMIN, "Content-Type": "application/json"},
    )
    assert res.status_code == 422
    assert res.json()["error"] == "validation_error"


def test_put_id_must_match_the_url(client):
    res = client.put("/definitions/role/intern", json={**INTERN, "id": "junior-dev"}, headers=ADMIN)
    assert res.status_code == 422
    assert "must match the id in the URL" in res.json()["message"]


def test_put_unknown_id_is_404_even_with_a_bad_body(client):
    res = client.put("/definitions/role/nobody", json={"lps": -1}, headers=ADMIN)
    assert res.status_code == 404
    assert res.json()["error"] == "definition_not_found"


def test_every_kind_can_be_listed(client):
    for kind in KINDS:
        assert client.get(f"/definitions/{kind}").status_code == 200, kind


def test_db_errors_become_503_or_500():
    class BrokenRepo(FakeCatalogRepo):
        def __init__(self, error):
            super().__init__()
            self.error = error

        def list_rows(self, kind=None):
            raise self.error

    waking = ApiError(503, "db_unavailable", "The database is waking up. Try again in a minute.")
    for error, status, code in [(waking, 503, "db_unavailable"), (RuntimeError(), 500, "internal")]:
        app = create_app(run_migrations_on_startup=False, repo=BrokenRepo(error))
        res = TestClient(app, raise_server_exceptions=False).get("/content")
        assert res.status_code == status
        assert res.json()["error"] == code


def test_content_without_balance_is_500():
    app = create_app(run_migrations_on_startup=False, repo=FakeCatalogRepo())
    res = TestClient(app, raise_server_exceptions=False).get("/content")
    assert res.status_code == 500
    assert res.json()["error"] == "internal"


# ---------------------------------------------------------------- rules across rows


@pytest.mark.parametrize(
    ("kind", "item"),
    [("achievement", "hello-world"), ("achievement", "the-last-commit"), ("role", "qa-tester"),
     ("role", "singularity")],
)  # fmt: skip
def test_definitions_the_game_code_uses_cannot_be_deleted(client, repo, kind, item):
    res = client.delete(f"/definitions/{kind}/{item}", headers=ADMIN)
    assert res.status_code == 409
    assert res.json() == {
        "error": "definition_required",
        "message": f"The game code uses {kind} {item} by id, so it can't be deleted. "
        "Edit it instead.",
    }
    assert repo.get_row(kind, item) is not None


def test_definitions_the_game_code_uses_can_still_be_edited(client):
    hello = {**next(a for a in CONTENT["achievements"] if a["id"] == "hello-world")}
    res = client.put(
        "/definitions/achievement/hello-world", json={**hello, "name": "Hi"}, headers=ADMIN
    )
    assert res.status_code == 200
    # The id can't change on a PUT: the body's id must be the URL's.
    moved = client.put(
        "/definitions/achievement/hello-world", json={**hello, "id": "hi-world"}, headers=ADMIN
    )
    assert moved.status_code == 422


def office_numbers(client) -> list[int]:
    return [o["number"] for o in client.get("/definitions/office").json()]


def office(number: int, item_id: str) -> dict:
    return {**CONTENT["offices"][-1], "id": item_id, "number": number}


def test_offices_stay_numbered_one_to_n(client):
    last = CONTENT["offices"][-1]
    assert office_numbers(client) == [1, 2, 3, 4, 5]
    for item in ("basement", "coworking"):  # office 1, and one in the middle
        res = client.delete(f"/definitions/office/{item}", headers=ADMIN)
        assert res.status_code == 409
        assert res.json()["error"] == "office_numbers_conflict"
    for number in (5, 7, 0):  # a repeat, a gap, and not a valid number at all
        res = client.post("/definitions/office", json=office(number, "moon"), headers=ADMIN)
        assert res.status_code == (422 if number == 0 else 409), number
    res = client.put(f"/definitions/office/{last['id']}", json={**last, "number": 6}, headers=ADMIN)
    assert res.status_code == 409
    assert res.json()["error"] == "office_numbers_conflict"
    assert office_numbers(client) == [1, 2, 3, 4, 5]

    # The next number, and deleting the last office, are fine.
    assert (
        client.post("/definitions/office", json=office(6, "moon"), headers=ADMIN).status_code == 201
    )
    assert client.delete("/definitions/office/moon", headers=ADMIN).status_code == 204
    assert client.delete(f"/definitions/office/{last['id']}", headers=ADMIN).status_code == 204
    assert office_numbers(client) == [1, 2, 3, 4]
    # An edit that keeps the number is fine.
    garage = {**CONTENT["offices"][1], "name": "Big Garage"}
    assert client.put("/definitions/office/garage", json=garage, headers=ADMIN).status_code == 200


def test_the_only_office_cannot_be_deleted(client, repo):
    for row in client.get("/definitions/office").json()[:0:-1]:
        assert client.delete(f"/definitions/office/{row['id']}", headers=ADMIN).status_code == 204
    res = client.delete("/definitions/office/basement", headers=ADMIN)
    assert res.status_code == 409
    assert "at least one office" in res.json()["message"]
    assert client.delete("/definitions/office/nowhere", headers=ADMIN).status_code == 404


def test_put_without_order_keeps_the_current_position(client, repo):
    """The UPDATE itself keeps display_order, so a row deleted and re-created between the
    PUT's read and its write keeps its new place instead of the one read earlier."""
    real_update = repo.update_row

    def recreated_in_between(kind, item_id, data, order):
        repo.rows[(kind, item_id)]["display_order"] = 990
        return real_update(kind, item_id, data, order)

    repo.update_row = recreated_in_between
    changed = {**CONTENT["contracts"][0], "title": "Landing page v2"}
    assert (
        client.put("/definitions/contract/bakery-landing", json=changed, headers=ADMIN).status_code
        == 200
    )
    assert repo.get_row("contract", "bakery-landing")["display_order"] == 990
    # Kinds with an `order` still move to it.
    role = {**INTERN, "order": 5}
    assert client.put("/definitions/role/intern", json=role, headers=ADMIN).status_code == 200
    assert repo.get_row("role", "intern")["display_order"] == 5
