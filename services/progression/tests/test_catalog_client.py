"""HttpCatalog against a fake HTTP transport: what counts as not found vs unavailable."""

import httpx
import pytest

from app.clients.catalog import CatalogNotFound, CatalogUnavailable, HttpCatalog
from app.domain.economy import StageDef, TierDef, UpgradeDef

TIER = {
    "id": "junior-dev",
    "name": "Junior Developer",
    "description": "Copies from forums.",
    "display_order": 2,
    "unlock_stage": 2,
    "home_stage": 3,
    "base_cost": 120,
    "cost_growth": 1.15,
    "lps": 10,
    "wage": 3.5,
    "global_mult": 1.0,
    "max_quantity": None,
}
UPGRADE = {
    "id": "slack-huddles",
    "name": "Slack Huddles",
    "description": "Remote staff now feel watched.",
    "category": "management",
    "required_stage": 2,
    "cost_loc": 3000,
    "effect": "remote_add",
    "target_tier": None,
    "value": 0.15,
    "display_order": 40,
}
STAGE = {"number": 2, "name": "The Garage", "description": "Smells like oil.", "cost": 500}


def catalog(handler) -> tuple[HttpCatalog, list[str]]:
    seen: list[str] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.raw_path.decode())
        return handler(request)

    return HttpCatalog("http://catalog:8000", 2.0, httpx.MockTransport(record)), seen


def test_reads_definitions():
    bodies = {"/tiers/junior-dev": TIER, "/upgrades/slack-huddles": UPGRADE, "/stages/2": STAGE}
    c, _ = catalog(lambda r: httpx.Response(200, json=bodies[r.url.path]))
    assert c.tier("junior-dev") == TierDef(
        "junior-dev", "Junior Developer", 2, 3, 120, 1.15, 10, 3.5
    )
    assert c.upgrade("slack-huddles") == UpgradeDef(
        "slack-huddles", "Slack Huddles", 2, 3000, "remote_add", 0.15, None
    )
    assert c.stage(2) == StageDef(2, "The Garage", 500)


def test_404_is_not_found():
    bodies = {"/tiers/x": "tier_not_found", "/upgrades/x": "upgrade_not_found"}
    bodies["/stages/9"] = "stage_not_found"
    c, _ = catalog(lambda r: httpx.Response(404, json={"error": bodies[r.url.path]}))
    for call in (lambda: c.tier("x"), lambda: c.upgrade("x"), lambda: c.stage(9)):
        with pytest.raises(CatalogNotFound):
            call()


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500, json={"error": "internal"}),
        httpx.Response(503, json={"error": "db_unavailable"}),
        httpx.Response(401, json={"error": "admin_key_required"}),
        httpx.Response(200, json={"id": "junior-dev"}),  # body doesn't fit the Tier model
        httpx.Response(200, text="<html>gateway</html>"),
        # 404s that aren't catalog saying "no such tier": a stopped app, a wrong URL.
        httpx.Response(404, text="Container App is stopped or does not exist"),
        httpx.Response(404, json={"detail": "Not Found"}),
        httpx.Response(404, json={"error": "upgrade_not_found"}),  # the wrong kind
    ],
)
def test_anything_else_is_unavailable(response):
    c, _ = catalog(lambda r: response)
    with pytest.raises(CatalogUnavailable):
        c.tier("junior-dev")


@pytest.mark.parametrize("exc", [httpx.ConnectTimeout("slow"), httpx.ConnectError("refused")])
def test_timeouts_and_connection_errors_are_unavailable(exc):
    def fail(request):
        raise exc

    c, _ = catalog(fail)
    with pytest.raises(CatalogUnavailable):
        c.stage(2)


def test_ids_are_url_encoded():
    c, seen = catalog(lambda r: httpx.Response(404, json={"error": "tier_not_found"}))
    with pytest.raises(CatalogNotFound):
        c.tier("a/b?c")
    assert seen == ["/tiers/a%2Fb%3Fc"]


def test_a_slow_catalog_is_cut_off_at_the_budget():
    import time

    def slow(request):
        time.sleep(1.0)  # e.g. a body dripping in byte by byte
        return httpx.Response(200, json=TIER)

    c = HttpCatalog("http://catalog:8000", 0.2, httpx.MockTransport(slow))
    started = time.monotonic()
    with pytest.raises(CatalogUnavailable, match="no answer"):
        c.tier("junior-dev")
    assert time.monotonic() - started < 0.6
    c.close()
    assert c.client.is_closed


def test_httpx_request_lines_stay_out_of_the_log():
    import logging

    from app.logging_setup import configure_logging

    configure_logging("INFO")
    assert logging.getLogger("httpx").getEffectiveLevel() == logging.WARNING


def test_the_app_closes_the_catalog_client_on_shutdown():
    from fastapi.testclient import TestClient

    from app.main import create_app
    from tests.fakes import MemoryGameStore

    app = create_app(
        run_migrations_on_startup=False, db_ping=lambda: True, game_store=MemoryGameStore()
    )
    with TestClient(app):
        assert not app.state.catalog.client.is_closed
    assert app.state.catalog.client.is_closed


