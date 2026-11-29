"""Pure rules for the v3 game definitions (docs/game-design-v3.md).

Every definition is stored as one JSON object per (kind, id) row. The shapes mirror
frontend/src/game/model.ts exactly, so the browser can use the JSON as it is:
`definition_problem` returns None for a valid item, or one human sentence saying what is
wrong (the API turns it into `422 validation_error`). `assemble_content` builds the whole
`Content` object the game loads from `GET /content`.
"""

import hmac
import json
import math
import re
from collections.abc import Callable, Iterable
from typing import Any

ID_PATTERN = re.compile(r"[a-z0-9-]{2,40}")  # always with fullmatch: "$" would allow "ab\n"
# The browser looks ids up in plain JS objects (`save.staff[id]`, `synergy[id]`), where
# these names are inherited functions, not data. Only `constructor` and `prototype` fit
# the pattern today; the rest are listed so a looser pattern can't let them in.
RESERVED_IDS = frozenset({
    "constructor", "prototype", "__proto__", "__defineGetter__", "__defineSetter__",
    "__lookupGetter__", "__lookupSetter__", "hasOwnProperty", "isPrototypeOf",
    "propertyIsEnumerable", "toLocaleString", "toString", "valueOf",
})  # fmt: skip
INT_MAX = 2_147_483_647  # SQL Server INT
BALANCE_ID = "default"
# Item JSON is NVARCHAR(MAX), but nothing legitimate comes near this.
MAX_DATA_LENGTH = 16_000

# URL kind -> list key in Content. `balance` is the one object that is not a list.
LIST_KINDS = {
    "role": "roles",
    "office": "offices",
    "upgrade": "upgrades",
    "genre": "genres",
    "topic": "topics",
    "platform": "platforms",
    "feature": "features",
    "contract": "contracts",
    "rival": "rivals",
    "event": "events",
    "challenge": "challenges",
    "achievement": "achievements",
}
KINDS = ("balance", *LIST_KINDS)

TIERS = ("small", "medium", "large")
MODELS = ("paid", "subscription", "ads")
CATEGORIES = ("rnd", "training", "devops", "office")
SYSTEMS = ("rnd", "market", "devops", "training", "sequels")  # model.ts GameSystem
EFFECTS = (
    "click_add", "click_mult", "click_team", "role_mult", "team_mult", "bug_mult",
    "revenue_mult", "lifespan_mult", "autofix_unlock", "autofix_mult", "slot_add", "platform_loc",
)  # fmt: skip
CHALLENGE_KINDS = ("fix", "safe", "output")
MONTH_KEYS = frozenset(str(month) for month in range(1, 13))

# Ids the game code uses by name, so deleting them breaks every game: tycoon.ts
# `checkAchievements` and progression's saves.py `ACHIEVEMENT_GATES` award these
# achievements, rules.ts/apps.ts read `zero-bugs` and `killer-app`, and
# `the-last-commit` needs a `singularity`.
ENGINE_IDS = {
    "achievement": frozenset({
        "hello-world", "shipped-it", "killer-app", "recurring-revenue", "ad-empire",
        "zero-bugs", "bug-hunter", "giant-slayer", "survived-crash", "the-last-commit",
    }),
    "role": frozenset({"singularity"}),
}  # fmt: skip

# The engine loops once per bug (tycoon.ts `spawnedBugs`, and the autofix loop calls it
# for every fix), so bug counts need a ceiling the browser can still run.
MAX_BUGS = 200

# Errors that mean "the database can't be reached right now", worth retrying. The same
# list as progression's repo/games.py: DB-Lib connection errors (20002 connection failed,
# 20003 timed out, 20004 read failed, 20006 write failed, 20009 server unavailable,
# 20017 unexpected EOF, 20047 dead connection), Azure SQL resuming or throttling
# (40613, 40197, 40501, 49918-49920, 10928, 10929), and deadlock / lock timeout
# (1205, 1222). Anything else is a real bug and should be a 500, not "waking up".
TRANSIENT_DB_ERRORS = frozenset({
    1205, 1222, 10928, 10929, 20002, 20003, 20004, 20006, 20009, 20017, 20047,
    40197, 40501, 40613, 49918, 49919, 49920,
})  # fmt: skip
# pymssql's commit() flattens the server error into one string, e.g.
# "Cannot commit transaction: (40613, b'...')", so the number is only in the text.
COMMIT_FAILED = re.compile(r"Cannot commit transaction: \(?(\d+)")


