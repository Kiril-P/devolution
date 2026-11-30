"""Saves of the v3 studio tycoon (docs/game-design-v3.md, decision "option A").

The browser runs the whole simulation (frontend/src/game/tycoon.ts) and sends progression
its save from time to time. These pure functions decide whether a save could have come
from the previous one by playing by the rules for `elapsed` real seconds. They never
replay the simulation: every check is an upper bound with some slack, so a save the
browser's engine really produced is always accepted, and cash, LOC, XP and purchases
can't be conjured.

`c` is always the game's content (the definitions catalog serves, the same JSON as
frontend/src/game/model.ts `Content`); a save is the JSON of `Save`.
"""

import math
from dataclasses import dataclass, field

VERSION = 3
# A human can't click faster than this (the browser counts clicks, so they can be faked).
CLICKS_PER_SECOND = 30
# In-game days may run at most this much faster than real time, plus DAY_SLACK days.
DAY_PACE = 1.25
DAY_SLACK = 2
# Seconds the browser may have played that the server's clock doesn't see (latency).
CLOCK_SLACK_SECONDS = 5
# Clicks need an open tab, and an open tab moves the calendar unless the game is paused.
# So click time is capped at the in-game time that passed plus this much paused clicking.
PAUSED_CLICK_SECONDS = 600
# Float slack: an absolute amount plus a relative one.
ABS = 1.0
REL = 1e-6
# Offer payouts are rounded and multiplied in a different order: allow 1%.
PAYOUT_SLACK = 1.01

UNLOCK_LISTS = {
    "genre": "genres",
    "topic": "topics",
    "platform": "platforms",
    "feature": "features",
}
MODELS = ("paid", "subscription", "ads")
TIERS = ("small", "medium", "large")
WELCOME = "1 January 2000. One desk, one computer, $2,000. Take a contract to get going."
STATS_KEYS = (
    "clicks",
    "loc_written",
    "earned",
    "contracts_done",
    "apps_shipped",
    "bugs_by_hand",
    "bugs_auto",
    "clean_ships",
    "subscription_earned",
    "ads_earned",
    "best_review",
    "rivals_beaten",
    "quiz_streak",
)


def new_save(save_id: str, seed: int, c: dict) -> dict:
    """A fresh game: the same JSON as `newGame()` in tycoon.ts."""
    return {
        "version": VERSION,
        "id": save_id,
        "seed": seed & 0xFFFFFFFF,
        "day": 0,
        "paused": False,
        "cash": c["balance"]["start_cash"],
        "bank": 0,
        "xp": 0,
        "office": 1,
        "staff": {},
        "upgrades": [],
        "unlocked": [],
        "researched": [],
        "known_pairs": [],
        "offers": [],
        "next_offer_day": 0,
        "projects": [],
        "focus": None,
        "apps": [],
        "achievements": [],
        "paid_month": 0,
        "strike": False,
        "bug_duty": 0,
        "autofix": 0,
        "serial": 1,
        "tutorial_offered": False,
        "announced": [],
        "news": [{"day": 0, "tone": "info", "text": WELCOME}],
        "stats": dict.fromkeys(STATS_KEYS, 0),
    }


# ---------------------------------------------------------------- formulas (rules.ts)


def js_round(x: float) -> int:
    """JavaScript's Math.round (halves go up), not Python's round (halves go to even)."""
    return math.floor(x + 0.5)


def days_per_year(c: dict) -> float:
    return c["balance"]["days_per_month"] * 12


def year_at(c: dict, day: float) -> float:
    return c["balance"]["start_year"] + day / days_per_year(c)


def rate_at(c: dict, day: float) -> float:
    """$ per line of code on this day."""
    b = c["balance"]
    return b["rate"] * b["rate_growth"] ** (year_at(c, day) - b["start_year"])


def hire_price(c: dict, role: dict, owned: int) -> int:
    return js_round(role["hire"] * c["balance"]["hire_growth"] ** owned)


def xp_for(c: dict, level: int) -> int:
    b = c["balance"]
    return js_round(b["xp_base"] * max(0, level - 1) ** b["xp_power"])


def level_of(c: dict, xp: float) -> int:
    level = 1
    while level < c["balance"]["max_level"] and xp >= xp_for(c, level + 1):
        level += 1
    return level


# The part of the game each upgrade category belongs to (rules.ts CATEGORY_SYSTEM).
CATEGORY_SYSTEM = {"rnd": "rnd", "training": "training", "devops": "devops", "office": None}


def system_level(c: dict, system: str | None) -> int:
    """The studio level a part of the game opens at (rules.ts `systemLevel`). Content from
    before levels gated it has no `system_levels`: open from level 1."""
    if system is None:
        return 1
    return c["balance"].get("system_levels", {}).get(system, 1)


def rnd_price(c: dict, cost: float, level: int) -> int:
    discount = min(0.5, max(0, level - 7) * c["balance"]["rnd_discount_per_level"])
    return js_round(cost * (1 - discount))


@dataclass
class Effects:
    click_add: float = 0
    click_mult: float = 1
    # Seconds of the team's LOC/s each click also writes (rules.ts `clickTeam`).
    click_team: float = 0
    team_mult: float = 1
    revenue_mult: float = 1
    lifespan_mult: float = 1
    role_mult: dict = field(default_factory=dict)
    # The most LOC a platform after the first adds to an app (a share of its base LOC).
    platform_loc: float = math.inf


def effects(c: dict, upgrades: list[str], only_helping: frozenset = frozenset()) -> Effects:
    """The upgrade effects that change output, income or app size (rules.ts `effects`).
    Upgrades in `only_helping` (bought at some point between two saves) count only where
    they raise output or income, so the result is the best any moment in between had."""
    e = Effects()
    defs = {u["id"]: u for u in c["upgrades"]}
    for uid in upgrades:
        u = defs.get(uid)
        if u is None:
            continue
        kind, value = u["effect"], u["value"]
        if uid in only_helping and kind != "platform_loc":
            value = max(0, value) if kind in ("click_add", "click_team") else max(1, value)
        if kind == "click_add":
            e.click_add += value
        elif kind == "click_mult":
            e.click_mult *= value
        elif kind == "click_team":
            e.click_team += value
        elif kind == "team_mult":
            e.team_mult *= value
        elif kind == "revenue_mult":
            e.revenue_mult *= value
        elif kind == "lifespan_mult":
            e.lifespan_mult *= value
        elif kind == "role_mult" and u["target"]:
            e.role_mult[u["target"]] = e.role_mult.get(u["target"], 1) * value
        elif kind == "platform_loc":
            e.platform_loc = min(e.platform_loc, value)
    return e


def loc_per_click(c: dict, e: Effects, team_lps: float = 0.0) -> float:
    """rules.ts `locPerClick`: the base click plus `click_team` seconds of `team_lps`."""
    return (c["balance"]["click_loc"] + e.click_add) * e.click_mult + e.click_team * team_lps


def team_lps_upper(
    c: dict, staff_a: dict, staff_b: dict, e: Effects, desks: float = math.inf
) -> float:
    """LOC/s of the bigger of two teams, without a strike, with `desks` people in the
    office and the rest working from home (rules.ts `teamLps`, `deskSplit`). The best
    coders get the desks, which is also the most any split of them could write."""

    def per_person(r: dict) -> float:
        return r["lps"] * e.role_mult.get(r["id"], 1) * e.team_mult

    ranked = sorted(c["roles"], key=lambda r: (-per_person(r), r["order"]))
    remote = c["balance"]["remote_output"]
    total, free = 0.0, desks
    for r in ranked:
        n = max(staff_a.get(r["id"], 0), staff_b.get(r["id"], 0))
        at_desk = min(n, free)
        free -= at_desk
        total += (at_desk + (n - at_desk) * remote) * per_person(r)
    return total


def office_of(c: dict, number: int) -> dict | None:
    return next((o for o in c["offices"] if o["number"] == number), None)


def office_cap(office: dict) -> int:
    """Everyone an office holds: people at desks plus people working from home."""
    return office["desks"] + office["remote"]


def month_index(c: dict, day: float) -> int:
    return math.floor(day / c["balance"]["days_per_month"])


def base_loc(c: dict, size: str, day: float) -> float:
    years = year_at(c, day) - c["balance"]["start_year"]
    return c["balance"]["apps"][size]["loc"] * c["balance"]["app_loc_growth"] ** years


def _find(items: list, item_id: str) -> dict | None:
    return next((x for x in items if x["id"] == item_id), None)


def app_loc(
    c: dict, spec: dict, day: float, platform_cap: float = math.inf, base: float | None = None
) -> int:
    """An app's total LOC (apps.ts `appLoc`): its base (`base`, or the fixed size for the
    year), plus every platform but the priciest (each at most `platform_cap`), plus every
    feature."""
    extras = []
    for pid in spec["platforms"]:
        p = _find(c["platforms"], pid)
        extras.append(min(platform_cap, p["loc"] if p else 0.35))
    platforms = sum(extras) - max(extras) if len(extras) > 1 else 0.0
    if base is None:
        base = base_loc(c, spec["size"], day)
    return js_round(base * (1 + platforms + feature_loc(c, spec)))