# --- definitions catalog itself would refuse (spec §5) -------------------------------------


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/tiers/junior-dev", {**TIER, "id": "intern"}),  # not what we asked for
        ("/tiers/junior-dev", {**TIER, "base_cost": -120}),
        ("/tiers/junior-dev", {**TIER, "cost_growth": 5}),
        ("/tiers/junior-dev", {**TIER, "global_mult": 0.5}),
        ("/tiers/junior-dev", {**TIER, "unlock_stage": 4, "home_stage": 3}),
        ("/tiers/junior-dev", {**TIER, "max_quantity": 0}),
        ("/upgrades/slack-huddles", {**UPGRADE, "id": "other"}),
        ("/upgrades/slack-huddles", {**UPGRADE, "cost_loc": -1}),
        # Values outside their effect's range (spec §4.6).
        ("/upgrades/slack-huddles", {**UPGRADE, "value": 0.6}),
        ("/upgrades/slack-huddles", {**UPGRADE, "value": -0.1}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "wage_mult", "value": 0}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "wage_mult", "value": 1.5}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "click_add", "value": 0}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "click_mult", "value": 0.5}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "tier_mult", "value": 0}),
        ("/upgrades/slack-huddles", {**UPGRADE, "effect": "billing_mult", "value": 0.9}),
        # target_tier only goes with tier_mult.
        ("/upgrades/slack-huddles", {**UPGRADE, "target_tier": "intern"}),
        ("/stages/2", {**STAGE, "cost": -500}),  # expanding would pay the player
        ("/stages/2", {**STAGE, "number": 3}),
    ],
)
def test_an_invalid_definition_is_unavailable(path, body):
    c, _ = catalog(lambda r: httpx.Response(200, json=body))
    call = {
        "/tiers/junior-dev": lambda: c.tier("junior-dev"),
        "/upgrades/slack-huddles": lambda: c.upgrade("slack-huddles"),
        "/stages/2": lambda: c.stage(2),
    }[path]
    with pytest.raises(CatalogUnavailable):
        call()


@pytest.mark.parametrize(
    ("effect", "value", "target_tier"),
    [
        ("click_add", 0.01, None),
        ("click_mult", 1, None),
        ("tier_mult", 2, "intern"),
        ("tier_mult", 1.5, None),
        ("billing_mult", 1.25, None),
        ("wage_mult", 0.1, None),
        ("wage_mult", 1, None),
        ("remote_add", 0, None),
        ("remote_add", 0.5, None),
    ],
)
def test_upgrade_values_at_the_edges_of_their_range_are_accepted(effect, value, target_tier):
    body = {**UPGRADE, "effect": effect, "value": value, "target_tier": target_tier}
    c, _ = catalog(lambda r: httpx.Response(200, json=body))
    u = c.upgrade("slack-huddles")
    assert (u.effect, u.value, u.target_tier) == (effect, value, target_tier)


def test_infinity_is_unavailable():
    raw = b'{"number": 2, "name": "The Garage", "cost": Infinity}'
    c, _ = catalog(lambda r: httpx.Response(200, content=raw))
    with pytest.raises(CatalogUnavailable):
        c.stage(2)


# --- a catalog that hangs ---------------------------------------------------------------------


def test_a_dripping_body_is_abandoned_at_the_deadline():
    import time

    closed = []

    class Drip(httpx.SyncByteStream):
        def __iter__(self):
            for _ in range(50):
                time.sleep(0.05)
                yield b" "

        def close(self):
            closed.append(True)

    c = HttpCatalog(
        "http://catalog:8000",
        0.2,
        httpx.MockTransport(lambda r: httpx.Response(200, stream=Drip())),
    )
    started = time.monotonic()
    with pytest.raises(CatalogUnavailable):
        c.tier("junior-dev")
    assert time.monotonic() - started < 0.6
    for _ in range(20):  # the worker stops reading soon after the deadline, too
        if closed:
            break
        time.sleep(0.05)
    assert closed
    c.close()


def test_when_catalog_hangs_extra_calls_fail_at_once_and_it_recovers():
    import threading
    import time

    release = threading.Event()

    def handler(request):
        release.wait(5)  # catalog hangs until the test lets it go
        return httpx.Response(200, json=TIER)

    c = HttpCatalog("http://catalog:8000", 0.3, httpx.MockTransport(handler), max_calls=2)
    outcomes: list[str] = []

    def buy():
        try:
            c.tier("junior-dev")
            outcomes.append("ok")
        except CatalogUnavailable:
            outcomes.append("503")

    waiting = [threading.Thread(target=buy) for _ in range(2)]
    for t in waiting:
        t.start()
    time.sleep(0.1)  # both slots are now held by calls stuck in catalog
    started = time.monotonic()
    with pytest.raises(CatalogUnavailable, match="too many"):
        c.tier("junior-dev")
    assert time.monotonic() - started < 0.05  # refused at once, not queued
    for t in waiting:
        t.join()
    assert outcomes == ["503", "503"]  # the callers got their answer at the deadline
    release.set()  # catalog comes back; the stuck threads finish and free their slots
    for _ in range(40):
        try:
            assert c.tier("junior-dev").id == "junior-dev"
            break
        except CatalogUnavailable:
            time.sleep(0.05)
    else:
        pytest.fail("purchases never recovered")
    c.close()