def is_valid_id(value: object) -> bool:
    return (
        isinstance(value, str) and bool(ID_PATTERN.fullmatch(value)) and value not in RESERVED_IDS
    )


def is_engine_id(kind: str, item_id: str) -> bool:
    """True for a definition the game code refers to by id (it can't be deleted)."""
    return item_id in ENGINE_IDS.get(kind, ())


def office_numbers_problem(numbers: Iterable[int]) -> str | None:
    """Offices must be numbered 1..n, each once: a save starts in office 1 and moves to
    `office + 1` (rules.ts `officeOf`, `nextOffice`)."""
    numbers = sorted(numbers)
    if not numbers:
        return "There must be at least one office: every game starts in office 1."
    if numbers != list(range(1, len(numbers) + 1)):
        listed = ", ".join(str(n) for n in numbers)
        return f"Office numbers must run 1, 2, 3, ... with no gaps or repeats (would be {listed})."
    return None


def is_kind(kind: str) -> bool:
    return kind in KINDS


def is_transient_db_error(number: int | None, text: str = "") -> bool:
    """True for the errors that mean "try again in a minute", not "this request is wrong".

    `number` is the error number pymssql gives first; `text` is its message, where
    connection-level and commit failures carry the real number.
    """
    if number in TRANSIENT_DB_ERRORS:
        return True
    failed_commit = COMMIT_FAILED.search(text)
    if failed_commit and int(failed_commit.group(1)) in TRANSIENT_DB_ERRORS:
        return True
    return any(f"DB-Lib error message {n}" in text for n in TRANSIENT_DB_ERRORS)


def nvarchar_length(text: str) -> int:
    """Length as NVARCHAR counts it: UTF-16 code units, so one emoji counts as 2."""
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def is_encodable(text: str) -> bool:
    """False for a string with an unpaired surrogate ("\\ud800" in JSON): valid JSON,
    but not text that SQL Server, or a UTF-8 response, can hold."""
    try:
        text.encode("utf-16-le")
    except UnicodeEncodeError:
        return False
    return True


def _printable(text: str) -> str:
    """`text` for an error message, with unpaired surrogates escaped."""
    return text.encode("utf-8", "backslashreplace").decode("utf-8")


def admin_key_ok(provided: str | None, expected: str) -> bool:
    """True only when a key is configured and the header matches it (constant time)."""
    if not expected or not provided:
        return False
    return hmac.compare_digest(provided.encode(), expected.encode())


# ---------------------------------------------------------------- checks
#
# A check takes (value, path) and returns None or a full sentence such as
# "contracts.small.bugs must be [low, high] with 0 <= low <= high.". They compose:
# `nullable(num(0))`, `obj({...})`, `num_map(num(0, open_lo=True))`.

Check = Callable[[Any, str], str | None]


def _is_number(value: object) -> bool:
    # bool is an int in Python, but `true` is not a number in JSON.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:  # an int too big for a float: the browser would read Infinity
        return False


def _fmt(value: float) -> str:
    return str(int(value)) if float(value).is_integer() else str(value)


def _range_text(lo: float | None, hi: float | None, open_lo: bool) -> str:
    low = f"{'>' if open_lo else '>='} {_fmt(lo)}" if lo is not None else ""
    if lo is not None and hi is not None:
        return f"{low} and <= {_fmt(hi)}" if open_lo else f"between {_fmt(lo)} and {_fmt(hi)}"
    if hi is not None:
        return f"<= {_fmt(hi)}"
    return low


def num(lo: float | None = None, hi: float | None = None, open_lo: bool = False) -> Check:
    """A finite JSON number in [lo, hi] (or (lo, hi] with open_lo)."""
    rule = _range_text(lo, hi, open_lo)
    what = f"a number {rule}".strip()

    def check(value: Any, path: str) -> str | None:
        ok = _is_number(value)
        if ok and lo is not None:
            ok = value > lo if open_lo else value >= lo
        if ok and hi is not None:
            ok = value <= hi
        return None if ok else f"{path} must be {what}."

    return check


