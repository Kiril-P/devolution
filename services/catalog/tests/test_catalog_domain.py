import copy
import json

import pytest

from app.domain.catalog import (
    ENGINE_IDS,
    INT_MAX,
    KINDS,
    LIST_KINDS,
    MAX_DATA_LENGTH,
    RESERVED_IDS,
    admin_key_ok,
    assemble_content,
    definition_problem,
    display_order,
    is_engine_id,
    is_kind,
    is_transient_db_error,
    is_valid_id,
    next_display_order,
    nvarchar_length,
    office_numbers_problem,
    own_order,
    sort_rows,
    to_json,
)
from tests.fakes import fixture_rows, load_fixture

CONTENT = load_fixture()


def first(kind: str) -> dict:
    """A deep copy of the fixture's first item of `kind` (balance: the balance object)."""
    data = CONTENT["balance"] if kind == "balance" else CONTENT[LIST_KINDS[kind]][0]
    return copy.deepcopy(data)


def find(kind: str, item_id: str) -> dict:
    return copy.deepcopy(next(i for i in CONTENT[LIST_KINDS[kind]] if i["id"] == item_id))


def changed(kind: str, fields: dict) -> dict:
    return {**first(kind), **fields}


# ---------------------------------------------------------------- helpers kept from v2


@pytest.mark.parametrize("value", ["ab", "junior-dev", "a" * 40, "x1-2"])
def test_valid_ids(value):
    assert is_valid_id(value)


@pytest.mark.parametrize(
    "value",
    ["a", "a" * 41, "Junior", "jr_dev", "jr dev", "", "jr/dev", 7, "ab\n", "\nab", None],
)
def test_invalid_ids(value):
    assert not is_valid_id(value)


@pytest.mark.parametrize("value", sorted(RESERVED_IDS))
def test_object_prototype_names_are_not_ids(value):
    # The browser reads ids from plain JS objects, where these are inherited functions.
    assert not is_valid_id(value)


def test_reserved_ids_are_refused_with_a_reason():
    for value in ("constructor", "prototype"):
        problem = definition_problem("role", changed("role", {"id": value}))
        assert problem == f"id can't be '{value}': every JavaScript object already has it."
    synergy = changed("genre", {"synergy": {"constructor": 1.1}})
    assert "synergy key 'constructor' can't be" in definition_problem("genre", synergy)
    staff = changed("upgrade", {"effect": "role_mult", "target": "constructor"})
    assert definition_problem("upgrade", staff).startswith("target can't be 'constructor'")


def test_kinds():
    assert is_kind("balance") and is_kind("achievement")
    assert not is_kind("tiers") and not is_kind("roles")
    assert len(KINDS) == 13


def test_admin_key():
    assert admin_key_ok("secret", "secret")
    assert not admin_key_ok("wrong", "secret")
    assert not admin_key_ok(None, "secret")
    assert not admin_key_ok("", "secret")
    # No key configured: every write is refused, even an empty header.
    assert not admin_key_ok("", "")
    assert not admin_key_ok("anything", "")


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


# ---------------------------------------------------------------- the fixture is valid


def test_fixture_balance_is_valid():
    assert definition_problem("balance", CONTENT["balance"]) is None


@pytest.mark.parametrize(("kind", "key"), LIST_KINDS.items())
def test_every_fixture_item_is_valid(kind, key):
    assert CONTENT[key], f"the fixture has no {key}"
    for item in CONTENT[key]:
        assert definition_problem(kind, item) is None, item["id"]
        assert definition_problem(kind, item, url_id=item["id"]) is None


def test_fixture_ids_are_unique_per_kind():
    for key in LIST_KINDS.values():
        ids = [item["id"] for item in CONTENT[key]]
        assert len(ids) == len(set(ids)), key


# ---------------------------------------------------------------- shapes


def test_unknown_kind():
    assert "kind must be one of" in definition_problem("stage", {})


@pytest.mark.parametrize("kind", KINDS)
def test_body_must_be_an_object(kind):
    assert definition_problem(kind, [1, 2]) == "body must be an object."