# What a line of feature code earns against a line of the base app (apps.ts `FEATURE_PAYBACK`).
FEATURE_PAYBACK = 1.25


def feature_loc(c: dict, spec: dict) -> float:
    """The features' code as a share of the base app (apps.ts `featureLoc`)."""
    total = 0.0
    for fid in spec["features"]:
        f = _find(c["features"], fid)
        total += f["loc"] if f else 0
    return total


def code_value(c: dict, spec: dict) -> float:
    """Lifetime multiplier from the features' code (apps.ts `codeValue`): a Bad-fit
    feature's code earns nothing."""
    total = 0.0
    for fid in spec["features"]:
        f = _find(c["features"], fid)
        if f and feature_fit(c, fid, spec["genre"], spec["topic"]) != FIT["bad"]:
            total += FEATURE_PAYBACK * f["loc"]
    return 1 + total


# ---------------------------------------------------------------- market (market.ts, apps.ts)

CURVE_YEARS = (2000, 2005, 2010, 2015, 2020, 2025)


def curve_at(curve: list[float], year: float) -> float:
    if year <= CURVE_YEARS[0]:
        return curve[0]
    for i in range(1, len(CURVE_YEARS)):
        if year <= CURVE_YEARS[i]:
            t = (year - CURVE_YEARS[i - 1]) / (CURVE_YEARS[i] - CURVE_YEARS[i - 1])
            return curve[i - 1] + (curve[i] - curve[i - 1]) * t
    return curve[-1]


def points_at(points: list, year: float) -> float:
    if not points or year < points[0][0]:
        return 0
    for (y0, v0), (y1, v1) in zip(points, points[1:], strict=False):
        if year <= y1:
            return v0 + (v1 - v0) * (year - y0) / (y1 - y0)
    return points[-1][1]


def platform_reach(c: dict, pid: str, year: float, genre: str) -> float:
    """Mirrors market.ts: before its release year a platform reaches what it does at release."""
    p = next((x for x in c["platforms"] if x["id"] == pid), None)
    if p is None or (p["until"] is not None and year >= p["until"]):
        return 0
    at = max(year, p["year"], p["reach"][0][0] if p["reach"] else year)
    return points_at(p["reach"], at) * p["boost"].get(genre, 1)


def active_events(c: dict, year: float) -> list[dict]:
    return [e for e in c["events"] if e["start"] <= year < e["end"]]


def demand_at(c: dict, year: float, genre: str, topic: str) -> float:
    d = 1.0
    for e in active_events(c, year):
        d *= e["genres"].get(genre, 1) * e["topics"].get(topic, 1)
    return d


def contracts_mult_upper(c: dict, y0: float, y1: float) -> float:
    """The most any events active between two years can raise contract payouts."""
    m = 1.0
    for e in c["events"]:
        if e["start"] <= y1 and e["end"] > y0:
            m *= max(1, e["contracts"])
    return m


# Appeal a feature adds, by fit (apps.ts `FIT`).
FIT = {"great": 0.12, "good": 0.06, "neutral": 0.0, "bad": -0.08}


def feature_fit(c: dict, fid: str, genre: str, topic: str) -> float:
    """One feature's appeal for this genre and topic (apps.ts `featureFit`)."""
    f = _find(c["features"], fid)
    if f is None:
        return 0
    if genre in f["great"] or topic in f["great_topics"]:
        return FIT["great"]
    if genre in f["bad"]:
        return FIT["bad"]
    if f["good"] == "all" or genre in f["good"]:
        return FIT["good"]
    return FIT["neutral"]


def model_fit(c: dict, spec: dict, year: float) -> float:
    """How well the business model suits the genre and the era (apps.ts `modelFit`)."""
    g = _find(c["genres"], spec["genre"])
    t = _find(c["topics"], spec["topic"])
    f = g["models"].get(spec["model"], 1) if g else 1
    if spec["model"] == "subscription":
        f *= 0.75 if year < 2008 else 1.1 if year >= 2012 else 1
    if spec["model"] == "ads":
        f *= (0.65 if t and t["ads_penalty"] else 1) * (0.85 if year < 2004 else 1)
    return f


def trend_upper(c: dict, spec: dict, year: float) -> float:
    """The best trend factor (market.ts `trendFactor`): which genres and topics trend
    depends on the seed, so take the bigger bonus; saturation (< 1) is left out."""
    b = c["balance"]
    f = max(1, b["trend_bonus"], b["trend_both_bonus"]) * max(1, b["saturated"])
    for fid in spec["features"]:
        feature = _find(c["features"], fid)
        trend = feature["trend"] if feature else None
        if trend and trend[0] <= year < trend[1]:
            f *= 1.1
    return f


def appeal_upper(c: dict, spec: dict, day: float, killer_app: bool, open_bugs: float = 0) -> float:
    """The best appeal this spec can have on this day with `open_bugs` bugs left (apps.ts
    `quote`): synergy, features, model, popularity and bugs exactly; trends at their best;
    every other factor at max(1, its value)."""
    b = c["balance"]
    year = year_at(c, day)
    g = _find(c["genres"], spec["genre"])
    t = _find(c["topics"], spec["topic"])
    synergy = g["synergy"].get(spec["topic"], 1) if g else 1
    features = 1 + sum(feature_fit(c, f, spec["genre"], spec["topic"]) for f in spec["features"])
    popularity = (
        (curve_at(g["popularity"], year) if g else 1)
        * (curve_at(t["popularity"], year) if t else 1)
        * demand_at(c, year, spec["genre"], spec["topic"])
    )
    bugs = max(b["bug_sales_floor"], b["bug_sales"] ** open_bugs)
    mobile = max(1, b["mobile_penalty"])
    expectable = sum(1 for f in c["features"] if f["expected_from"] is not None)
    expected = max(1, b["missing_expected"]) ** expectable
    sequel = 1
    if spec["sequel_of"]:
        sequel = max(1, b["sequel_bonus"]) * max(1, b["sequel_rush_penalty"])
    studio = 1.05 if killer_app else 1
    return (
        synergy
        * features
        * model_fit(c, spec, year)
        * popularity
        * trend_upper(c, spec, year)
        * bugs
        * mobile
        * expected
        * sequel
        * studio
    )


def review_of(c: dict, appeal: float, open_bugs: float) -> float:
    """An app's review out of 10 (apps.ts `reviewOf`)."""
    r = 5 + 2.5 * math.log2(max(1e-6, appeal)) - c["balance"]["bug_review"] * open_bugs
    return js_round(min(10, max(1, r)) * 10) / 10


def lifetime_upper(
    c: dict,
    spec: dict,
    day: float,
    e: Effects,
    killer_app: bool,
    open_bugs: float = 0,
    base: float | None = None,
) -> float:
    """The most lifetime revenue an app of this spec published on this day can have, on its
    base size `base` (or the fixed size for the year, for apps from before base_loc)."""
    year = year_at(c, day)
    reach = sum(platform_reach(c, p, year, spec["genre"]) for p in spec["platforms"])
    roi = c["balance"]["apps"][spec["size"]]["roi"]
    appeal = appeal_upper(c, spec, day, killer_app, open_bugs)
    return (
        (base_loc(c, spec["size"], day) if base is None else base)
        * code_value(c, spec)
        * rate_at(c, day)
        * roi
        * appeal
        * reach
        * model_lifetime(c, spec["model"])
        * e.revenue_mult
    )


def model_lifetime(c: dict, model: str) -> float:
    """Lifetime revenue of this model against the same app sold another way (apps.ts
    `modelLifetime`). Content from before catalog migration 0011 has no paid_lifetime: 1."""
    return c["balance"].get("paid_lifetime", 1) if model == "paid" else 1


PAID_TAU = 0.07


def curve_share(model: str, u: float, start: float = 0.3) -> float:
    """Share of the after-launch revenue earned by lifespan fraction u (apps.ts)."""
    if u <= 0:
        return 0
    if u >= 1:
        return 1
    if model == "paid":
        return (1 - math.exp(-u / PAID_TAU)) / (1 - math.exp(-1 / PAID_TAU))
    area = 0.125 * (1 + start) + 0.6
    if u <= 0.25:
        a = start * u + (1 - start) * u * u / 0.5
    elif u <= 0.7:
        a = 0.125 * (1 + start) + (u - 0.25)
    else:
        a = 0.125 * (1 + start) + 0.45 + (u - 0.7) - (u - 0.7) ** 2 / 0.6
    return a / area


def earned_upper(c: dict, app: dict, day: float) -> float:
    """The most this app can have earned by this day: the launch lump plus its revenue
    curve so far, with seasons and noise at their best, every rival met so far beaten
    (×1.3, or ×1.15 in another topic) and every event of its life at its best."""
    b = c["balance"]
    spec = app["spec"]
    lump = app["lifetime"] * b["paid_launch_share"] if spec["model"] == "paid" else 0
    start = b["sequel_start_users"] if spec["sequel_of"] else 0.3
    u = (day - app["launch_day"]) / app["lifespan_days"]
    share = curve_share(spec["model"], u, start)
    g = _find(c["genres"], spec["genre"]) or {"seasonal": {}}
    t = _find(c["topics"], spec["topic"]) or {"seasonal": {}}
    swing = 1 + max([0, *g["seasonal"].values()]) + max([0, *t["seasonal"].values()]) + b["noise"]
    launch_year, year = year_at(c, app["launch_day"]), year_at(c, day)
    rivals = 1.0
    for r in c["rivals"]:
        if r["genre"] == spec["genre"] and r["date"] <= year and abs(r["date"] - launch_year) <= 1:
            rivals *= 1.3 if r["topic"] == spec["topic"] else 1.15
    revenue = math.prod(
        max(1, e["revenue"]) for e in c["events"] if e["start"] <= year and e["end"] > launch_year
    )
    return (lump + (app["lifetime"] - lump) * share) * swing * rivals * revenue