def integer(lo: int | None = None, hi: int | None = INT_MAX) -> Check:
    rule = _range_text(lo, hi, False)
    what = f"a whole number {rule}".strip()

    def check(value: Any, path: str) -> str | None:
        # A JSON integer only: 2.0 would be stored as 2.0 and break code that uses the
        # value as an index or a count (progression slices with `slots`).
        ok = isinstance(value, int) and not isinstance(value, bool)
        ok = ok and (lo is None or value >= lo) and (hi is None or value <= hi)
        return None if ok else f"{path} must be {what}."

    return check


def positive() -> Check:
    return num(0, open_lo=True)


def share() -> Check:
    return num(0, 1)


def year() -> Check:
    return num(1900, 2200)


def boolean(value: Any, path: str) -> str | None:
    return None if isinstance(value, bool) else f"{path} must be true or false."


def text(lo: int = 0, hi: int = 300) -> Check:
    def check(value: Any, path: str) -> str | None:
        if isinstance(value, str) and not is_encodable(value):
            return f"{path} has an unpaired UTF-16 surrogate, which is not valid text."
        if not isinstance(value, str) or not lo <= nvarchar_length(value) <= hi:
            return f"{path} must be a string of {lo}-{hi} characters."
        return None

    return check


def ident(value: Any, path: str) -> str | None:
    if is_valid_id(value):
        return None
    if isinstance(value, str) and value in RESERVED_IDS:
        return f"{path} can't be {value!r}: every JavaScript object already has it."
    return f"{path} must match ^[a-z0-9-]{{2,40}}$."


def one_of(*options: str) -> Check:
    def check(value: Any, path: str) -> str | None:
        return None if value in options else f"{path} must be one of: {', '.join(options)}."

    return check


def nullable(inner: Check) -> Check:
    def check(value: Any, path: str) -> str | None:
        if value is None:
            return None
        problem = inner(value, path)
        # "x must be a number > 0." -> "... or null."; "x must have low <= high." stays.
        if problem and problem.startswith(f"{path} must ") and " must have " not in problem:
            return problem[:-1] + " or null."
        return problem

    return check


def id_list(value: Any, path: str) -> str | None:
    if not isinstance(value, list):
        return f"{path} must be a list of ids."
    for i, item in enumerate(value):
        if problem := ident(item, f"{path}[{i}]"):
            return problem
    if len(set(value)) != len(value):
        return f"{path} must not list an id twice."
    return None


def num_map(value_check: Check, key_check: Check = ident) -> Check:
    """A JSON object whose keys pass `key_check` and values pass `value_check`."""

    def check(value: Any, path: str) -> str | None:
        if not isinstance(value, dict):
            return f"{path} must be an object."
        for key, item in value.items():
            if problem := key_check(key, f"{path} key {key!r}"):
                return problem
            if problem := value_check(item, f"{path}.{key}"):
                return problem
        return None

    return check


def month_key(value: Any, path: str) -> str | None:
    # A plain set lookup: str.isdigit() is true for "²", which int() then can't read.
    return None if value in MONTH_KEYS else f"{path} must be a month, 1-12."


def pair(inner: Check) -> Check:
    """[low, high] with both passing `inner` and low <= high."""

    def check(value: Any, path: str) -> str | None:
        if not isinstance(value, list) or len(value) != 2:
            return f"{path} must be a list of 2: [low, high]."
        for i, item in enumerate(value):
            if problem := inner(item, f"{path}[{i}]"):
                return problem
        return None if value[0] <= value[1] else f"{path} must have low <= high."

    return check


def curve(value: Any, path: str) -> str | None:
    """Popularity at 2000, 2005, ..., 2025: exactly 6 numbers >= 0."""
    if not isinstance(value, list) or len(value) != 6:
        return f"{path} must be a list of 6 numbers (2000, 2005, ... 2025)."
    for i, item in enumerate(value):
        if problem := num(0)(item, f"{path}[{i}]"):
            return problem
    return None


def reach_points(value: Any, path: str) -> str | None:
    """[[year, reach], ...] with at least one point and years in increasing order."""
    if not isinstance(value, list) or not value:
        return f"{path} must be a non-empty list of [year, reach] points."
    last = None
    for i, point in enumerate(value):
        where = f"{path}[{i}]"
        if not isinstance(point, list) or len(point) != 2:
            return f"{where} must be [year, reach]."
        if problem := year()(point[0], f"{where}[0]") or num(0)(point[1], f"{where}[1]"):
            return problem
        if last is not None and point[0] <= last:
            return f"{path} years must increase."
        last = point[0]
    return None


