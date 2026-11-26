import pytest

from app.domain.catalog import (
    INT_MAX,
    admin_key_ok,
    effect_value_problem,
    is_stage_number,
    is_transient_db_error,
    is_valid_id,
    nvarchar_length,
    stage_problem,
    tier_problem,
    upgrade_problem,
)

STAGE = {"name": "The Garage", "description": "", "cost": 500}
TIER = {
    "id": "junior-dev",
    "name": "Junior Developer",
    "description": "",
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
    "description": "",
    "category": "management",
    "required_stage": 2,
    "cost_loc": 3000,
    "effect": "remote_add",
    "target_tier": None,
    "value": 0.15,
    "display_order": 40,
}


@pytest.mark.parametrize("value", ["ab", "junior-dev", "a" * 40, "x1-2"])
def test_valid_ids(value):
    assert is_valid_id(value)


@pytest.mark.parametrize("value", ["a", "a" * 41, "Junior", "jr_dev", "jr dev", "", "jr/dev"])
def test_invalid_ids(value):
    assert not is_valid_id(value)


def test_stage_numbers():
    assert [n for n in range(-1, 8) if is_stage_number(n)] == [1, 2, 3, 4, 5]


def test_admin_key():
    assert admin_key_ok("secret", "secret")
    assert not admin_key_ok("wrong", "secret")
    assert not admin_key_ok(None, "secret")
    assert not admin_key_ok("", "secret")
    # No key configured: every write is refused, even an empty header.
    assert not admin_key_ok("", "")
    assert not admin_key_ok("anything", "")


def test_valid_stage():
    assert stage_problem(2, STAGE) is None
    assert stage_problem(1, {**STAGE, "cost": 0}) is None


@pytest.mark.parametrize(
    ("number", "change", "fragment"),
    [
        (2, {"cost": -1}, "cost"),
        (1, {"cost": 10}, "Stage 1"),
        (2, {"name": ""}, "name"),
        (2, {"name": "x" * 81}, "name"),
        (2, {"description": "x" * 301}, "description"),
    ],
)
def test_invalid_stage(number, change, fragment):
    assert fragment in stage_problem(number, {**STAGE, **change})


def test_valid_tier_edges():
    assert tier_problem(TIER) is None
    edges = {"unlock_stage": 5, "home_stage": 5, "cost_growth": 3.0, "lps": 0, "wage": 0}
    assert tier_problem({**TIER, **edges, "max_quantity": 1}) is None
    assert tier_problem({**TIER, "unlock_stage": 1, "home_stage": 1, "cost_growth": 1.0}) is None


@pytest.mark.parametrize(
    ("change", "fragment"),
    [
        ({"unlock_stage": 0}, "unlock_stage"),
        ({"unlock_stage": 4, "home_stage": 3}, "unlock_stage"),
        ({"home_stage": 6}, "home_stage"),
        ({"base_cost": 0}, "base_cost"),
        ({"cost_growth": 0.99}, "cost_growth"),
        ({"cost_growth": 3.01}, "cost_growth"),
        ({"lps": -1}, "lps"),
        ({"wage": -0.5}, "wage"),
        ({"global_mult": 0.5}, "global_mult"),
        ({"max_quantity": 0}, "max_quantity"),
        ({"name": ""}, "name"),
    ],
)
def test_invalid_tier(change, fragment):
    assert fragment in tier_problem({**TIER, **change})


@pytest.mark.parametrize(
    ("effect", "good", "bad"),
    [
        ("click_add", [0.01, 5], [0, -1]),
        ("click_mult", [1, 2], [0.99, 0]),
        ("tier_mult", [1, 1.5], [0.5]),
        ("billing_mult", [1, 3], [0.9]),
        ("wage_mult", [0.1, 0.9, 1], [0.09, 1.01]),
        ("remote_add", [0, 0.15, 0.5], [-0.01, 0.51]),
    ],
)
def test_effect_value_ranges(effect, good, bad):
    assert all(effect_value_problem(effect, v) is None for v in good)
    assert all(effect in effect_value_problem(effect, v) for v in bad)


def test_unknown_effect():
    assert "effect must be one of" in effect_value_problem("teleport", 1)


def test_valid_upgrade():
    assert upgrade_problem(UPGRADE) is None
    targeted = {**UPGRADE, "effect": "tier_mult", "value": 2, "target_tier": "junior-dev"}
    assert upgrade_problem(targeted) is None
    # target_tier is not checked against existing tiers, by design.
    assert upgrade_problem({**targeted, "target_tier": "not-made-yet"}) is None


@pytest.mark.parametrize(
    ("change", "fragment"),
    [
        ({"category": "snacks"}, "category"),
        ({"required_stage": 0}, "required_stage"),
        ({"required_stage": 6}, "required_stage"),
        ({"cost_loc": 0}, "cost_loc"),
        ({"effect": "remote_add", "value": 0.9}, "remote_add"),
        ({"target_tier": "intern"}, "target_tier"),
        ({"effect": "tier_mult", "value": 2, "target_tier": "Bad Id"}, "target_tier"),
        ({"description": "x" * 301}, "description"),
    ],
)
def test_invalid_upgrade(change, fragment):
    assert fragment in upgrade_problem({**UPGRADE, **change})


def test_transient_db_errors():
    assert all(is_transient_db_error(n) for n in (40613, 20002, 20003, 20047, 1205))
    # Real bugs (INT overflow, truncated string) and unknown errors are not "waking up".
    assert not any(is_transient_db_error(n) for n in (8115, 2628, 2627, None))


def test_transient_db_errors_found_in_the_message():
    # A failed commit only has the number in its text.
    assert is_transient_db_error(None, "Cannot commit transaction: (40613, b'paused')")
    assert not is_transient_db_error(None, "Cannot commit transaction: (8115, b'overflow')")
    # Connection-level failures carry the DB-Lib number inside the message.
    text = "DB-Lib error message 20009, severity 9: Unable to connect"
    assert is_transient_db_error(20009, text)
    assert is_transient_db_error(None, text)
    assert not is_transient_db_error(None, "Arithmetic overflow error")


def test_nvarchar_length_counts_utf16_units():
    assert nvarchar_length("Mike") == 4
    assert nvarchar_length("café") == 4
    assert nvarchar_length("🦆") == 2


def test_name_length_matches_the_nvarchar_column():
    assert tier_problem({**TIER, "name": "é" * 80}) is None
    assert "name" in tier_problem({**TIER, "name": "🦆" * 41})
    assert "description" in upgrade_problem({**UPGRADE, "description": "🦆" * 151})
    assert upgrade_problem({**UPGRADE, "description": "🦆" * 150}) is None


@pytest.mark.parametrize("order", [INT_MAX + 1, -INT_MAX - 2, 3_000_000_000])
def test_display_order_must_fit_an_int_column(order):
    assert "display_order" in tier_problem({**TIER, "display_order": order})
    assert "display_order" in upgrade_problem({**UPGRADE, "display_order": order})


def test_display_order_edges_are_fine():
    assert tier_problem({**TIER, "display_order": INT_MAX}) is None
    assert upgrade_problem({**UPGRADE, "display_order": -INT_MAX - 1}) is None


def test_max_quantity_must_fit_an_int_column():
    assert tier_problem({**TIER, "max_quantity": INT_MAX}) is None
    assert "max_quantity" in tier_problem({**TIER, "max_quantity": INT_MAX + 1})