# ---------------------------------------------------------------- shape

NUM, INT, STR, BOOL, OPT_STR, STRS, LIST, OBJ = (
    "a number",
    "a whole number",
    "a string",
    "true or false",
    "a string or null",
    "a list of strings",
    "a list",
    "an object",
)


def _is(value, kind: str) -> bool:
    if kind == NUM:
        return (
            isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)
        )
    if kind == INT:
        return isinstance(value, int) and not isinstance(value, bool)
    if kind == STR:
        return isinstance(value, str)
    if kind == BOOL:
        return isinstance(value, bool)
    if kind == OPT_STR:
        return value is None or isinstance(value, str)
    if kind == STRS:
        return isinstance(value, list) and all(isinstance(v, str) for v in value)
    if kind == LIST:
        return isinstance(value, list)
    return isinstance(value, dict)


SAVE_FIELDS = {
    "version": INT,
    "id": STR,
    "seed": INT,
    "day": NUM,
    "paused": BOOL,
    "cash": NUM,
    "bank": NUM,
    "xp": NUM,
    "office": INT,
    "staff": OBJ,
    "upgrades": STRS,
    "unlocked": STRS,
    "researched": STRS,
    "known_pairs": STRS,
    "offers": LIST,
    "next_offer_day": NUM,
    "projects": LIST,
    "focus": OPT_STR,
    "apps": LIST,
    "achievements": STRS,
    "paid_month": INT,
    "strike": BOOL,
    "autofix": NUM,
    "serial": INT,
    "tutorial_offered": BOOL,
    "announced": STRS,
    "news": LIST,
    "stats": OBJ,
}
OFFER_FIELDS = {
    "id": STR,
    "template": STR,
    "tier": STR,
    "title": STR,
    "client": STR,
    "loc": NUM,
    "bugs": NUM,
    "payout": NUM,
    "offered_day": NUM,
    "expires_day": NUM,
    "deadline_days": NUM,
}
PROJECT_FIELDS = {
    "id": STR,
    "kind": STR,
    "name": STR,
    "loc": NUM,
    "done": NUM,
    "bugs": NUM,
    "fixed": NUM,
    "start_day": NUM,
    "locked_until": NUM,
}
SPEC_FIELDS = {
    "size": STR,
    "genre": STR,
    "topic": STR,
    "platforms": STRS,
    "features": STRS,
    "model": STR,
    "sequel_of": OPT_STR,
}
APP_FIELDS = {
    "id": STR,
    "name": STR,
    "spec": OBJ,
    "launch_day": NUM,
    "lifespan_days": NUM,
    "lifetime": NUM,
    "appeal": NUM,
    "review": NUM,
    "open_bugs": NUM,
    "earned": NUM,
    "rate": NUM,
    "breakdown": OBJ,
    "rivals_seen": STRS,
}


def _field_problems(obj, fields: dict, where: str) -> list[str]:
    if not isinstance(obj, dict):
        return [f"{where} must be an object"]
    return [
        f"{where}.{key} must be {kind}"
        for key, kind in fields.items()
        if key not in obj or not _is(obj[key], kind)
    ]


def _spec_shape(spec, where: str) -> list[str]:
    problems = _field_problems(spec, SPEC_FIELDS, where)
    if not problems:
        if spec["size"] not in TIERS:
            problems.append(f"{where}.size must be one of {', '.join(TIERS)}")
        if spec["model"] not in MODELS:
            problems.append(f"{where}.model must be one of {', '.join(MODELS)}")
    return problems


def _offer_shape(offer, where: str) -> list[str]:
    problems = _field_problems(offer, OFFER_FIELDS, where)
    if not problems and offer["tier"] not in TIERS:
        problems.append(f"{where}.tier must be one of {', '.join(TIERS)}")
    return problems


def _project_shape(p, where: str) -> list[str]:
    problems = _field_problems(p, PROJECT_FIELDS, where)
    if problems:
        return problems
    # Optional so saves from before apps grew with the studio still pass (apps.ts appBase).
    if "base_loc" in p and (not _is(p["base_loc"], NUM) or p["base_loc"] <= 0):
        problems.append(f"{where}.base_loc must be a number > 0")
    # Optional so saves from before the priority slider still pass (tycoon.ts PRIORITIES).
    if "priority" in p and (not _is(p["priority"], INT) or not 0 <= p["priority"] <= MAX_PRIORITY):
        problems.append(f"{where}.priority must be a whole number from 0 to {MAX_PRIORITY}")
    if p["kind"] == "contract":
        contract = p.get("contract")
        problems += _field_problems(
            contract, {"offer": OBJ, "deadline_day": NUM}, f"{where}.contract"
        )
        if not problems:
            problems += _offer_shape(contract["offer"], f"{where}.contract.offer")
    elif p["kind"] == "app":
        problems += _spec_shape(p.get("app"), f"{where}.app")
    else:
        problems.append(f"{where}.kind must be contract or app")
    return problems


def _unique_ids(items: list, where: str) -> list[str]:
    ids = [i["id"] for i in items]
    return [f"{where} has the id {i} twice" for i in sorted(set(ids)) if ids.count(i) > 1]


def shape_problems(save) -> list[str]:
    """Everything the other checks rely on: required keys with the right JSON types and
    finite numbers. The checks after this one may assume a well-formed save."""
    problems = _field_problems(save, SAVE_FIELDS, "save")
    if problems:
        return problems
    if save["version"] != VERSION:
        problems.append(f"save.version must be {VERSION}")
    problems += _field_problems(save["stats"], dict.fromkeys(STATS_KEYS, NUM), "save.stats")
    for role, n in save["staff"].items():
        if not _is(n, INT) or not 0 <= n <= MAX_STAFF:
            problems.append(f"save.staff.{role} must be a whole number from 0 to {MAX_STAFF}")
    if _is(save["office"], INT) and not 1 <= save["office"] <= MAX_OFFICE:
        problems.append(f"save.office must be from 1 to {MAX_OFFICE}")
    for i, offer in enumerate(save["offers"]):
        problems += _offer_shape(offer, f"save.offers[{i}]")
    for i, p in enumerate(save["projects"]):
        problems += _project_shape(p, f"save.projects[{i}]")
    for i, app in enumerate(save["apps"]):
        where = f"save.apps[{i}]"
        app_problems = _field_problems(app, APP_FIELDS, where)
        problems += app_problems or _spec_shape(app["spec"], f"{where}.spec")
        if "base_loc" in app and (not _is(app["base_loc"], NUM) or app["base_loc"] <= 0):
            problems.append(f"{where}.base_loc must be a number > 0")
    if problems:
        return problems
    for key in ("offers", "projects", "apps"):
        problems += _unique_ids(save[key], f"save.{key}")
    for key in ("day", "xp", "serial"):
        if save[key] < 0:
            problems.append(f"save.{key} must be >= 0")
    # Optional so saves from before bug duty still pass (rules.ts BUG_DUTY_LEVELS).
    duty = save.get("bug_duty", 0)
    if not _is(duty, NUM) or duty not in BUG_DUTY_LEVELS:
        problems.append("save.bug_duty must be one of 0, 0.25, 0.5, 0.75, 1")
    # The engine's float sums leave the bank a hair below zero now and then.
    if save["bank"] < -ABS:
        problems.append("save.bank must be >= 0")
    return problems


# ---------------------------------------------------------------- one transition

# The tutorial contract of a new game (tycoon.ts `makeOffer(..., tutorial = true)`).
TUTORIAL_LOC = 200
# Far beyond any real game, low enough that prices (1.12^n) and loops stay cheap.
MAX_STAFF = 100_000
MAX_OFFICE = 1_000
# Project priority levels: 0 Pause, 1 Low, 2 Normal, 3 High.
MAX_PRIORITY = 3
# Bug duty: the share of the team that fixes bugs instead of coding (rules.ts BUG_DUTY_LEVELS).
# What duty fixes needs no time bound here: bug_fixes_upper counts the bugs the projects carry.
BUG_DUTY_LEVELS = (0, 0.25, 0.5, 0.75, 1)


def _serial(item_id: str, letter: str) -> int | None:
    if not item_id.startswith(letter) or not item_id[1:].isdigit():
        return None
    return int(item_id[1:])


def _by_id(items: list) -> dict:
    return {i["id"]: i for i in items}


def _slack(*amounts: float) -> float:
    return ABS + REL * max([1.0, *(abs(a) for a in amounts)])