def good_list(value: Any, path: str) -> str | None:
    if value == "all":
        return None
    problem = id_list(value, path)
    return problem and problem.replace("a list of ids.", 'a list of ids or "all".')


def string_list(count: int, hi: int) -> Check:
    def check(value: Any, path: str) -> str | None:
        if not isinstance(value, list) or len(value) != count:
            return f"{path} must be a list of exactly {count} strings."
        for i, item in enumerate(value):
            if problem := text(1, hi)(item, f"{path}[{i}]"):
                return problem
        return None

    return check


def name_list(value: Any, path: str) -> str | None:
    """One to 1000 short names (the studio level titles)."""
    if not isinstance(value, list) or not 1 <= len(value) <= 1000:
        return f"{path} must be a list of 1 to 1000 names."
    for i, item in enumerate(value):
        if problem := text(1, 80)(item, f"{path}[{i}]"):
            return problem
    return None


def obj(spec: dict[str, Check]) -> Check:
    """An object with exactly the keys in `spec` (no missing, no extra), each checked."""

    def check(value: Any, path: str) -> str | None:
        prefix = f"{path}." if path else ""
        if not isinstance(value, dict):
            return f"{path or 'body'} must be an object."
        for key, key_check in spec.items():
            if key not in value:
                return f"{prefix}{key} is required."
            if problem := key_check(value[key], f"{prefix}{key}"):
                return problem
        extra = sorted(set(value) - set(spec))
        if extra:
            return f"{prefix}{_printable(extra[0])} is not a known field."
        return None

    return check


def per_tier(spec: dict[str, Check]) -> Check:
    return obj({tier: obj(spec) for tier in TIERS})


# ---------------------------------------------------------------- shapes (model.ts)

NAME, DESCRIPTION = text(1, 80), text(0, 300)
ORDER = integer(-INT_MAX - 1)
REQUIRES = nullable(text(1, 80))  # an upgrade id, or e.g. "achievement:the-last-commit"
SEASONAL = num_map(num(-1, 10, open_lo=True), month_key)

BALANCE = obj({
    "start_cash": num(0),
    "start_year": integer(1900, 2200),
    "seconds_per_day": num(0.1, 60),  # advance() steps 0.5 game days at a time
    "days_per_month": integer(1, 365),
    "click_loc": positive(),
    "assumed_clicks": positive(),
    "rate": positive(),
    "rate_growth": positive(),
    "hire_growth": positive(),
    "strike_factor": share(),
    "board_size": integer(1, 50),
    "board_size_big": integer(1, 50),
    "offer_every_days": positive(),
    "offer_life_days": positive(),
    "late_pay": share(),
    "bug_pay_penalty": share(),
    "bug_pay_floor": share(),
    "bug_sales": share(),
    "bug_sales_floor": share(),
    "bug_review": num(0),
    "bug_lifespan": share(),
    "quiz_seconds": positive(),
    "quiz_lock_seconds": num(0),
    "autofix_floor": num(0.1, 3600),  # seconds per automatic fix: caps that loop
    "remote_output": share(),  # output of someone working from home (no desk)
    "devops_bug_floor": share(),
    "app_loc_growth": positive(),
    "paid_launch_share": share(),
    "paid_lifetime": share(),  # a paid app's lifetime revenue against another model's
    "noise": share(),
    "trend_bonus": positive(),
    "trend_both_bonus": positive(),
    "saturated": share(),
    "saturation_launches": integer(1),
    "missing_expected": share(),
    "mobile_penalty": share(),
    "mobile_from": year(),
    "sequel_bonus": positive(),
    "sequel_rush_penalty": share(),
    "sequel_rush_months": num(0),
    "sequel_start_users": share(),
    "research_cost": num(0),
    "xp_base": positive(),
    "xp_power": positive(),
    "max_level": integer(1, 1000),
    "rnd_discount_per_level": share(),
    "system_levels": obj({s: integer(1) for s in SYSTEMS}),
    "level_titles": name_list,
    "contracts": per_tier({
        "target_seconds": positive(),
        "floor_loc": num(0),
        "premium": positive(),
        "bugs": pair(integer(0, MAX_BUGS)),
        "xp": num(0),
        "level": integer(1),
    }),
    "apps": per_tier({
        "loc": positive(),
        "slots": integer(1, 50),
        "bugs": pair(integer(0, MAX_BUGS)),
        "platform_bugs": num(0, 20),
        "lifespan_months": pair(num(0.1, 1200)),
        "roi": positive(),
        "level": integer(1),
        "xp": num(0),
        # Seconds of the studio's output an app's base takes at least (0: a fixed size).
        "target_seconds": num(0, 3600),
    }),
})  # fmt: skip

