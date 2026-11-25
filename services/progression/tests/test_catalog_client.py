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