class Transition:
    """A stored save (`prev`), the save the browser sent (`next`), the real seconds
    between them and the content, plus lookups every check needs."""

    def __init__(
        self, prev: dict, nxt: dict, elapsed: float, c: dict, lifetime: float | None = None
    ) -> None:
        self.prev, self.next, self.c = prev, nxt, c
        self.elapsed = max(0.0, elapsed)
        # Real seconds since the game was created, when the caller knows them.
        self.lifetime = None if lifetime is None else max(self.elapsed, lifetime)
        self.year = year_at(c, nxt["day"])
        self.prev_year = year_at(c, prev["day"])
        self.sim_seconds = max(0.0, nxt["day"] - prev["day"]) * c["balance"]["seconds_per_day"]
        # Payrolls between the saves: one each time the month index passed.
        self.months = max(0, month_index(c, nxt["day"]) - month_index(c, prev["day"]))
        # XP only grows, so the level at `next` is the best any purchase could have had.
        self.level = level_of(c, max(prev["xp"], nxt["xp"]))
        # The best effects any moment in between had (an upgrade bought in between helps
        # only from then on), and those of `prev`.
        self.effects = effects(
            c, nxt["upgrades"], frozenset(nxt["upgrades"]) - set(prev["upgrades"])
        )
        self.prev_effects = effects(c, prev["upgrades"])
        self.roles = _by_id(c["roles"])
        self.upgrades = _by_id(c["upgrades"])
        self.unlockables = {kind: _by_id(c[key]) for kind, key in UNLOCK_LISTS.items()}
        self.prev_offers = _by_id(prev["offers"])
        self.prev_projects = _by_id(prev["projects"])
        self.prev_apps = _by_id(prev["apps"])
        self.next_projects = _by_id(nxt["projects"])
        accepted = {
            p["contract"]["offer"]["id"] for p in nxt["projects"] if p["kind"] == "contract"
        }
        next_offers = _by_id(nxt["offers"])
        self.gone_projects = [p for p in prev["projects"] if p["id"] not in self.next_projects]
        # Offers that vanished: expired, or accepted and delivered between the saves.
        self.gone_offers = [
            o for o in prev["offers"] if o["id"] not in next_offers and o["id"] not in accepted
        ]
        self.gone_contracts = [p for p in self.gone_projects if p["kind"] == "contract"]
        # Offers made between the saves: still on the board, or accepted into a project.
        self.new_offers = [o for o in nxt["offers"] if o["id"] not in self.prev_offers]
        self.new_offers += [
            p["contract"]["offer"]
            for p in nxt["projects"]
            if p["kind"] == "contract"
            and p["id"] not in self.prev_projects
            and p["contract"]["offer"]["id"] not in self.prev_offers
        ]
        self.new_apps = [a for a in nxt["apps"] if a["id"] not in self.prev_apps]
        self.app_origins = self._app_origins([p for p in self.gone_projects if p["kind"] == "app"])
        # Serials used up between the saves, and those no offer, project or app in `next`
        # shows: offers that came and went, projects started and shipped or cancelled.
        self.new_serials = max(0, nxt["serial"] - prev["serial"])
        self.unseen_serials = max(0, self.new_serials - len(self._shown_serials()))

    def _app_origins(self, gone_app_projects: list) -> dict:
        """Each new app's project in `prev` (same name and spec), or None when it was
        started and published between the saves."""
        free = list(gone_app_projects)
        origins = {}
        for app in self.new_apps:
            same = [p for p in free if p["name"] == app["name"] and p["app"] == app["spec"]]
            # Twins (same name and spec): the one furthest along shipped, the other was
            # dropped. Each project ships at most once.
            match = max(same, key=lambda p: p["done"] - p["loc"], default=None)
            if match:
                free.remove(match)
            origins[app["id"]] = match
        return origins

    def _shown_serials(self) -> set[int]:
        """The new serials that `next` shows (its offers, projects and apps)."""
        ids = [(o["id"], "o") for o in self.next["offers"]]
        for p in self.next["projects"]:
            ids.append((p["id"], "p"))
            if p["kind"] == "contract":
                ids.append((p["contract"]["offer"]["id"], "o"))
        ids += [(a["id"], "a") for a in self.next["apps"]]
        return {_serial(i, letter) for i, letter in ids if self.is_new_serial(i, letter)}

    def is_new_serial(self, item_id: str, letter: str) -> bool:
        n = _serial(item_id, letter)
        return n is not None and self.prev["serial"] <= n < self.next["serial"]

    def in_interval(self, day: float) -> bool:
        return self.prev["day"] - 1e-6 <= day <= self.next["day"] + 1e-6


# ---------------------------------------------------------------- the checks


def check_identity(t: Transition) -> list[str]:
    """The id, the seed and the serial counter belong to the save."""
    problems = []
    if t.next["id"] != t.prev["id"]:
        problems.append("id: a save can't change its id")
    if t.next["seed"] != t.prev["seed"]:
        problems.append("seed: a save can't change its seed")
    if t.next["serial"] < t.prev["serial"]:
        problems.append("serial: can't go back")
    if t.prev["tutorial_offered"] and not t.next["tutorial_offered"]:
        problems.append("tutorial_offered: can't go back")
    return problems


def check_day(t: Transition) -> list[str]:
    """The calendar never goes back and runs at most a little faster than real time."""
    gone = t.next["day"] - t.prev["day"]
    if gone < 0:
        return [f"day: went back from {t.prev['day']:.2f} to {t.next['day']:.2f}"]
    spd = t.c["balance"]["seconds_per_day"]
    most = t.elapsed / spd * DAY_PACE + DAY_SLACK
    if gone > most:
        return [f"day: {gone:.2f} days passed, but {t.elapsed:.0f} s allow at most {most:.2f}"]
    # The slack above is per save; over the whole game the calendar still can't run
    # ahead of real time, however often the browser saves.
    if t.lifetime is not None:
        ever = t.lifetime / spd * DAY_PACE + DAY_SLACK
        if t.next["day"] > ever:
            return [f"day: {t.next['day']:.2f}, but the game is {t.lifetime:.0f} s old"]
    return []


def check_payroll(t: Transition) -> list[str]:
    """Salaries are paid each time the month index passes `paid_month` (tycoon.ts `step`),
    so after every step `paid_month` is the month of the save's day: skipping a payroll
    or paying one in advance (to skip it later) both show."""
    before, after = t.prev["paid_month"], t.next["paid_month"]
    if after < before:
        return ["paid_month: can't go back"]
    month = month_index(t.c, t.next["day"])
    if after != month:
        return [f"paid_month: is {after}, but day {t.next['day']:.1f} is in month {month}"]
    return []


def _grew(t: Transition, key: str, exists=lambda _: True) -> tuple[list[str], list[str]]:
    """(problems, new entries) for a list that may only grow. An entry the content no
    longer has (`exists` is false) may drop out: the browser may forget it."""
    before, after = t.prev[key], t.next[key]
    problems = [f"{key}: {x} was taken away" for x in before if x not in after and exists(x)]
    problems += [f"{key}: {x} is listed twice" for x in sorted(set(after)) if after.count(x) > 1]
    return problems, [x for x in dict.fromkeys(after) if x not in before]


def upgrade_price(t: Transition, u: dict) -> int:
    return rnd_price(t.c, u["cost"], t.level) if u["category"] == "rnd" else u["cost"]


def check_upgrades(t: Transition) -> list[str]:
    """Upgrades only grow; each new one exists and passes its gates."""
    problems, new = _grew(t, "upgrades", lambda uid: uid in t.upgrades)
    for uid in new:
        u = t.upgrades.get(uid)
        if u is None:
            problems.append(f"upgrades: no upgrade called {uid}")
            continue
        need = max(u["level"], system_level(t.c, CATEGORY_SYSTEM.get(u["category"])))
        if t.level < need:
            problems.append(f"upgrades: {uid} needs studio level {need}")
        if u["requires"] and u["requires"] not in t.next["upgrades"]:
            problems.append(f"upgrades: {uid} needs {u['requires']}")
        if u["role_count"] is not None and u["target"]:
            owned = max(t.prev["staff"].get(u["target"], 0), t.next["staff"].get(u["target"], 0))
            # People hired, used for the threshold and let go before the next save don't
            # show in either save: allow as many as the office had free desks.
            if owned + _free_desks(t) < u["role_count"]:
                problems.append(f"upgrades: {uid} needs {u['role_count']} {u['target']}")
    return problems


def _free_desks(t: Transition) -> int:
    office = office_of(t.c, max(t.prev["office"], t.next["office"]))
    if office is None:
        return 0
    heads = min(sum(t.prev["staff"].values()), sum(t.next["staff"].values()))
    return max(0, office_cap(office) - heads)


def _unlock_def(t: Transition, key: str) -> dict | None:
    kind, _, uid = key.partition(":")
    return t.unlockables.get(kind, {}).get(uid)


def check_unlocks(t: Transition) -> list[str]:
    """R&D unlocks only grow; each new one exists, costs something and is on sale."""
    problems, new = _grew(t, "unlocked", lambda key: _unlock_def(t, key) is not None)
    for key in new:
        d = _unlock_def(t, key)
        if d is None:
            problems.append(f"unlocked: nothing called {key}")
            continue
        if d["start"]:
            problems.append(f"unlocked: {key} is free from the start")
        need = max(d.get("level", 1), system_level(t.c, "rnd"))
        if t.level < need:
            problems.append(f"unlocked: {key} needs studio level {need}")
        if d.get("until") is not None and t.prev_year >= d["until"]:
            problems.append(f"unlocked: {key} was discontinued in {d['until']}")
    return problems