ROLE = obj(
    {
        "id": ident,
        "name": NAME,
        "description": DESCRIPTION,
        "order": ORDER,
        "hire": num(0),
        "salary": num(0),
        "lps": num(0),
        "bug_rate": num(0, 10),
        "fix_seconds": nullable(positive()),
        "year": year(),
        "level": integer(1),
        "requires": REQUIRES,
        "max": nullable(integer(1)),
        "extra_slot": boolean,
        "art": nullable(text(1, 80)),
    }
)

OFFICE = obj(
    {
        "id": ident,
        "number": integer(1),
        "name": NAME,
        "description": DESCRIPTION,
        "cost": num(0),
        "year": year(),
        "level": integer(1),
        "desks": integer(0),
        "remote": integer(0),
        "slots": integer(1),
    }
)

UPGRADE = obj(
    {
        "id": ident,
        "name": NAME,
        "description": DESCRIPTION,
        "category": one_of(*CATEGORIES),
        "order": ORDER,
        "cost": num(0),
        "year": year(),
        "level": integer(1),
        "requires": REQUIRES,
        "role_count": nullable(integer(1)),
        "effect": one_of(*EFFECTS),
        "target": nullable(ident),
        "value": num(0, 100, open_lo=True),
        "prop": nullable(text(1, 80)),
    }
)

UNLOCKABLE = {
    "id": ident,
    "name": NAME,
    "description": DESCRIPTION,
    "order": ORDER,
    "start": boolean,
    "cost": num(0),
    "year": year(),
    "level": integer(1),
}

GENRE = obj(
    {
        **UNLOCKABLE,
        "popularity": curve,
        "models": obj({m: positive() for m in MODELS}),
        "synergy": num_map(positive()),
        "mobile": boolean,
        "seasonal": SEASONAL,
    }
)

TOPIC = obj({**UNLOCKABLE, "popularity": curve, "ads_penalty": boolean, "seasonal": SEASONAL})

PLATFORM = obj(
    {
        **UNLOCKABLE,
        "until": nullable(year()),
        "loc": num(0),
        "reach": reach_points,
        "genres": id_list,
        "boost": num_map(positive()),
        "mobile": boolean,
    }
)

FEATURE = obj(
    {
        **UNLOCKABLE,
        "loc": num(0),
        "bugs": num(0, 20),
        "great": id_list,
        "good": good_list,
        "bad": id_list,
        "great_topics": id_list,
        "expected_from": nullable(year()),
        "expected_genres": id_list,
        "trend": nullable(pair(year())),
    }
)

CONTRACT = obj(
    {
        "id": ident,
        "tier": one_of(*TIERS),
        "title": text(1, 200),
        "client": text(1, 80),
        "year": year(),
        "until": nullable(year()),
        "scripted": boolean,
    }
)

RIVAL = obj(
    {
        "id": ident,
        "name": NAME,
        "parody": text(0, 80),
        "date": year(),
        "genre": ident,
        "topic": ident,
        "quality": num(0, 10),
    }
)

EVENT = obj(
    {
        "id": ident,
        "name": NAME,
        "text": text(1, 300),
        "start": year(),
        "end": year(),
        "contracts": positive(),
        "revenue": positive(),
        "genres": num_map(positive()),
        "topics": num_map(positive()),
    }
)

CHALLENGE = obj(
    {
        "id": ident,
        "kind": one_of(*CHALLENGE_KINDS),
        "year": year(),
        "until": nullable(year()),
        "language": text(1, 40),
        "prompt": text(1, 300),
        "code": text(0, 2000),
        "options": string_list(3, 300),
        "answer": integer(0, 2),
        "explain": text(1, 500),
    }
)