@pytest.mark.parametrize("kind", KINDS)
def test_every_key_is_required(kind):
    item = first(kind)
    for key in item:
        missing = {k: v for k, v in item.items() if k != key}
        assert definition_problem(kind, missing) == f"{key} is required.", key


@pytest.mark.parametrize("kind", KINDS)
def test_unknown_keys_are_rejected(kind):
    assert definition_problem(kind, {**first(kind), "colour": "red"}) == (
        "colour is not a known field."
    )


def test_id_must_match_the_url():
    assert "must match the id in the URL (other)" in definition_problem(
        "role", first("role"), url_id="other"
    )
    # Balance has no id field; its row is always `default`.
    assert definition_problem("balance", first("balance"), url_id="default") is None


@pytest.mark.parametrize(
    ("kind", "fields", "message"),
    [
        ("role", {"id": "Big_Boss"}, "id must match ^[a-z0-9-]{2,40}$."),
        ("role", {"name": ""}, "name must be a string of 1-80 characters."),
        ("role", {"name": "🦆" * 41}, "name must be a string of 1-80 characters."),
        ("role", {"description": 5}, "description must be a string of 0-300 characters."),
        ("role", {"hire": -1}, "hire must be a number >= 0."),
        ("role", {"hire": "400"}, "hire must be a number >= 0."),
        ("role", {"hire": True}, "hire must be a number >= 0."),
        ("role", {"hire": float("nan")}, "hire must be a number >= 0."),
        ("role", {"lps": float("inf")}, "lps must be a number >= 0."),
        ("role", {"fix_seconds": 0}, "fix_seconds must be a number > 0 or null."),
        ("role", {"level": 1.5}, "level must be a whole number between 1 and 2147483647."),
        ("role", {"order": INT_MAX + 1}, "order must be a whole number between"),
        ("role", {"max": 0}, "max must be a whole number between 1 and 2147483647 or null."),
        ("role", {"extra_slot": 1}, "extra_slot must be true or false."),
        ("role", {"year": 1800}, "year must be a number between 1900 and 2200."),
        ("office", {"desks": -1}, "desks must be a whole number"),
        ("office", {"cost": -5}, "cost must be a number >= 0."),
        ("upgrade", {"category": "hardware"}, "category must be one of: rnd, training"),
        ("upgrade", {"effect": "tier_mult"}, "effect must be one of: click_add"),
        ("upgrade", {"value": 0}, "value must be a number > 0 and <= 100."),
        ("upgrade", {"target": "Intern"}, "target must match ^[a-z0-9-]{2,40}$ or null."),
        ("upgrade", {"target": "intern"}, "target is only allowed with effect role_mult."),
        ("genre", {"popularity": [1, 1, 1]}, "popularity must be a list of 6 numbers"),
        ("genre", {"popularity": [1, 1, 1, 1, 1, -1]}, "popularity[5] must be a number >= 0."),
        ("genre", {"models": {"paid": 1, "ads": 1}}, "models.subscription is required."),
        ("genre", {"models": {"paid": 0, "subscription": 1, "ads": 1}}, "models.paid must be"),
        ("genre", {"synergy": {"Finance": 1}}, "synergy key 'Finance' must match"),
        ("genre", {"synergy": {"finance": 0}}, "synergy.finance must be a number > 0."),
        ("genre", {"synergy": []}, "synergy must be an object."),
        ("genre", {"seasonal": {"13": 0.2}}, "seasonal key '13' must be a month, 1-12."),
        ("genre", {"seasonal": {"03": 0.2}}, "seasonal key '03' must be a month, 1-12."),
        ("topic", {"ads_penalty": None}, "ads_penalty must be true or false."),
        ("platform", {"reach": []}, "reach must be a non-empty list of [year, reach] points."),
        ("platform", {"reach": [[2000, 1, 2]]}, "reach[0] must be [year, reach]."),
        ("platform", {"reach": [[2000, -1]]}, "reach[0][1] must be a number >= 0."),
        ("platform", {"reach": [[2010, 1], [2000, 1]]}, "reach years must increase."),
        ("platform", {"genres": ["a", 1]}, "genres[0] must match"),
        ("platform", {"genres": ["web-app", "web-app"]}, "genres must not list an id twice."),
        ("platform", {"until": 1999}, "until must be >= year."),
        ("feature", {"good": "most"}, 'good must be a list of ids or "all".'),
        ("feature", {"trend": [2027, 2023]}, "trend must have low <= high."),
        ("feature", {"trend": [2023]}, "trend must be a list of 2: [low, high] or null."),
        (
            "feature",
            {"expected_from": None, "expected_genres": ["video-game"]},
            "expected_genres needs expected_from.",
        ),
        ("contract", {"tier": "huge"}, "tier must be one of: small, medium, large."),
        ("contract", {"scripted": "yes"}, "scripted must be true or false."),
        ("contract", {"until": 1999}, "until must be >= year."),
        ("rival", {"quality": 11}, "quality must be a number between 0 and 10."),
        ("event", {"end": 1999}, "end must be >= start."),
        ("event", {"revenue": 0}, "revenue must be a number > 0."),
        ("event", {"topics": {"music": -1}}, "topics.music must be a number > 0."),
        ("challenge", {"answer": 3}, "answer must be a whole number between 0 and 2."),
        ("challenge", {"answer": 0.5}, "answer must be a whole number between 0 and 2."),
        ("challenge", {"options": ["a", "b"]}, "options must be a list of exactly 3 strings."),
        ("challenge", {"options": ["a", "b", ""]}, "options[2] must be a string of 1-300"),
        ("challenge", {"kind": "quiz"}, "kind must be one of: fix, safe, output."),
        ("challenge", {"until": 2000}, "until must be >= year."),
        ("achievement", {"order": "10"}, "order must be a whole number"),
    ],
)
def test_bad_items_say_what_is_wrong(kind, fields, message):
    if kind == "challenge" and "until" in fields:
        item = {**first("challenge"), "year": 2010, **fields}
    else:
        item = changed(kind, fields)
    problem = definition_problem(kind, item)
    assert problem is not None and problem.startswith(message), problem