def _free_research(t: Transition) -> str | None:
    """Publishing the first app reveals its genre's synergies for free."""
    if t.prev["stats"]["apps_shipped"] == 0 and t.new_apps:
        return t.new_apps[0]["spec"]["genre"]
    return None


def check_research(t: Transition) -> list[str]:
    """Market research only grows and needs the Market's level (except the first app's genre)."""
    genres = t.unlockables["genre"]
    problems, new = _grew(t, "researched", lambda gid: gid in genres)
    for gid in new:
        if gid not in genres:
            problems.append(f"researched: no genre called {gid}")
        elif gid != _free_research(t) and t.level < system_level(t.c, "market"):
            need = system_level(t.c, "market")
            problems.append(f"researched: market research needs studio level {need}")
    return problems


ACHIEVEMENT_GATES = {
    "hello-world": lambda t, s: s["contracts_done"] >= 1,
    "shipped-it": lambda t, s: s["apps_shipped"] >= 1,
    "killer-app": lambda t, s: s["best_review"] >= 9,
    "recurring-revenue": lambda t, s: s["subscription_earned"] >= 50000,
    "ad-empire": lambda t, s: s["ads_earned"] >= 1e6,
    "zero-bugs": lambda t, s: s["clean_ships"] >= 5,
    "bug-hunter": lambda t, s: s["bugs_by_hand"] >= 100,
    "giant-slayer": lambda t, s: s["rivals_beaten"] >= 1,
    "survived-crash": lambda t, s: t.year >= 2003,
    "the-last-commit": lambda t, s: (
        t.prev["staff"].get("singularity", 0) + t.next["staff"].get("singularity", 0) > 0
    ),
}


def check_achievements(t: Transition) -> list[str]:
    """Achievements only grow; each new one exists and its stat is reached."""
    known = {a["id"] for a in t.c["achievements"]}
    problems, new = _grew(t, "achievements", lambda aid: aid in known)
    for aid in new:
        gate = ACHIEVEMENT_GATES.get(aid)
        if aid not in known:
            problems.append(f"achievements: no achievement called {aid}")
        elif gate and not gate(t, t.next["stats"]):
            problems.append(f"achievements: {aid} isn't earned yet")
    return problems


def max_project_bugs(t: Transition) -> int:
    """The most bugs a project started between the saves can have: the biggest contract
    or app, with the worst team bug rate and the weakest DevOps reached (acceptOffer,
    apps.ts `appBugs`)."""
    b = t.c["balance"]
    mult = 1.0
    for uid in t.next["upgrades"]:
        u = t.upgrades.get(uid)
        if u is not None and u["effect"] == "bug_mult":
            mult *= u["value"] if uid in t.prev["upgrades"] else max(1, u["value"])
    mult = max(b["devops_bug_floor"], mult)
    team = max([1, *(r["bug_rate"] for r in t.c["roles"])])
    most = max(js_round(tier["bugs"][1] * team * mult) for tier in b["contracts"].values())
    feature_bugs = sorted((max(0, f["bugs"]) for f in t.c["features"]), reverse=True)
    for size in b["apps"].values():
        extra = size["platform_bugs"] * max(0, len(t.c["platforms"]) - 1)
        raw = size["bugs"][1] + extra + sum(feature_bugs[: size["slots"]])
        most = max(most, js_round(raw * team * mult))
    return max(1, most)


def bug_fixes_upper(t: Transition) -> float:
    """The most bugs fixed between the saves: what the projects in `next` show, every bug
    a project that left was still carrying, and the most a project never seen (started
    and shipped or cancelled between the saves) can have."""
    total = 0.0
    for p in t.next["projects"]:
        before = t.prev_projects.get(p["id"])
        total += max(0, p["fixed"] - (before["fixed"] if before else 0))
    total += sum(max(0, p["bugs"] - p["fixed"]) for p in t.gone_projects)
    return total + t.unseen_serials * max_project_bugs(t)


def check_stats(t: Transition) -> list[str]:
    """The stats that unlock achievements (and with them money or bonuses) must follow
    from what happened."""
    before, after = t.prev["stats"], t.next["stats"]
    problems = []

    def earned_by(model: str) -> float:
        return sum(
            app["earned"] - t.prev_apps.get(app["id"], {"earned": 0})["earned"]
            for app in t.next["apps"]
            if app["spec"]["model"] == model
        )

    for key, model in (("subscription_earned", "subscription"), ("ads_earned", "ads")):
        grew, most = after[key] - before[key], earned_by(model)
        if grew > most + _slack(most):
            problems.append(f"stats.{key}: grew by {grew:.0f}, but those apps earned {most:.0f}")
    shipped = after["apps_shipped"] - before["apps_shipped"]
    if shipped != len(t.new_apps):
        problems.append(
            f"stats.apps_shipped: grew by {shipped:.0f}, but {len(t.new_apps)} apps were published"
        )
    clean = sum(1 for a in t.new_apps if a["open_bugs"] == 0)
    if after["clean_ships"] - before["clean_ships"] > clean:
        problems.append("stats.clean_ships: more than the apps published without bugs")
    if after["contracts_done"] - before["contracts_done"] > _contracts_delivered_upper(t):
        problems.append("stats.contracts_done: more than the contracts that could be delivered")
    fixes = sum(max(0, after[k] - before[k]) for k in ("bugs_by_hand", "bugs_auto"))
    most = bug_fixes_upper(t)
    if fixes > most + 1e-6:
        problems.append(f"stats.bugs_by_hand: {fixes:.0f} bugs fixed, at most {most:.0f}")
    best = max([before["best_review"], *(a["review"] for a in t.next["apps"])])
    if after["best_review"] > best + 1e-6:
        problems.append("stats.best_review: higher than any app's review")
    return problems


def check_office(t: Transition) -> list[str]:
    """Offices only get bigger, one at a time, each on sale."""
    before, after = t.prev["office"], t.next["office"]
    if after < before:
        return ["office: can't move to a smaller office"]
    if after > before and office_of(t.c, after) is None:
        return [f"office: there is no office {after}"]
    problems = []
    for number in range(before + 1, after + 1):
        o = office_of(t.c, number)
        if o is None:
            problems.append(f"office: there is no office {number}")
        elif t.level < o.get("level", 1):
            problems.append(f"office: {o['id']} needs studio level {o['level']}")
    return problems


def _requirement_met(t: Transition, requires: str) -> bool:
    kind, _, rid = requires.partition(":") if ":" in requires else ("upgrade", "", requires)
    if kind == "achievement":
        return rid in t.next["achievements"]
    return rid in t.next["upgrades"]


# Nobody works for a studio that hasn't delivered this many contracts by hand
# (rules.ts `HIRE_AFTER_CONTRACTS`): the opening minutes are coded by the founder alone.
HIRE_AFTER_CONTRACTS = 3


def _hiring_open(t: Transition) -> bool:
    """Contracts only ever go up, so the later save says whether hiring opened in between."""
    return t.next["stats"]["contracts_done"] >= HIRE_AFTER_CONTRACTS


def _can_hire(t: Transition, role: dict) -> bool:
    """Whether the studio could hire one more of this role at some point in between."""
    owned = max(t.prev["staff"].get(role["id"], 0), t.next["staff"].get(role["id"], 0))
    return (
        _hiring_open(t)
        and t.level >= role["level"]
        and (not role["requires"] or _requirement_met(t, role["requires"]))
        and (role["max"] is None or owned < role["max"])
    )


def check_staff(t: Transition) -> list[str]:
    """Hires pass their gates and fit in the office. A role the content no longer has
    may stay on the team, but nobody can be hired into it."""
    problems = []
    for rid, n in t.next["staff"].items():
        if n <= t.prev["staff"].get(rid, 0):
            continue
        role = t.roles.get(rid)
        if role is None:
            problems.append(f"staff: no role called {rid}")
            continue
        if not _hiring_open(t):
            problems.append(f"staff: hiring opens after {HIRE_AFTER_CONTRACTS} delivered contracts")
        if t.level < role["level"]:
            problems.append(f"staff: {rid} needs studio level {role['level']}")
        if role["requires"] and not _requirement_met(t, role["requires"]):
            problems.append(f"staff: {rid} needs {role['requires']}")
        if role["max"] is not None and n > role["max"]:
            problems.append(f"staff: at most {role['max']} {rid}")
    office = office_of(t.c, t.next["office"])
    headcount = sum(t.next["staff"].values())
    # Only hiring past the cap counts: if catalog lowered it, the team already there stays.
    grew = headcount > sum(t.prev["staff"].values())
    if office is not None and headcount > office_cap(office) and grew:
        problems.append(
            f"staff: {headcount} people don't fit in {office['id']} ({office_cap(office)})"
        )
    return problems


def open_tiers(t: Transition) -> list[str]:
    """Contract tiers that could be offered between the saves (tycoon.ts `pickTier`)."""
    tiers = t.c["balance"]["contracts"]
    return [k for k in TIERS if k == "small" or t.level >= tiers[k]["level"]]