ACHIEVEMENT = obj({"id": ident, "name": NAME, "description": DESCRIPTION, "order": ORDER})

SHAPES: dict[str, Check] = {
    "balance": BALANCE,
    "role": ROLE,
    "office": OFFICE,
    "upgrade": UPGRADE,
    "genre": GENRE,
    "topic": TOPIC,
    "platform": PLATFORM,
    "feature": FEATURE,
    "contract": CONTRACT,
    "rival": RIVAL,
    "event": EVENT,
    "challenge": CHALLENGE,
    "achievement": ACHIEVEMENT,
}


def _rule_problem(kind: str, d: dict[str, Any]) -> str | None:
    """Rules across fields, checked once the shape is right."""
    if kind == "balance" and d["board_size_big"] < d["board_size"]:
        return "board_size_big must be >= board_size."
    if kind == "upgrade":
        if d["effect"] == "role_mult" and d["target"] is None:
            return "target (a role id) is required for effect role_mult."
        if d["effect"] != "role_mult" and d["target"] is not None:
            return "target is only allowed with effect role_mult."
        if d["category"] == "training" and d["role_count"] is None:
            return "role_count is required for category training."
        # Bug multipliers stack, so one above 1 per upgrade grows bug counts without end.
        if d["effect"] == "bug_mult" and d["value"] > 1:
            return "value must be <= 1 for effect bug_mult (it only reduces bugs)."
    if kind in ("platform", "contract", "challenge") and d["until"] is not None:
        if d["until"] < d["year"]:
            return "until must be >= year."
    if kind == "event" and d["end"] < d["start"]:
        return "end must be >= start."
    if kind == "feature" and d["expected_genres"] and d["expected_from"] is None:
        return "expected_genres needs expected_from."
    return None


def definition_problem(kind: str, item: Any, url_id: str | None = None) -> str | None:
    """None when `item` is a valid definition of `kind`, else what is wrong.

    `url_id` is the id from the URL on PUT: the body's id must match it. Balance has no
    `id` field; its one row is always `default`.
    """
    if kind not in SHAPES:
        return f"kind must be one of: {', '.join(KINDS)}."
    if problem := SHAPES[kind](item, ""):
        return problem
    if url_id is not None and kind != "balance" and item["id"] != url_id:
        return f"id in the body ({item['id']}) must match the id in the URL ({url_id})."
    if problem := _rule_problem(kind, item):
        return problem
    if nvarchar_length(to_json(item)) > MAX_DATA_LENGTH:
        return f"The definition is too big (over {MAX_DATA_LENGTH} characters of JSON)."
    return None


def own_order(item: dict[str, Any]) -> int | None:
    """The item's own `order`, or None for kinds without one."""
    order = item.get("order")
    return order if isinstance(order, int) and not isinstance(order, bool) else None


def display_order(item: dict[str, Any], fallback: int) -> int:
    """The item's own `order` when it has one, else `fallback` (e.g. its index × 10)."""
    order = own_order(item)
    return fallback if order is None else order


def to_json(item: Any) -> str:
    """How an item is stored: compact, key order kept, non-ASCII kept as is."""
    return json.dumps(item, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def sort_rows(rows: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(rows, key=lambda r: (r["display_order"], r["id"]))


def assemble_content(rows: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Build the full `Content` object from rows of {kind, id, data, display_order}.

    Lists are sorted by display_order, then id. Raises ValueError when there is no
    balance row (the seed migration always adds one, and it can't be deleted).
    """
    by_kind: dict[str, list[dict[str, Any]]] = {kind: [] for kind in KINDS}
    for row in rows:
        if row["kind"] in by_kind:
            by_kind[row["kind"]].append(row)
    if not by_kind["balance"]:
        raise ValueError("The catalog has no balance row.")
    content: dict[str, Any] = {"balance": by_kind["balance"][0]["data"]}
    for kind, key in LIST_KINDS.items():
        content[key] = [row["data"] for row in sort_rows(by_kind[kind])]
    return content


def next_display_order(rows: Iterable[dict[str, Any]]) -> int:
    """Where a new item without its own `order` goes: after everything else."""
    return max((r["display_order"] for r in rows), default=-10) + 10
