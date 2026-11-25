"""Pure validation rules for catalog definitions (spec §4.6, §5).

Each `*_problem` function returns None when the definition is valid, or a human sentence
saying what is wrong. The API turns a sentence into `422 validation_error`. The same
ranges are also CHECK constraints in the migrations, so the DB is the last line of defence.
"""

import hmac
import re
from typing import Any

ID_PATTERN = re.compile(r"^[a-z0-9-]{2,40}$")
FIRST_STAGE, LAST_STAGE = 1, 5
CATEGORIES = ("hardware", "management", "tech")
INT_MAX = 2_147_483_647  # SQL Server INT
# Azure SQL resuming (40613) and DB-Lib "unexpected EOF" / "connection timed out" (spec §3).
TRANSIENT_DB_ERRORS = frozenset({40613, 20002, 20003})
EFFECTS = ("click_add", "click_mult", "tier_mult", "billing_mult", "wage_mult", "remote_add")


def is_valid_id(value: str) -> bool:
    return bool(ID_PATTERN.match(value))


def is_stage_number(number: int) -> bool:
    return FIRST_STAGE <= number <= LAST_STAGE


def is_transient_db_error(number: int | None) -> bool:
    """True for the errors that mean "try again in a minute", not "this request is wrong"."""
    return number in TRANSIENT_DB_ERRORS


def nvarchar_length(text: str) -> int:
    """Length as NVARCHAR counts it: UTF-16 code units, so one emoji counts as 2."""
    return len(text.encode("utf-16-le")) // 2


def admin_key_ok(provided: str | None, expected: str) -> bool:
    """True only when a key is configured and the header matches it (constant time)."""
    if not expected or not provided:
        return False
    return hmac.compare_digest(provided.encode(), expected.encode())


def _text_problem(d: dict[str, Any]) -> str | None:
    if not 1 <= nvarchar_length(d["name"]) <= 80:
        return "name must be 1-80 characters."
    if nvarchar_length(d["description"]) > 300:
        return "description must be at most 300 characters."
    if "display_order" in d and not -INT_MAX - 1 <= d["display_order"] <= INT_MAX:
        return f"display_order must be between {-INT_MAX - 1} and {INT_MAX}."
    return None


def stage_problem(number: int, d: dict[str, Any]) -> str | None:
    if problem := _text_problem(d):
        return problem
    if d["cost"] < 0:
        return "cost must be 0 or more."
    if number == FIRST_STAGE and d["cost"] != 0:
        return "Stage 1 is where every game starts, so its cost must be 0."
    return None


def tier_problem(d: dict[str, Any]) -> str | None:
    if problem := _text_problem(d):
        return problem
    if not FIRST_STAGE <= d["unlock_stage"] <= d["home_stage"] <= LAST_STAGE:
        return "Stages must satisfy 1 <= unlock_stage <= home_stage <= 5."
    if d["base_cost"] <= 0:
        return "base_cost must be more than 0."
    if not 1.0 <= d["cost_growth"] <= 3.0:
        return "cost_growth must be between 1.0 and 3.0."
    if d["lps"] < 0:
        return "lps must be 0 or more."
    if d["wage"] < 0:
        return "wage must be 0 or more."
    if d["global_mult"] < 1.0:
        return "global_mult must be 1.0 or more."
    if d["max_quantity"] is not None and not 1 <= d["max_quantity"] <= INT_MAX:
        return f"max_quantity must be null or between 1 and {INT_MAX}."
    return None


def effect_value_problem(effect: str, value: float) -> str | None:
    """The value range for each effect, from the spec §4.6 table."""
    if effect == "click_add":
        ok, rule = value > 0, "more than 0"
    elif effect in ("click_mult", "tier_mult", "billing_mult"):
        ok, rule = value >= 1, "at least 1"
    elif effect == "wage_mult":
        ok, rule = 0.1 <= value <= 1, "between 0.1 and 1"
    elif effect == "remote_add":
        ok, rule = 0 <= value <= 0.5, "between 0 and 0.5"
    else:
        return f"effect must be one of: {', '.join(EFFECTS)}."
    return None if ok else f"value for {effect} must be {rule}."


def upgrade_problem(d: dict[str, Any]) -> str | None:
    if problem := _text_problem(d):
        return problem
    if d["category"] not in CATEGORIES:
        return f"category must be one of: {', '.join(CATEGORIES)}."
    if not is_stage_number(d["required_stage"]):
        return "required_stage must be between 1 and 5."
    if d["cost_loc"] <= 0:
        return "cost_loc must be more than 0."
    if problem := effect_value_problem(d["effect"], d["value"]):
        return problem
    target = d["target_tier"]
    if target is not None:
        # Not checked against `tiers`, by design: definitions can be created in any order.
        if d["effect"] != "tier_mult":
            return "target_tier is only allowed with effect tier_mult."
        if not is_valid_id(target):
            return "target_tier must match ^[a-z0-9-]{2,40}$."
    return None