def offer_min_loc(c: dict, tier: str) -> int:
    """The smallest offer of a tier: makeOffer rounds max(floor_loc, ...) to tens."""
    return js_round(c["balance"]["contracts"][tier]["floor_loc"] / 10) * 10


def max_rate(t: Transition) -> float:
    """The most a contract offered between the saves can pay per line of code."""
    premium = max(t.c["balance"]["contracts"][k]["premium"] for k in open_tiers(t))
    events = contracts_mult_upper(t.c, t.prev_year, t.year)
    return rate_at(t.c, t.next["day"]) * premium * events * PAYOUT_SLACK


def _offer_problems(t: Transition, offer: dict, where: str) -> list[str]:
    """A contract offer made between the saves."""
    problems = []
    tier = t.c["balance"]["contracts"][offer["tier"]]
    if not t.is_new_serial(offer["id"], "o"):
        problems.append(f"{where}: {offer['id']} isn't a new offer id")
    if t.level < tier["level"]:
        problems.append(f"{where}: {offer['tier']} contracts need studio level {tier['level']}")
    if offer["loc"] <= 0 or offer["payout"] < 0:
        problems.append(f"{where}: {offer['id']} needs loc > 0 and payout >= 0")
    rate = rate_at(t.c, t.next["day"])
    events = contracts_mult_upper(t.c, t.prev_year, t.year)
    most = offer["loc"] * rate * tier["premium"] * events * PAYOUT_SLACK + ABS
    if offer["payout"] > most:
        problems.append(f"{where}: {offer['id']} pays {offer['payout']:.0f}, at most {most:.0f}")
    return problems


OFFER_FIXED = ("tier", "loc", "payout", "bugs")


def check_offers(t: Transition) -> list[str]:
    """Offers on the board keep their terms; new ones pay at most the going rate. Each
    offer is on the board or in one project, never both or twice."""
    problems = []
    taken = [p["contract"]["offer"]["id"] for p in t.next["projects"] if p["kind"] == "contract"]
    board = {o["id"] for o in t.next["offers"]}
    for oid in sorted(set(taken)):
        if taken.count(oid) > 1:
            problems.append(f"projects: offer {oid} is in more than one project")
        if oid in board:
            problems.append(f"offers: {oid} was accepted but is still on the board")
    for p in t.gone_contracts:
        oid = p["contract"]["offer"]["id"]
        if oid in board or oid in taken:
            problems.append(f"offers: {oid} was delivered but is still around")
    for offer in t.next["offers"]:
        before = t.prev_offers.get(offer["id"])
        if before is None:
            problems += _offer_problems(t, offer, "offers")
        elif any(offer[k] != before[k] for k in OFFER_FIXED):
            problems.append(f"offers: {offer['id']} changed its terms")
    return problems


def check_offer_sizes(t: Transition) -> list[str]:
    """Offers made between the saves are at least their tier's smallest size, except the
    one tutorial offer of a new game (small, TUTORIAL_LOC lines). Otherwise a client could
    invent tiny contracts that pay XP for almost no code."""
    problems = []
    tutorial = not t.prev["tutorial_offered"]
    for offer in t.new_offers:
        least = offer_min_loc(t.c, offer["tier"])
        if offer["loc"] >= least:
            continue
        if tutorial and offer["tier"] == "small" and offer["loc"] == TUTORIAL_LOC:
            tutorial = False
            continue
        problems.append(
            f"offers: {offer['id']} has {offer['loc']:.0f} LOC, "
            f"but {offer['tier']} contracts have at least {least}"
        )
    return problems


def spec_problems(t: Transition, spec: dict, where: str) -> list[str]:
    """An app spec that is new in this transition (apps.ts `specProblem`)."""
    size = t.c["balance"]["apps"][spec["size"]]
    problems = []
    if t.level < size["level"]:
        problems.append(f"{where}: {spec['size']} apps need studio level {size['level']}")
    picks = [("genre", spec["genre"]), ("topic", spec["topic"])]
    picks += [("platform", p) for p in spec["platforms"]]
    picks += [("feature", f) for f in spec["features"]]
    for kind, uid in picks:
        d = t.unlockables[kind].get(uid)
        owned = d is not None and (d["start"] or f"{kind}:{uid}" in t.next["unlocked"])
        if not owned:
            problems.append(f"{where}: {kind} {uid} isn't available")
        elif kind == "platform" and d["genres"] and spec["genre"] not in d["genres"]:
            problems.append(f"{where}: {uid} doesn't take {spec['genre']}")
    if not spec["platforms"] or len(set(spec["platforms"])) != len(spec["platforms"]):
        problems.append(f"{where}: needs one or more different platforms")
    if len(spec["features"]) > size["slots"] or len(set(spec["features"])) != len(spec["features"]):
        problems.append(f"{where}: at most {size['slots']} different features")
    if spec["sequel_of"]:
        apps = _by_id(t.prev["apps"] + t.next["apps"])
        orig = apps.get(spec["sequel_of"])
        if orig is None or (orig["spec"]["genre"], orig["spec"]["topic"]) != (
            spec["genre"],
            spec["topic"],
        ):
            problems.append(f"{where}: a sequel needs an app of the same genre and topic")
        if t.level < system_level(t.c, "sequels"):
            need = system_level(t.c, "sequels")
            problems.append(f"{where}: sequels need studio level {need}")
    return problems


def _unknown_picks(t: Transition, spec: dict, where: str) -> list[str]:
    """Genres, topics, platforms or features the content doesn't have (any more)."""
    picks = [("genre", spec["genre"]), ("topic", spec["topic"])]
    picks += [("platform", p) for p in spec["platforms"]] + [
        ("feature", f) for f in spec["features"]
    ]
    return [
        f"{where}: no {kind} called {uid}" for kind, uid in picks if uid not in t.unlockables[kind]
    ]


def app_loc_range(
    t: Transition, spec: dict, day: float, base: float | None = None
) -> tuple[int, int]:
    """An app's LOC if it was started on `day` between the saves: the platform cap comes
    from the upgrades owned then, somewhere between `prev`'s and `next`'s."""
    return (
        app_loc(t.c, spec, day, t.effects.platform_loc, base),
        app_loc(t.c, spec, day, t.prev_effects.platform_loc, base),
    )


def capacity_upper(t: Transition) -> float:
    """The most LOC/s the whole studio could write at any moment between the saves
    (rules.ts `studioCapacity`): the bigger team with no strike, one more of every role it
    could hire and let go again in between, and `assumed_clicks` clicks a second."""
    office = office_of(t.c, max(t.prev["office"], t.next["office"]))
    desks = office["desks"] if office is not None else math.inf
    e = t.effects
    lps = team_lps_upper(t.c, t.prev["staff"], t.next["staff"], e, desks)
    lps += sum(
        r["lps"] * e.role_mult.get(r["id"], 1) * e.team_mult
        for r in t.c["roles"]
        if _can_hire(t, r)
    )
    return lps + t.c["balance"]["assumed_clicks"] * loc_per_click(t.c, e, lps)


def app_base_range(t: Transition, size: str, first_day: float, last_day: float) -> tuple:
    """The base size of an app started between `first_day` and `last_day` (apps.ts
    `appBase`): at least the fixed size for its year, at most `target_seconds` of the
    studio's best output if that's more."""
    target = t.c["balance"]["apps"][size].get("target_seconds", 0)
    lo = base_loc(t.c, size, first_day)
    return lo, max(base_loc(t.c, size, last_day), capacity_upper(t) * target)


def _base_problems(t: Transition, size: str, base, first: float, last: float, where: str):
    lo, hi = app_base_range(t, size, first, last)
    if not lo * (1 - REL) - ABS <= base <= hi * (1 + REL) + ABS:
        return [f"{where} has a base of {base:.0f} LOC; this studio's is {lo:.0f} to {hi:.0f}"]
    return []


PROJECT_FIXED = ("kind", "loc", "bugs", "contract", "app", "start_day", "base_loc")


def _new_project_problems(t: Transition, p: dict) -> list[str]:
    where = f"projects: {p['id']}"
    problems = []
    if not t.is_new_serial(p["id"], "p"):
        problems.append(f"{where} isn't a new project id")
    if not t.in_interval(p["start_day"]):
        problems.append(f"{where} starts outside this interval")
    if p["kind"] == "contract":
        offer = p["contract"]["offer"]
        before = t.prev_offers.get(offer["id"])
        if before is None:
            problems += _offer_problems(t, offer, "projects")
        elif any(offer[k] != before[k] for k in OFFER_FIXED):
            problems.append(f"{where} changed the terms of {offer['id']}")
        if p["loc"] != offer["loc"]:
            problems.append(f"{where} must have the offer's loc")
    else:
        problems += spec_problems(t, p["app"], where)
        base = p.get("base_loc")
        if base is not None:
            day = p["start_day"]
            problems += _base_problems(t, p["app"]["size"], base, day, day, where)
        lo, hi = app_loc_range(t, p["app"], p["start_day"], base)
        if not lo - 1 <= p["loc"] <= hi + 1:
            problems.append(f"{where} has {p['loc']:.0f} LOC, but that app needs {lo}")
    return problems