@pytest.mark.parametrize(
    ("kind", "fields", "message"),
    [
        # Whole-number floats: Python would store 2.0, and progression slices with `slots`.
        ("role", {"level": 2.0}, "level must be a whole number"),
        ("role", {"max": 3.0}, "max must be a whole number"),
        ("office", {"number": 1.0}, "number must be a whole number"),
        ("office", {"slots": 2.0}, "slots must be a whole number"),
        ("achievement", {"order": 10.0}, "order must be a whole number"),
        ("challenge", {"answer": 1.0}, "answer must be a whole number"),
        # Ints too big for a float: math.isfinite() raised OverflowError (a 500).
        ("role", {"hire": 10**400}, "hire must be a number >= 0."),
        ("role", {"level": 10**400}, "level must be a whole number"),
        ("role", {"hire": -(10**400)}, "hire must be a number >= 0."),
        # "²".isdigit() is True, but int("²") raised ValueError (a 500).
        ("genre", {"seasonal": {"²": 0.2}}, "seasonal key '²' must be a month, 1-12."),
        ("genre", {"seasonal": {"١": 0.2}}, "seasonal key '١' must be a month, 1-12."),
        ("genre", {"seasonal": {"12 ": 0.2}}, "seasonal key '12 ' must be a month, 1-12."),
        # Unpaired surrogates raised UnicodeEncodeError (a 500).
        ("role", {"name": "Intern \ud800"}, "name has an unpaired UTF-16 surrogate"),
        ("role", {"art": "\udfff"}, "art has an unpaired UTF-16 surrogate"),
        ("challenge", {"options": ["a", "b", "\ud83d"]}, "options[2] has an unpaired"),
        ("role", {"\ud800": 1}, "\\ud800 is not a known field."),
        # Unhashable ids must not reach the reserved-name lookup.
        ("role", {"id": []}, "id must match"),
        ("role", {"id": {"a": 1}}, "id must match"),
        ("platform", {"genres": [["web-app"]]}, "genres[0] must match"),
        # Loop-driving and divisor values the browser has to be able to run.
        ("role", {"bug_rate": 11}, "bug_rate must be a number between 0 and 10."),
        ("feature", {"bugs": 21}, "bugs must be a number between 0 and 20."),
        ("upgrade", {"value": 101}, "value must be a number > 0 and <= 100."),
    ],
)
def test_bad_input_is_a_problem_not_an_exception(kind, fields, message):
    problem = definition_problem(kind, changed(kind, fields))
    assert problem is not None and problem.startswith(message), problem