def check_projects(t: Transition) -> list[str]:
    """New projects come from a real offer or a valid spec with its real size; known
    projects keep their terms, their code and their fixed bugs."""
    problems = []
    for p in t.next["projects"]:
        before = t.prev_projects.get(p["id"])
        if before is None:
            problems += _new_project_problems(t, p)
        elif any(p.get(k) != before.get(k) for k in PROJECT_FIXED):
            problems.append(f"projects: {p['id']} changed its size, kind or terms")
        elif p["done"] < before["done"] - 1e-6:
            problems.append(f"projects: {p['id']} lost written code")
        elif p["fixed"] < before["fixed"]:
            problems.append(f"projects: {p['id']} un-fixed a bug")
        if p["done"] < 0 or p["done"] > p["loc"] + ABS:
            problems.append(f"projects: {p['id']} has done outside 0..loc")
        if p["fixed"] < 0 or p["fixed"] > p["bugs"]:
            problems.append(f"projects: {p['id']} has fixed outside 0..bugs")
    return problems


APP_FIXED = (
    "name",
    "spec",
    "launch_day",
    "lifespan_days",
    "lifetime",
    "appeal",
    "review",
    "base_loc",
)


def _new_app_quality(t: Transition, app: dict, where: str) -> list[str]:
    """A new app's appeal, review and lifetime revenue fit the best case for its spec
    with the bugs it shipped with."""
    spec, bugs = app["spec"], app["open_bugs"]
    if bugs < 0 or not float(bugs).is_integer():
        return [f"{where} must have a whole number of open bugs >= 0"]
    killer = "killer-app" in t.next["achievements"]
    problems = []
    appeal = appeal_upper(t.c, spec, app["launch_day"], killer, bugs)
    if app["appeal"] > appeal * (1 + REL):
        problems.append(f"{where} has appeal {app['appeal']:.3f}, at most {appeal:.3f}")
    review = review_of(t.c, appeal, bugs)
    if app["review"] > review + 1e-9:
        problems.append(f"{where} has review {app['review']}, at most {review}")
    e = t.effects
    base = app.get("base_loc")
    most = lifetime_upper(t.c, spec, app["launch_day"], e, killer, bugs, base) * PAYOUT_SLACK + ABS
    if app["lifetime"] < 0 or app["lifetime"] > most:
        problems.append(f"{where} has lifetime revenue {app['lifetime']:.0f}, at most {most:.0f}")
    return problems


def _new_app_base_problems(t: Transition, app: dict, where: str) -> list[str]:
    """A new app earns on its project's base size: the one its project showed, the fixed
    size for the launch year when the project had none, or one this studio could have
    given a project started and shipped between the saves."""
    base, origin = app.get("base_loc"), t.app_origins[app["id"]]
    if base is None:
        return []
    size = app["spec"]["size"]
    if origin is not None and origin.get("base_loc") is not None:
        if abs(base - origin["base_loc"]) > ABS:
            return [
                f"{where} has a base of {base:.0f} LOC; its project had {origin['base_loc']:.0f}"
            ]
        return []
    if origin is not None:
        lo = base_loc(t.c, size, app["launch_day"])
        if abs(base - lo) > lo * REL + ABS:
            return [f"{where} has a base of {base:.0f} LOC; an older project ships on {lo:.0f}"]
        return []
    return _base_problems(t, size, base, t.prev["day"], app["launch_day"], where)


def _new_app_problems(t: Transition, app: dict) -> list[str]:
    where = f"apps: {app['id']}"
    spec, b = app["spec"], t.c["balance"]
    problems = []
    if not t.is_new_serial(app["id"], "a"):
        problems.append(f"{where} isn't a new app id")
    if not t.in_interval(app["launch_day"]):
        problems.append(f"{where} launched outside this interval")
    if t.app_origins[app["id"]] is None:
        # Started and published between the saves: its spec wasn't checked yet.
        problems += spec_problems(t, spec, where)
    # Otherwise its project's spec was checked when it started; a pick catalog deleted
    # since just counts for nothing (no reach, no fit), as in the engine.
    problems += _new_app_base_problems(t, app, where)
    if problems:
        return problems
    problems += _new_app_quality(t, app, where)
    months = b["apps"][spec["size"]]["lifespan_months"]
    shortest = math.prod(
        min(1, t.upgrades[u]["value"])
        for u in t.next["upgrades"]
        if u in t.upgrades and t.upgrades[u]["effect"] == "lifespan_mult"
    )
    lo = months[0] * b["days_per_month"] * 0.5 * shortest * (1 - REL)
    hi = months[1] * b["days_per_month"] * 1.25 * max(1, t.effects.lifespan_mult) * (1 + REL)
    if not lo <= app["lifespan_days"] <= hi:
        problems.append(f"{where} has a lifespan of {app['lifespan_days']:.1f} days")
    return problems


def check_apps(t: Transition) -> list[str]:
    """Published apps keep their launch numbers and earn along their revenue curve; new
    ones come from a valid spec and fit its best case."""
    problems = []
    next_apps = _by_id(t.next["apps"])
    for aid, before in t.prev_apps.items():
        after = next_apps.get(aid)
        if after is None:
            problems.append(f"apps: {aid} disappeared")
        elif any(after.get(k) != before.get(k) for k in APP_FIXED):
            problems.append(f"apps: {aid} changed what was fixed at launch")
        elif after["earned"] < before["earned"] - 1e-6:
            problems.append(f"apps: {aid} earned went down")
    for app in t.new_apps:
        problems += _new_app_problems(t, app)
    if problems:
        return problems
    for app in t.next["apps"]:
        before = t.prev_apps.get(app["id"])
        if before is None:
            most = earned_upper(t.c, app, t.next["day"]) * (1 + REL) + ABS
            if app["earned"] > most:
                problems.append(f"apps: {app['id']} earned {app['earned']:.0f}, at most {most:.0f}")
            continue
        # Only what it earned since `prev` is checked, against today's content: an
        # event or rival catalog deleted later can't make past earnings illegal. The
        # ceiling only grows with the day, so its growth bounds the new income.
        grew = app["earned"] - before["earned"]
        most = earned_upper(t.c, app, t.next["day"]) - earned_upper(t.c, app, t.prev["day"])
        most = max(0.0, most) * (1 + REL) + _slack(app["earned"])
        if grew > most:
            problems.append(
                f"apps: {app['id']} earned {grew:.0f} since the last save, at most {most:.0f}"
            )
    return problems


# ---------------------------------------------------------------- LOC, cash and XP


def loc_budget(t: Transition) -> float:
    """The most LOC the team (the bigger of the two saves' teams) and the founder's
    clicks could write in this interval."""
    # The office only grows, so the bigger office has the most desks of the interval.
    office = office_of(t.c, max(t.prev["office"], t.next["office"]))
    desks = office["desks"] if office is not None else math.inf
    lps = team_lps_upper(t.c, t.prev["staff"], t.next["staff"], t.effects, desks)
    real_seconds = min(t.elapsed, t.sim_seconds + PAUSED_CLICK_SECONDS) + CLOCK_SLACK_SECONDS
    clicks = CLICKS_PER_SECOND * loc_per_click(t.c, t.effects, lps) * real_seconds
    return lps * t.sim_seconds + clicks


def transient_hires(t: Transition) -> list[tuple[float, float]]:
    """(extra LOC, least hire price) of one person of each role hired and let go again
    between the saves. Neither save's staff shows them, so loc_budget misses their code,
    and the `click_team` share of it every click got while they were on the team;
    but their hire price was paid and never refunded, so the cash check charges it."""
    if t.sim_seconds <= 0:
        return []
    real_seconds = min(t.elapsed, t.sim_seconds + PAUSED_CLICK_SECONDS) + CLOCK_SLACK_SECONDS
    # Seconds of a team member's output: their own work plus what clicks borrow of it.
    seconds = t.sim_seconds + CLICKS_PER_SECOND * t.effects.click_team * real_seconds

    def lps(r: dict) -> float:
        return r["lps"] * t.effects.role_mult.get(r["id"], 1) * t.effects.team_mult

    office = office_of(t.c, t.next["office"])
    heads = max(sum(t.prev["staff"].values()), sum(t.next["staff"].values()))
    # In a full office a hire needs someone let go first: only the difference counts.
    stayed = [
        lps(r)
        for r in t.c["roles"]
        if min(t.prev["staff"].get(r["id"], 0), t.next["staff"].get(r["id"], 0)) > 0
    ]
    swap = min(stayed) if office is not None and heads >= office_cap(office) and stayed else 0.0
    hires = []
    for r in t.c["roles"]:
        if lps(r) <= swap or not _can_hire(t, r):
            continue
        owned = max(t.prev["staff"].get(r["id"], 0), t.next["staff"].get(r["id"], 0))
        price = min(hire_price(t.c, r, 0), hire_price(t.c, r, owned))
        hires.append(((lps(r) - swap) * seconds, price))
    return hires