def test_month_keys_one_to_twelve_are_fine():
    months = {str(m): 0.1 for m in range(1, 13)}
    assert definition_problem("genre", changed("genre", {"seasonal": months})) is None


def test_bug_mult_only_reduces_bugs():
    devops = next(u for u in CONTENT["upgrades"] if u["effect"] == "bug_mult")
    assert definition_problem("upgrade", {**devops, "value": 1}) is None
    assert definition_problem("upgrade", {**devops, "value": 1.5}) == (
        "value must be <= 1 for effect bug_mult (it only reduces bugs)."
    )
    # Other effects can go above 1.
    clicks = next(u for u in CONTENT["upgrades"] if u["effect"] == "click_mult")
    assert definition_problem("upgrade", {**clicks, "value": 50}) is None


def test_nvarchar_length_counts_an_unpaired_surrogate_without_raising():
    assert nvarchar_length("a\ud800") == 2


def test_upgrade_cross_field_rules():
    training = find("upgrade", "train-intern-10")
    assert "target (a role id) is required" in definition_problem(
        "upgrade", {**training, "target": None}
    )
    assert "role_count is required" in definition_problem(
        "upgrade", {**training, "role_count": None}
    )


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        (["strike_factor"], 1.5, "strike_factor must be a number between 0 and 1."),
        (["board_size"], 0, "board_size must be a whole number between 1 and 50."),
        (["contracts", "small", "bugs"], [3, 1], "contracts.small.bugs must have low <= high."),
        (["contracts", "small", "bugs"], [1.5, 2], "contracts.small.bugs[0] must be a whole"),
        (["apps", "large", "lifespan_months"], [0, 6], "apps.large.lifespan_months[0] must be"),
        (["apps", "medium", "slots"], 0, "apps.medium.slots must be a whole number"),
        (["xp_power"], 0, "xp_power must be a number > 0."),
        (["apps", "small", "slots"], 2.0, "apps.small.slots must be a whole number"),
        (["days_per_month"], 30.0, "days_per_month must be a whole number"),
        (["start_year"], 10**400, "start_year must be a whole number"),
        (["start_cash"], 10**400, "start_cash must be a number >= 0."),
        # seconds_per_day divides every tick: 1e-320 froze the browser.
        (["seconds_per_day"], 1e-320, "seconds_per_day must be a number between 0.1 and 60."),
        (["seconds_per_day"], 0.05, "seconds_per_day must be a number between 0.1 and 60."),
        (["seconds_per_day"], 61, "seconds_per_day must be a number between 0.1 and 60."),
        (["autofix_floor"], 0, "autofix_floor must be a number between 0.1 and 3600."),
        (["contracts", "large", "bugs"], [8, 201], "contracts.large.bugs[1] must be a whole"),
        (["apps", "large", "bugs"], [12, 10**6], "apps.large.bugs[1] must be a whole"),
        (["apps", "small", "platform_bugs"], 21, "apps.small.platform_bugs must be a number"),
        (["apps", "small", "slots"], 51, "apps.small.slots must be a whole number"),
        (["apps", "small", "lifespan_months"], [1e-320, 6], "apps.small.lifespan_months[0]"),
    ],
)
def test_bad_balance(path, value, message):
    balance = first("balance")
    target = balance
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    assert definition_problem("balance", balance).startswith(message)


def test_balance_bounds_allow_their_limits():
    balance = first("balance")
    balance.update(seconds_per_day=0.1, autofix_floor=0.1)
    balance["contracts"]["large"]["bugs"] = [200, 200]
    balance["apps"]["large"]["bugs"] = [0, 200]
    assert definition_problem("balance", balance) is None
    balance["seconds_per_day"] = 60
    assert definition_problem("balance", balance) is None


def test_engine_ids():
    for kind, ids in ENGINE_IDS.items():
        # Every id the game code names is in the default content.
        assert ids <= {i["id"] for i in CONTENT[LIST_KINDS[kind]]}, kind
    assert is_engine_id("achievement", "hello-world")
    assert is_engine_id("role", "singularity")
    assert not is_engine_id("role", "intern")
    assert not is_engine_id("upgrade", "hello-world")