def loc_used(t: Transition) -> float:
    """LOC the next save shows were written: project progress, the bank, and what the
    newly published apps still needed."""
    used = t.next["bank"] - t.prev["bank"]
    for p in t.next["projects"]:
        used += p["done"] - t.prev_projects.get(p["id"], {"done": 0})["done"]
    for app in t.new_apps:
        origin = t.app_origins[app["id"]]
        if origin is not None:
            used += max(0.0, origin["loc"] - origin["done"])
        else:
            # Started at some point in between: the least its spec costs then.
            used += min(
                app_loc_range(t, app["spec"], t.prev["day"])[0],
                app_loc_range(t, app["spec"], app["launch_day"])[0],
            )
    return used


def free_loc(t: Transition) -> float:
    """LOC the studio could have written that the next save doesn't show."""
    budget = loc_budget(t)
    return budget + _slack(budget) - loc_used(t)


def free_loc_upper(t: Transition) -> float:
    """free_loc, plus the code of the best person hired and let go in between."""
    return free_loc(t) + max([0.0, *(loc for loc, _ in transient_hires(t))])


def check_loc(t: Transition) -> list[str]:
    """No more code than the team and 30 clicks a second could write."""
    if free_loc_upper(t) < 0:
        return [
            f"loc: {loc_used(t):.0f} lines written, but the studio could write "
            f"{loc_budget(t):.0f} in this time"
        ]
    return []


def _smallest_unseen_contract(t: Transition) -> int:
    """The fewest lines a contract offered between the saves can have."""
    least = min(offer_min_loc(t.c, k) for k in open_tiers(t))
    if not t.prev["tutorial_offered"]:
        least = min(least, TUTORIAL_LOC)
    return max(1, least)


def unseen_contracts_upper(t: Transition) -> int:
    """How many contracts can have been both offered and delivered between the saves:
    each used two serials (its offer and its project) and at least the smallest offer's
    lines out of the code the next save doesn't show."""
    by_loc = math.floor(max(0.0, free_loc_upper(t)) / _smallest_unseen_contract(t))
    return min(t.unseen_serials // 2, by_loc)


def contract_income_upper(t: Transition, loc: float) -> float:
    """The most cash contracts delivered between the saves could pay, given `loc` lines
    not accounted for elsewhere. Known contracts (projects and offers in `prev` that are
    gone) pay their payout for their remaining lines; contracts both offered and
    delivered between the saves pay at most `max_rate` per line. Filling the best payers
    first (fractionally) can only overestimate."""
    items = [(p["contract"]["offer"]["payout"], p["loc"] - p["done"]) for p in t.gone_contracts]
    items += [(o["payout"], o["loc"]) for o in t.gone_offers]
    unseen_rate = max_rate(t) if unseen_contracts_upper(t) > 0 else 0.0
    items.sort(key=lambda i: i[0] / i[1] if i[1] > 0 else math.inf, reverse=True)
    total, left = 0.0, max(0.0, loc)
    for payout, need in items:
        if need > 0 and payout / need <= unseen_rate:
            break
        if need <= left:
            total, left = total + payout, left - max(0.0, need)
        else:
            return total + payout * left / need
    return total + left * unseen_rate


def contracts_cash_upper(t: Transition) -> float:
    """contract_income_upper for the code that `next` doesn't show, or, if someone was
    hired and let go in between, for their code too, less their hire price."""
    free = free_loc(t)
    best = contract_income_upper(t, free)
    for loc, price in transient_hires(t):
        best = max(best, contract_income_upper(t, free + loc) - price)
    return best


def spend(t: Transition) -> float:
    """The least the purchases between the saves cost (R&D at the best level reached)."""
    total = 0.0
    for uid in _grew(t, "upgrades")[1]:
        if uid in t.upgrades:
            total += upgrade_price(t, t.upgrades[uid])
    for key in _grew(t, "unlocked")[1]:
        d = _unlock_def(t, key)
        if d is not None:
            total += rnd_price(t.c, d["cost"], t.level)
    for gid in _grew(t, "researched")[1]:
        if gid != _free_research(t):
            total += rnd_price(t.c, t.c["balance"]["research_cost"], t.level)
    for number in range(t.prev["office"] + 1, t.next["office"] + 1):
        o = office_of(t.c, number)
        total += o["cost"] if o else 0
    for rid, n in t.next["staff"].items():
        role = t.roles.get(rid)
        for owned in range(t.prev["staff"].get(rid, 0), n if role else 0):
            total += hire_price(t.c, role, owned)
    return total


def payroll(t: Transition) -> float:
    """The least the salaries due between the saves cost. Everyone on the team in both
    saves was paid every month, or let go before a payday and hired back after it, which
    costs at least the role's cheapest hire price (and skips any number of paydays)."""
    if t.months == 0:
        return 0.0
    total = 0.0
    for r in t.c["roles"]:
        n = min(t.prev["staff"].get(r["id"], 0), t.next["staff"].get(r["id"], 0))
        if n > 0:
            rehire = min(hire_price(t.c, r, 0), hire_price(t.c, r, n - 1))
            total += n * min(t.months * r["salary"], rehire)
    return total


def app_income(t: Transition) -> float:
    return sum(
        max(0.0, app["earned"] - t.prev_apps.get(app["id"], {"earned": 0})["earned"])
        for app in t.next["apps"]
    )


ACHIEVEMENT_CASH = {"recurring-revenue": 10000}


def check_cash(t: Transition) -> list[str]:
    """next.cash <= prev.cash - purchases - salaries + app revenue + contract payouts
    (+ achievement rewards)."""
    paid = spend(t) + payroll(t)
    apps = app_income(t)
    contracts = contracts_cash_upper(t)
    bonus = sum(
        cash
        for aid, cash in ACHIEVEMENT_CASH.items()
        if aid in t.next["achievements"] and aid not in t.prev["achievements"]
    )
    most = t.prev["cash"] - paid + apps + contracts + bonus
    slack = _slack(t.prev["cash"], paid, apps, contracts)
    if t.next["cash"] > most + slack:
        return [
            f"cash: {t.next['cash']:.0f} is more than {most:.0f} (had {t.prev['cash']:.0f}, "
            f"spent {paid:.0f}, apps {apps:.0f}, contracts at most {contracts:.0f})"
        ]
    # Every purchase needs the cash at the time (only salaries can push cash below 0,
    # which starts a strike), so purchases can't cost more than the cash there was plus
    # everything that came in. A save that buys nothing is never refused here, however
    # far below 0 the cash is (#143).
    bought = spend(t)
    could = t.prev["cash"] + apps + contracts + bonus
    if bought > 0 and bought > could + slack:
        return [f"cash: bought {bought:.0f} worth, but had at most {could:.0f} to spend"]
    return []


def _contracts_delivered_upper(t: Transition) -> int:
    return len(t.gone_contracts) + len(t.gone_offers) + unseen_contracts_upper(t)


def contract_xp_upper(t: Transition) -> float:
    """The most XP contracts delivered between the saves give: their tier's XP for the
    known ones; for the unseen ones, the best tier's XP each, and no more XP per line
    than the smallest offer of a tier gives."""
    tiers = t.c["balance"]["contracts"]
    known = sum(tiers[p["contract"]["offer"]["tier"]]["xp"] for p in t.gone_contracts)
    known += sum(tiers[o["tier"]]["xp"] for o in t.gone_offers)
    n = unseen_contracts_upper(t)
    if n == 0:
        return known
    open_ = open_tiers(t)
    per_loc = max(tiers[k]["xp"] / max(1, offer_min_loc(t.c, k)) for k in open_)
    if not t.prev["tutorial_offered"]:
        per_loc = max(per_loc, tiers["small"]["xp"] / TUTORIAL_LOC)
    by_count = n * max(tiers[k]["xp"] for k in open_)
    return known + min(by_count, max(0.0, free_loc_upper(t)) * per_loc)


def app_xp(c: dict, size: str, review: float) -> int:
    """XP for publishing an app (tycoon.ts `xpForApp`)."""
    return js_round(50 * c["balance"]["apps"][size]["xp"] * (review / 5))


def check_xp(t: Transition) -> list[str]:
    """XP grows by at most what the delivered contracts and published apps give."""
    grew = t.next["xp"] - t.prev["xp"]
    if grew < 0:
        return ["xp: went down"]
    apps = sum(app_xp(t.c, a["spec"]["size"], a["review"]) for a in t.new_apps)
    # XP comes in whole numbers, so no slack: a save that delivered nothing gains none.
    most = contract_xp_upper(t) + apps + 1e-9
    if grew > most:
        return [f"xp: grew by {grew:.0f}, at most {most:.0f}"]
    return []


CHECKS = (
    check_identity,
    check_day,
    check_payroll,
    check_upgrades,
    check_unlocks,
    check_research,
    check_achievements,
    check_stats,
    check_office,
    check_staff,
    check_offers,
    check_offer_sizes,
    check_projects,
    check_apps,
    check_loc,
    check_cash,
    check_xp,
)


def validate_transition(
    prev: dict, nxt: dict, elapsed_seconds: float, c: dict, lifetime_seconds: float | None = None
) -> list[str]:
    """Why `nxt` can't follow `prev` after `elapsed_seconds` real seconds; [] = accept.
    `lifetime_seconds`, the real seconds since the game was created, caps the calendar
    over the whole game."""
    problems = shape_problems(nxt)
    if problems:
        return problems
    t = Transition(prev, nxt, elapsed_seconds, c, lifetime_seconds)
    for check in CHECKS:
        problems += check(t)
    return problems