def test_office_numbers_must_run_from_one():
    assert office_numbers_problem([1]) is None
    assert office_numbers_problem([3, 1, 2]) is None
    assert office_numbers_problem([o["number"] for o in CONTENT["offices"]]) is None
    assert "at least one office" in office_numbers_problem([])
    assert "no gaps or repeats (would be 2, 3)" in office_numbers_problem([2, 3])
    assert "(would be 1, 3)" in office_numbers_problem([1, 3])
    assert "(would be 1, 2, 2)" in office_numbers_problem([1, 2, 2])


def test_balance_tiers_and_board_sizes():
    balance = first("balance")
    del balance["apps"]["medium"]
    assert definition_problem("balance", balance) == "apps.medium is required."
    balance = first("balance")
    balance["board_size_big"] = balance["board_size"] - 1
    assert definition_problem("balance", balance) == "board_size_big must be >= board_size."


def test_good_all_and_nullable_fields_are_valid():
    assert definition_problem("feature", changed("feature", {"good": "all"})) is None
    assert definition_problem("feature", changed("feature", {"trend": None})) is None
    assert (
        definition_problem("role", changed("role", {"requires": "achievement:x", "max": 1})) is None
    )


def test_huge_items_are_rejected():
    huge = changed("genre", {"synergy": {f"t{i:05d}": 1 for i in range(2000)}})
    assert "too big" in definition_problem("genre", huge)
    assert nvarchar_length(to_json(huge)) > MAX_DATA_LENGTH


# ---------------------------------------------------------------- rows and Content


def test_display_order():
    assert display_order({"order": 30}, 99) == 30
    assert display_order({}, 99) == 99
    assert display_order({"order": True}, 99) == 99
    assert own_order({"order": 30}) == 30
    assert own_order({"number": 3}) is None
    assert next_display_order([]) == 0
    assert next_display_order([{"display_order": 10}, {"display_order": 40}]) == 50


def test_to_json_is_compact_and_keeps_unicode():
    assert to_json({"name": "Café 🦆", "n": [1, 2]}) == '{"name":"Café 🦆","n":[1,2]}'
    with pytest.raises(ValueError):
        to_json({"n": float("nan")})


def test_sort_rows_by_display_order_then_id():
    rows = [
        {"id": "b", "display_order": 10},
        {"id": "a", "display_order": 10},
        {"id": "c", "display_order": 0},
    ]
    assert [r["id"] for r in sort_rows(rows)] == ["c", "a", "b"]


def expected_order(kind: str) -> list[dict]:
    """The fixture list sorted the way the catalog serves it."""
    items = list(enumerate(CONTENT[LIST_KINDS[kind]]))
    items.sort(key=lambda pair: (display_order(pair[1], pair[0] * 10), pair[1]["id"]))
    return [item for _, item in items]


def test_assemble_content_round_trips_the_fixture():
    content = assemble_content(reversed(fixture_rows()))
    assert list(content) == list(CONTENT)  # same keys, same order as model.ts
    assert content["balance"] == CONTENT["balance"]
    for kind, key in LIST_KINDS.items():
        assert content[key] == expected_order(kind), key
        # Same items either way; only `upgrades` is not already sorted by `order`.
        assert sorted(content[key], key=json.dumps) == sorted(CONTENT[key], key=json.dumps)
    # Lists without an `order` field keep the fixture order (index × 10).
    assert content["contracts"] == CONTENT["contracts"]
    assert content["challenges"] == CONTENT["challenges"]


def test_assemble_content_needs_a_balance_row():
    rows = [r for r in fixture_rows() if r["kind"] != "balance"]
    with pytest.raises(ValueError, match="no balance"):
        assemble_content(rows)


def test_assemble_content_ignores_unknown_kinds_and_allows_empty_lists():
    rows = [r for r in fixture_rows() if r["kind"] == "balance"]
    rows.append({"kind": "stage", "id": "x", "data": {}, "display_order": 0})
    content = assemble_content(rows)
    assert content["roles"] == [] and "stage" not in content
