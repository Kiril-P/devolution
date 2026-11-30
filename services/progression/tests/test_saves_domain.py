"""app.domain.saves: the new game, the formulas and every validator rule.

Legit transitions come from two places: real autosaves recorded from the TS engine
(fixtures/engine_transitions.json) and small hand-made ones that apply one rule each.
Every cheat is a legit transition with one thing changed."""

import copy
import json
import math

import pytest

from app.domain import saves as sv
from tests.fakes import FIXTURES, load_content

C = load_content()
ENGINE = json.loads((FIXTURES / "engine_transitions.json").read_text(encoding="utf-8"))[
    "transitions"
]
STRESS = json.loads((FIXTURES / "engine_transitions_stress.json").read_text(encoding="utf-8"))[
    "transitions"
]
QUOTES = json.loads((FIXTURES / "engine_quotes.json").read_text(encoding="utf-8"))["quotes"]
SID = "00000000-0000-4000-8000-000000000001"
SPEC = {
    "size": "small",
    "genre": "word-processor",
    "topic": "finance",
    "platforms": ["windows"],
    "features": ["search"],
    "model": "paid",
    "sequel_of": None,
}


def xp(level: int) -> int:
    """The XP of a studio at this level."""
    return sv.xp_for(C, level)


def start(**changes) -> dict:
    s = sv.new_save(SID, 7, C)
    s.update(changes)
    s.setdefault("paid_month", 0)
    if "paid_month" not in changes:
        s["paid_month"] = sv.month_index(C, s["day"])
    return s


def hiring(**changes) -> dict:
    """A new game past the hand-coded opening: it has delivered the contracts that open
    hiring (saves.py `HIRE_AFTER_CONTRACTS`)."""
    s = start(**changes)
    s["stats"]["contracts_done"] = max(s["stats"]["contracts_done"], sv.HIRE_AFTER_CONTRACTS)
    return s


def salaries(staff: dict) -> float:
    # Staff in a role catalog deleted draw no salary.
    return sum(
        n * (sv._find(C["roles"], rid) or {"salary": 0})["salary"] for rid, n in staff.items()
    )


def later(prev: dict, seconds: float = 10, **changes) -> dict:
    """`prev` after `seconds` of the game running, nothing else happening (but payday:
    `prev`'s team is paid for every month that starts; `cash` in `changes` wins)."""
    nxt = copy.deepcopy(prev)
    nxt["day"] = changes.get("day", prev["day"] + seconds / C["balance"]["seconds_per_day"])
    nxt["paid_month"] = sv.month_index(C, nxt["day"])
    nxt["cash"] -= (nxt["paid_month"] - prev["paid_month"]) * salaries(prev["staff"])
    nxt.update(changes)
    return nxt


def check(prev: dict, nxt: dict, seconds: float = 10) -> list[str]:
    return sv.validate_transition(prev, nxt, seconds, C)


def rejected(prev: dict, nxt: dict, seconds: float = 10, mentions: str = "") -> list[str]:
    problems = check(prev, nxt, seconds)
    assert problems, "expected the save to be rejected"
    assert any(mentions in p for p in problems), problems
    return problems


def offer(oid: str = "o1", loc: float = 200, payout: float = 500, tier: str = "small") -> dict:
    return {
        "id": oid,
        "template": "bakery-landing",
        "tier": tier,
        "title": "Landing page",
        "client": "A bakery",
        "loc": loc,
        "bugs": 1,
        "payout": payout,
        "offered_day": 0,
        "expires_day": 30,
        "deadline_days": 45,
    }


def contract(pid: str, o: dict, done: float = 0, day: float = 0) -> dict:
    return {
        "id": pid,
        "kind": "contract",
        "name": o["title"],
        "loc": o["loc"],
        "done": done,
        "bugs": 1,
        "fixed": 0,
        "start_day": day,
        "locked_until": 0,
        "contract": {"offer": o, "deadline_day": day + o["deadline_days"]},
        "app": None,
    }


def app_project(pid: str, loc: float, done: float = 0, spec: dict = SPEC) -> dict:
    return {
        "id": pid,
        "kind": "app",
        "name": "Typo",
        "loc": loc,
        "done": done,
        "bugs": 2,
        "fixed": 0,
        "start_day": 0,
        "locked_until": 0,
        "contract": None,
        "app": copy.deepcopy(spec),
    }


def published(aid: str, day: float, lifetime: float, spec: dict = SPEC, **changes) -> dict:
    app = {
        "id": aid,
        "name": "Typo",
        "spec": copy.deepcopy(spec),
        "launch_day": day,
        "lifespan_days": 120,
        "lifetime": lifetime,
        "appeal": 1,
        "review": 5,
        "open_bugs": 0,
        "earned": lifetime * C["balance"]["paid_launch_share"],
        "rate": 0,
        "breakdown": {},
        "rivals_seen": [],
    }
    app.update(changes)
    return app


def legit_lifetime(day: float, spec: dict = SPEC) -> float:
    return 0.5 * sv.lifetime_upper(C, spec, day, sv.Effects(), False)


# ---------------------------------------------------------------- new game and formulas


def test_new_save_is_the_engines_new_game():
    engine_start = ENGINE[0]["prev"]  # newGame(id, 99, content), news left out
    mine = sv.new_save(engine_start["id"], 99, C)
    assert mine["news"] == [{"day": 0, "tone": "info", "text": sv.WELCOME}]
    assert {**mine, "news": []} == engine_start


def test_new_save_keeps_the_seed_32_bit():
    assert sv.new_save(SID, 2**32 + 5, C)["seed"] == 5
    assert sv.new_save(SID, -1, C)["seed"] == 2**32 - 1


def test_a_new_save_is_well_formed_and_may_follow_itself():
    s = start()
    assert sv.shape_problems(s) == []
    assert check(s, copy.deepcopy(s), 0) == []


def test_js_round_rounds_halves_up():
    assert (sv.js_round(2.5), sv.js_round(3.5), sv.js_round(-2.5)) == (3, 4, -2)


def test_prices_and_levels():
    intern = next(r for r in C["roles"] if r["id"] == "intern")
    assert [sv.hire_price(C, intern, n) for n in range(3)] == [400, 448, 502]
    assert sv.xp_for(C, 1) == 0
    assert sv.level_of(C, 0) == 1
    assert sv.level_of(C, sv.xp_for(C, 4)) == 4
    assert sv.level_of(C, sv.xp_for(C, 4) - 1) == 3
    assert sv.level_of(C, 1e12) == C["balance"]["max_level"]
    assert sv.rnd_price(C, 10000, 7) == 10000
    assert sv.rnd_price(C, 10000, 10) == 9100  # 3 levels past 7: 9% off
    assert sv.rnd_price(C, 10000, 99) == 5000  # never more than half off


def test_calendar_and_rates():
    assert sv.year_at(C, 0) == 2000
    assert sv.year_at(C, 360) == 2001
    assert sv.rate_at(C, 0) == 2.5
    assert math.isclose(sv.rate_at(C, 360), 2.5 * 1.07)
    assert math.isclose(sv.base_loc(C, "small", 360), 2500 * 1.08)


def test_effects_and_output():
    e = sv.effects(C, ["mech-keyboard", "ergonomic-mouse", "design-patterns", "train-intern-10"])
    assert sv.loc_per_click(C, e) == (4 + 2) * 1.5
    assert math.isclose(
        sv.team_lps_upper(C, {"intern": 2}, {"intern": 1, "junior-dev": 1}, e),
        (2 * 3 * 1.25 + 8) * 1.1,
    )
    # click_team: each click also writes a share of the team's LOC/s.
    clicks = sv.effects(C, ["keyboard-shortcuts", "code-snippets"])
    assert math.isclose(sv.loc_per_click(C, clicks, 1000), 4 + 0.09 * 1000)
    assert sv.loc_per_click(C, clicks) == 4
    assert sv.effects(C, ["no-such-upgrade"]) == sv.Effects()


def test_people_without_a_desk_write_at_remote_output():
    e = sv.Effects()
    half = C["balance"]["remote_output"]
    i, j = (sv._find(C["roles"], rid)["lps"] for rid in ("intern", "junior-dev"))
    team = {"intern": 3, "junior-dev": 2}
    # No desks (the basement): everyone works from home.
    assert math.isclose(sv.team_lps_upper(C, team, {}, e, 0), (3 * i + 2 * j) * half)
    # 4 desks (the garage): both juniors (the better coders) and two interns get one.
    assert math.isclose(sv.team_lps_upper(C, team, {}, e, 4), 2 * j + 2 * i + i * half)
    # Training can make interns the best coders: then they get the desks first.
    trained = sv.Effects(role_mult={"intern": 10})
    assert math.isclose(sv.team_lps_upper(C, team, {}, trained, 4), 3 * 10 * i + j + j * half)
    assert sv.office_cap(sv.office_of(C, 2)) == 4 + 8


def test_saves_with_the_removed_qa_and_ai_debugger_roles_stay_valid():
    s = start(staff={"qa-tester": 2, "ai-debugger": 1, "intern": 1}, cash=10_000)
    assert check(s, later(s, staff={"qa-tester": 1, "ai-debugger": 1, "intern": 1})) == []


def test_loc_budget_counts_remote_staff_at_half_speed():
    # Three interns in the basement (no desks) write at remote_output; in the garage, at full.
    i = sv._find(C["roles"], "intern")["lps"]
    s = start(staff={"intern": 3}, cash=10_000)
    alone = sv.loc_budget(sv.Transition(start(), later(start()), 10, C))
    basement = sv.loc_budget(sv.Transition(s, later(s), 10, C))
    assert math.isclose(basement - alone, 10 * 3 * i * C["balance"]["remote_output"])
    g = start(staff={"intern": 3}, cash=10_000, office=2)
    garage = sv.loc_budget(sv.Transition(g, later(g), 10, C))
    assert math.isclose(garage - alone, 10 * 3 * i)


def test_market_curves():
    assert sv.curve_at([1, 2, 3, 4, 5, 6], 1990) == 1
    assert sv.curve_at([1, 2, 3, 4, 5, 6], 2002.5) == 1.5
    assert sv.curve_at([1, 2, 3, 4, 5, 6], 2100) == 6
    assert sv.points_at([], 2000) == 0
    assert sv.points_at([[2008, 0.2], [2010, 1]], 2007) == 0
    assert math.isclose(sv.points_at([[2008, 0.2], [2010, 1]], 2009), 0.6)
    assert sv.points_at([[2008, 0.2], [2010, 1]], 2020) == 1
    # Unlocked before release (the level gates it, not the date): reach as at release.
    at_release = sv.platform_reach(C, "ios", 2008.5, "spreadsheet")
    assert at_release > 0
    assert sv.platform_reach(C, "ios", 2005, "spreadsheet") == at_release
    assert sv.platform_reach(C, "windows-phone", 2019, "spreadsheet") == 0  # discontinued
    assert sv.curve_share("paid", 0) == 0 and sv.curve_share("ads", 1) == 1
    shares = [sv.curve_share(m, u) for m in sv.MODELS for u in (0.1, 0.5, 0.9)]
    assert all(0 < s < 1 for s in shares)


def test_paid_apps_sell_fast_and_earn_less_in_total():
    # Playtest 2026-11-28: "Paid Upfront is too OP" (apps.ts PAID_TAU and modelLifetime).
    assert sv.curve_share("paid", 0.1) > 0.75
    assert sv.curve_share("paid", 1 / 3) > 0.99
    paid_lifetime = C["balance"]["paid_lifetime"]
    assert 0 < paid_lifetime < 1
    day = 5 * 360

    def per_fit(c: dict, model: str) -> float:
        spec = {**SPEC, "model": model}
        bound = sv.lifetime_upper(c, spec, day, sv.Effects(), False)
        return bound / sv.model_fit(c, spec, sv.year_at(c, day))

    assert per_fit(C, "paid") / per_fit(C, "subscription") == pytest.approx(paid_lifetime)
    # Content from before catalog migration 0011 has no paid_lifetime: read as 1.
    old = {**C, "balance": {k: v for k, v in C["balance"].items() if k != "paid_lifetime"}}
    assert per_fit(old, "paid") / per_fit(old, "subscription") == pytest.approx(1)


def test_feature_code_pays_back():
    assert sv.code_value(C, {**SPEC, "features": []}) == 1
    loc = next(f["loc"] for f in C["features"] if f["id"] == "user-accounts")
    spec = {**SPEC, "features": ["user-accounts", "no-such-feature"]}
    assert sv.feature_loc(C, spec) == loc
    assert sv.code_value(C, spec) == pytest.approx(1 + sv.FEATURE_PAYBACK * loc)
    assert sv.FEATURE_PAYBACK > 1
    bad = {**SPEC, "genre": "video-game", "features": ["export-pdf"]}
    assert sv.feature_fit(C, "export-pdf", "video-game", SPEC["topic"]) == sv.FIT["bad"]
    assert sv.code_value(C, bad) == 1


def test_feature_and_model_fit():
    assert sv.feature_fit(C, "no-such-feature", "spreadsheet", "finance") == 0
    assert sv.feature_fit(C, "export-pdf", "spreadsheet", "finance") == 0.12
    assert sv.feature_fit(C, "export-pdf", "project-manager", "finance") == 0.06
    assert sv.feature_fit(C, "export-pdf", "social-media", "finance") == 0
    assert sv.feature_fit(C, "export-pdf", "video-game", "finance") == -0.08
    subs = {**SPEC, "model": "subscription"}
    base = sv.model_fit(C, subs, 2010)
    assert sv.model_fit(C, subs, 2001) == pytest.approx(base * 0.75)
    assert sv.model_fit(C, subs, 2013) == pytest.approx(base * 1.1)
    ads = {**SPEC, "model": "ads"}
    assert sv.model_fit(C, ads, 2001) == pytest.approx(sv.model_fit(C, ads, 2005) * 0.85)
    penalised = next(t["id"] for t in C["topics"] if t["ads_penalty"])
    free = next(t["id"] for t in C["topics"] if not t["ads_penalty"])
    plain = sv.model_fit(C, {**ads, "topic": free}, 2005)
    assert sv.model_fit(C, {**ads, "topic": penalised}, 2005) == pytest.approx(plain * 0.65)
    assert sv.review_of(C, 1, 0) == 5
    assert sv.review_of(C, 2, 1) == 7.1  # 5 + 2.5 - 0.4
    assert sv.review_of(C, 1e9, 0) == 10 and sv.review_of(C, 0, 0) == 1


# ---------------------------------------------------------------- real engine saves


@pytest.mark.parametrize("i", range(len(ENGINE)))
def test_every_recorded_engine_transition_is_accepted(i):
    t = ENGINE[i]
    assert sv.validate_transition(t["prev"], t["next"], t["elapsed"], C) == []


@pytest.mark.parametrize("i", range(len(STRESS)))
def test_every_recorded_stress_transition_is_accepted(i):
    t = STRESS[i]
    assert sv.validate_transition(t["prev"], t["next"], t["elapsed"], C) == []


def engine_with(pred) -> dict:
    """A recorded transition that has something worth cheating with."""
    t = next(t for t in ENGINE if pred(t["prev"], t["next"]))
    return copy.deepcopy(t)


def test_engine_cheat_inflated_app_lifetime():
    t = engine_with(lambda p, n: len(n["apps"]) > len(p["apps"]))
    new = next(a for a in t["next"]["apps"] if a["id"] not in {x["id"] for x in t["prev"]["apps"]})
    new["lifetime"] *= 100
    problems = sv.validate_transition(t["prev"], t["next"], t["elapsed"], C)
    assert any("lifetime revenue" in p for p in problems), problems


def test_engine_cheat_earned_going_down():
    t = engine_with(lambda p, n: any(a["earned"] > 0 for a in p["apps"]))
    app = next(a for a in t["next"]["apps"] if a["earned"] > 0)
    app["earned"] = 0
    problems = sv.validate_transition(t["prev"], t["next"], t["elapsed"], C)
    assert any("earned went down" in p for p in problems), problems


def test_engine_cheat_free_cash_and_xp_after_a_long_absence():
    t = copy.deepcopy(ENGINE[-1])  # 8 hours away, the team on strike part of it
    # The bound is loose here (30 clicks/s for 8 hours, the team without its strike, all
    # of it in contracts at the best rate: about $1.6e10), but it is a bound.
    t["next"]["cash"] += 1e11
    t["next"]["xp"] += 1e6
    problems = sv.validate_transition(t["prev"], t["next"], t["elapsed"], C)
    assert any(p.startswith("cash:") for p in problems)
    assert any(p.startswith("xp:") for p in problems)


# ---------------------------------------------------------------- identity, time, shape


def test_id_seed_and_serial_cannot_change():
    s = start(serial=5)
    assert rejected(s, later(s, id="00000000-0000-4000-8000-000000000002"), mentions="id:")
    assert rejected(s, later(s, seed=8), mentions="seed:")
    assert rejected(s, later(s, serial=4), mentions="serial:")


def test_time_travel_is_rejected():
    s = start(day=100)
    assert check(s, later(s, 10)) == []
    assert rejected(s, later(s, day=99), mentions="day: went back")
    assert rejected(s, later(s, day=200), 10, mentions="days passed")
    # 125% of real time plus 2 days is fine.
    assert check(s, later(s, day=100 + 3600 / 2 * 1.25 + 2), 3600) == []


@pytest.mark.parametrize(
    ("change", "mentions"),
    [
        ({"cash": "lots"}, "save.cash must be a number"),
        ({"cash": float("nan")}, "save.cash must be a number"),
        ({"cash": True}, "save.cash must be a number"),
        ({"version": 2}, "save.version must be 3"),
        ({"office": 1.5}, "save.office must be a whole number"),
        ({"upgrades": [1]}, "save.upgrades must be a list of strings"),
        ({"staff": {"intern": -1}}, "save.staff.intern"),
        ({"stats": {}}, "save.stats.clicks"),
        ({"day": -1}, "save.day must be >= 0"),
        ({"bank": -5}, "save.bank must be >= 0"),
        ({"offers": [{**offer(), "tier": "huge"}]}, "tier must be one of"),
        ({"offers": [offer(), offer()]}, "has the id o1 twice"),
        ({"projects": [{"id": "p1"}]}, "save.projects[0].kind"),
        ({"projects": [{**app_project("p1", 3000), "kind": "game"}]}, "kind must be"),
        ({"projects": [{**app_project("p1", 3000), "app": None}]}, "app must be an object"),
        ({"projects": [{**contract("p1", offer()), "contract": {}}]}, "contract.offer"),
        ({"projects": [{**app_project("p1", 3000), "priority": 4}]}, "priority must be"),
        ({"projects": [{**app_project("p1", 3000), "priority": 1.5}]}, "priority must be"),
        ({"projects": [{**app_project("p1", 3000), "priority": "high"}]}, "priority must be"),
        ({"bug_duty": 0.3}, "save.bug_duty must be one of"),
        ({"bug_duty": 2}, "save.bug_duty must be one of"),
        ({"bug_duty": True}, "save.bug_duty must be one of"),
        ({"bug_duty": "all"}, "save.bug_duty must be one of"),
        ({"apps": [{**published("a1", 0, 1), "spec": {**SPEC, "model": "free"}}]}, "model"),
        ({"apps": [{"id": "a1"}]}, "save.apps[0].name"),
    ],
)
def test_malformed_saves_are_rejected(change, mentions):
    s = start()
    assert rejected(s, later(s, **change), mentions=mentions)


@pytest.mark.parametrize("level", [0, 1, 2, 3, None])
def test_a_project_priority_is_optional_and_0_to_3(level):
    p = app_project("p1", 3000)
    if level is not None:
        p["priority"] = level
    assert sv.shape_problems(later(start(), projects=[p])) == []


@pytest.mark.parametrize("duty", [0, 0.25, 0.5, 0.75, 1, None])
def test_bug_duty_is_optional_and_one_of_five_levels(duty):
    # Playtest 2026-11-28: "set employees to only fix bugs" (rules.ts BUG_DUTY_LEVELS).
    s = start()
    nxt = later(s, bug_duty=duty) if duty is not None else later(s)
    if duty is None:
        nxt.pop("bug_duty", None)
    assert sv.shape_problems(nxt) == []
    assert check(s, nxt) == []


def test_a_save_that_is_not_an_object_is_rejected():
    assert sv.validate_transition(start(), [], 10, C) == ["save must be an object"]
    missing = start()
    del missing["stats"]
    assert "save.stats must be an object" in check(start(), missing)


# ---------------------------------------------------------------- purchases


def test_hiring_opens_after_contracts_delivered_by_hand():
    s = start(cash=1e9)
    for done in range(sv.HIRE_AFTER_CONTRACTS):
        s["stats"]["contracts_done"] = done
        assert rejected(s, later(s, staff={"intern": 1}), mentions="hiring opens after 3")
    # Delivering the third contract and hiring within the same autosave is fine.
    s["stats"]["contracts_done"] = sv.HIRE_AFTER_CONTRACTS - 1
    o = offer("o1", 200, 500)
    s.update(serial=2, offers=[o])
    nxt = later(s, offers=[], cash=1e9 + 500 - 400, staff={"intern": 1}, xp=10, bank=-200)
    nxt["bank"] = 0
    nxt["stats"]["contracts_done"] = sv.HIRE_AFTER_CONTRACTS
    assert not [p for p in check(s, nxt) if p.startswith("staff:")]
    # A team hired before the gate existed stays; it just can't grow until then.
    old = start(staff={"intern": 2})
    assert check(old, later(old)) == []
    assert rejected(old, later(old, staff={"intern": 3}), mentions="hiring opens after 3")


def test_hiring_is_paid():
    s = hiring()
    assert check(s, later(s, cash=2000 - 400, staff={"intern": 1})) == []
    assert check(s, later(s, cash=2000 - 400 - 448, staff={"intern": 2})) == []
    assert rejected(s, later(s, staff={"intern": 1}), mentions="cash:")


def test_hiring_is_gated():
    s = hiring(cash=1e9)
    assert rejected(s, later(s, staff={"dev-farm": 1}), mentions="studio level 6")
    # 1 Jan 2000 at level 6: a role from 2004 can be hired, the date is no gate.
    s6 = hiring(cash=1e9, xp=xp(6), office=3)
    role = {r["id"]: r for r in C["roles"]}
    hired = later(s6, cash=1e9 - sv.hire_price(C, role["dev-farm"], 0), staff={"dev-farm": 1})
    assert check(s6, hired) == []
    assert rejected(s, later(s, staff={"senior-dev": 1}), mentions="studio level 3")
    assert rejected(s, later(s, staff={"qa-tester": 1}), mentions="no role called qa-tester")
    assert rejected(s, later(s, staff={"mike": 1}), mentions="achievement:the-last-commit")
    assert rejected(s, later(s, staff={"intern": 4}), mentions="don't fit")
    assert rejected(s, later(s, staff={"wizard": 1}), mentions="no role called wizard")
    rich = hiring(cash=1e9, day=48 * 360, xp=1e9, achievements=["the-last-commit"], office=5)
    assert rejected(rich, later(rich, staff={"singularity": 2}), mentions="at most 1")
    assert check(rich, later(rich, cash=1e9 - 1, staff={"mike": 1})) == []


def test_letting_people_go_is_free():
    s = start(staff={"intern": 2})
    assert check(s, later(s, staff={"intern": 1})) == []


def test_upgrades_are_paid_and_gated():
    s = start(cash=100000)
    assert check(s, later(s, cash=100000 - 300, upgrades=["mech-keyboard"])) == []
    assert rejected(s, later(s, upgrades=["mech-keyboard"]), mentions="cash:")
    assert rejected(s, later(s, upgrades=["fiber-internet"]), mentions="studio level 4")
    assert rejected(s, later(s, upgrades=["qa-automation"]), mentions="studio level 4")
    s = start(cash=100000, xp=xp(6))
    # Ultrawide is from 2012 but only needs level 6: on sale in 2000, just too dear here.
    problems = check(s, later(s, upgrades=["ultrawide"]))
    assert problems and all("before" not in p and "level" not in p for p in problems), problems
    assert rejected(s, later(s, upgrades=["qa-speed-1"]), mentions="needs qa-automation")
    assert rejected(s, later(s, upgrades=["train-intern-10"]), mentions="needs 4 intern")
    assert rejected(s, later(s, upgrades=["warp-drive"]), mentions="no upgrade called")
    owned = start(upgrades=["mech-keyboard"])
    assert rejected(owned, later(owned, upgrades=[]), mentions="was taken away")
    assert rejected(
        owned, later(owned, upgrades=["mech-keyboard", "mech-keyboard"]), mentions="twice"
    )


def test_rnd_upgrades_cost_less_at_high_levels():
    s = start(cash=100000, xp=sv.xp_for(C, 10))
    price = sv.rnd_price(C, 20000, 10)
    assert check(s, later(s, cash=100000 - price, upgrades=["qa-automation"])) == []
    assert rejected(s, later(s, cash=100000 - price + 50, upgrades=["qa-automation"]))


def test_whole_categories_open_at_their_system_level():
    # Design Patterns has no level of its own above DevOps': DevOps opens at level 5.
    s = start(cash=100000, xp=xp(4))
    nxt = later(s, cash=100000 - 12000, upgrades=["design-patterns"])
    assert rejected(s, nxt, mentions="design-patterns needs studio level 5")
    s5 = start(cash=100000, xp=xp(5))
    assert check(s5, later(s5, cash=100000 - 12000, upgrades=["design-patterns"])) == []
    old = copy.deepcopy(C)
    del old["balance"]["system_levels"]  # content from before levels: everything open
    assert sv.system_level(old, "devops") == 1
    assert sv.system_level(C, None) == 1


def test_training_needs_the_team_at_some_point():
    s = start(cash=1e6, staff={"intern": 10}, office=2, xp=xp(6))
    assert check(s, later(s, cash=1e6 - 12000, upgrades=["train-intern-10"])) == []


def test_unlocks_are_paid_and_gated():
    low = start(cash=100000)
    nxt = later(low, cash=100000 - 5000, unlocked=["platform:mac"])
    assert rejected(low, nxt, mentions="platform:mac needs studio level 3")
    nxt = later(low, cash=100000 - 50000, unlocked=["platform:android"], day=10 * 360)
    assert rejected(low, nxt, mentions="platform:android needs studio level 5")
    s = start(cash=100000, xp=xp(5))
    assert check(s, later(s, cash=100000 - 5000, unlocked=["platform:mac"])) == []
    assert rejected(s, later(s, unlocked=["platform:mac"]), mentions="cash:")
    assert check(s, later(s, cash=100000 - 60000, unlocked=["platform:ios"])) == []
    assert rejected(s, later(s, unlocked=["platform:windows"]), mentions="free from the start")
    assert rejected(s, later(s, unlocked=["platform:psp"]), mentions="nothing called")
    assert rejected(s, later(s, unlocked=["gadget:x"]), mentions="nothing called")
    late = start(cash=1e6, day=19 * 360, xp=xp(5))
    nxt = later(late, cash=1e6 - 20000, unlocked=["platform:windows-phone"])
    assert rejected(late, nxt, mentions="discontinued")


def test_research_is_paid_and_needs_level_4():
    s = start(cash=100000, xp=sv.xp_for(C, 4))
    assert check(s, later(s, cash=100000 - 2500, researched=["spreadsheet"])) == []
    assert rejected(s, later(s, researched=["spreadsheet"]), mentions="cash:")
    assert rejected(s, later(s, researched=["chess"]), mentions="no genre called")
    low = start(cash=100000)
    assert rejected(low, later(low, cash=97500, researched=["spreadsheet"]), mentions="level 4")


def test_moving_office_is_paid_and_gated():
    low = start(cash=100000)
    assert rejected(low, later(low, cash=100000 - 8000, office=2), mentions="studio level 2")
    s = start(cash=100000, xp=xp(5))
    assert check(s, later(s, cash=100000 - 8000, office=2)) == []
    assert rejected(s, later(s, office=2), mentions="cash:")
    # Coworking (2001.5 in history) opens at level 5, so the move is fine in January 2000.
    assert check(s, later(s, cash=100000 - 88000, office=3)) == []
    assert rejected(s, later(s, office=9), mentions="no office 9")
    moved = start(office=2)
    assert rejected(moved, later(moved, office=1), mentions="smaller office")


# ---------------------------------------------------------------- achievements and stats


def test_achievements_need_their_stats():
    s = start()
    assert rejected(s, later(s, achievements=["hello-world"]), mentions="isn't earned")
    assert rejected(s, later(s, achievements=["high-score"]), mentions="no achievement")
    survived = start(day=3 * 360)
    assert check(survived, later(survived, achievements=["survived-crash"])) == []


def test_recurring_revenue_pays_10000_once():
    day = 12 * 360
    subs = {**SPEC, "model": "subscription"}
    app = published("a1", day - 100, 1e6, subs, earned=40000, lifespan_days=400)
    s = start(day=day, apps=[app])
    s["stats"]["subscription_earned"] = 40000
    nxt = later(s, 10, cash=2000 + 15000 + 10000, achievements=["recurring-revenue"])
    nxt["apps"][0]["earned"] = 55000
    nxt["stats"]["subscription_earned"] = 55000
    assert check(s, nxt) == []
    nxt["cash"] += 1000
    assert rejected(s, nxt, mentions="cash:")


def test_stats_that_grant_achievements_cant_be_inflated():
    s = start()
    nxt = later(s, achievements=["recurring-revenue"], cash=12000)
    nxt["stats"]["subscription_earned"] = 60000
    assert rejected(s, nxt, mentions="stats.subscription_earned")
    for key, mentions in (
        ("apps_shipped", "stats.apps_shipped"),
        ("contracts_done", "stats.contracts_done"),
        ("best_review", "stats.best_review"),
    ):
        nxt = later(s)
        nxt["stats"][key] = 10
        assert rejected(s, nxt, mentions=mentions)


# ---------------------------------------------------------------- contracts


def test_a_new_offer_pays_at_most_the_going_rate():
    s = start()
    assert check(s, later(s, serial=2, offers=[offer("o1", 200, 500)])) == []
    assert rejected(s, later(s, serial=2, offers=[offer("o1", 200, 5000)]), mentions="pays")
    assert rejected(s, later(s, offers=[offer("o1")]), mentions="isn't a new offer id")
    big = offer("o1", 30000, 30000 * 2.5 * 1.5, "large")
    assert rejected(s, later(s, serial=2, offers=[big]), mentions="studio level 7")
    assert rejected(s, later(s, serial=2, offers=[offer("o1", 0, 0)]), mentions="loc > 0")


def test_an_offer_keeps_its_terms():
    s = start(serial=2, offers=[offer()])
    assert rejected(s, later(s, offers=[offer(payout=499)]), mentions="changed its terms")


def test_accepting_and_delivering_a_contract():
    o = offer()
    s = start(serial=2, offers=[o])
    accepted = later(s, serial=3, offers=[], projects=[contract("p2", o, done=120)], focus="p2")
    assert check(s, accepted) == []
    done = later(accepted, projects=[contract("p2", o, done=200)])
    delivered = later(done, projects=[], focus=None, cash=2500, xp=10)
    delivered["stats"]["contracts_done"] = 1
    delivered["achievements"] = ["hello-world"]
    assert check(done, delivered) == []
    assert rejected(done, {**delivered, "cash": 3000}, mentions="cash:")
    assert rejected(done, {**delivered, "xp": 1000}, mentions="xp:")


def test_a_contract_accepted_and_delivered_between_two_saves():
    o = offer()
    s = start(serial=2, offers=[o])
    assert check(s, later(s, serial=3, offers=[], cash=2500, xp=10)) == []


def test_a_cancelled_contract_pays_nothing():
    o = offer("o1", 100000, 250000, "small")
    s = start(serial=3, projects=[contract("p2", o)])
    assert rejected(s, later(s, projects=[], cash=252000), mentions="cash:")


def test_contracts_never_seen_by_the_server_pay_at_most_the_going_rate():
    s = start()
    budget = sv.loc_budget(sv.Transition(s, later(s), 10, C))
    assert check(s, later(s, serial=3, cash=2000 + budget * 2.5, xp=10)) == []
    assert rejected(s, later(s, serial=3, cash=2000 + budget * 2.5 * 1.6), mentions="cash:")
    assert rejected(s, later(s, serial=1, cash=2100), mentions="cash:")  # no serials used


def test_a_contract_project_keeps_its_terms_and_its_code():
    o = offer()
    s = start(serial=3, projects=[contract("p2", o, done=100)])
    worse = later(s, projects=[contract("p2", {**o, "payout": 900}, done=100)])
    assert rejected(s, worse, mentions="changed its size, kind or terms")
    assert rejected(s, later(s, projects=[contract("p2", o, done=50)]), mentions="lost written")
    assert rejected(s, later(s, projects=[contract("p2", o, done=500)]), mentions="outside 0..loc")


def test_a_new_contract_project_needs_a_real_offer():
    o = offer()
    s = start(serial=2, offers=[o])
    changed = later(s, serial=3, offers=[], projects=[contract("p2", {**o, "payout": 600})])
    assert rejected(s, changed, mentions="changed the terms of o1")
    unseen = later(s, serial=4, projects=[contract("p3", offer("o2", 200, 50000))])
    assert rejected(s, unseen, mentions="pays")
    shrunk = later(s, serial=3, offers=[], projects=[{**contract("p2", o), "loc": 10}])
    assert rejected(s, shrunk, mentions="the offer's loc")
    reused = later(s, serial=3, offers=[], projects=[contract("p1", o)])
    assert rejected(s, reused, mentions="isn't a new project id")
    early = later(s, serial=3, offers=[], projects=[contract("p2", o, day=-50)])
    assert rejected(s, early, mentions="starts outside")


# ---------------------------------------------------------------- LOC


def test_loc_flood_is_rejected():
    s = start()
    # 30 clicks/s × 4 LOC × (10 s + 5 s slack) = 1800 LOC.
    assert check(s, later(s, bank=1700)) == []
    assert rejected(s, later(s, bank=1e6), mentions="loc:")
    team = hiring(staff={"intern": 3})
    # 3 interns at 3 LOC/s, from home (the basement has no desks), plus clicks.
    most = 3 * 3 * 100 * C["balance"]["remote_output"] + 30 * 4 * 105
    assert check(team, later(team, 100, bank=most), 100) == []
    # Plus a junior dev (8 LOC/s) swapped in for an intern (3) all along: the office is full.
    # Hired and let go between saves, they are counted at full speed (an upper bound).
    most += (8 - 3) * 100
    assert check(team, later(team, 100, bank=most), 100) == []
    assert rejected(team, later(team, 100, bank=most + 10), 100, mentions="loc:")
    # With keyboard-shortcuts (click_team 0.04) each of the 30 clicks/s also writes 4% of
    # the team's 9 LOC/s (in the Garage, so all three have desks).
    typist = start(staff={"intern": 3}, upgrades=["keyboard-shortcuts"], office=2)
    most = 3 * 3 * 100 + 30 * (4 + 0.04 * 9) * 105
    assert sv.loc_budget(sv.Transition(typist, later(typist, 100), 100, C)) == pytest.approx(most)
    assert check(typist, later(typist, 100, bank=most - 1), 100) == []


def test_clicks_need_the_calendar_or_a_short_pause():
    s = start()
    # 8 h since the last save, but the calendar didn't move (tab closed): at most
    # 10 min of paused clicking.
    idle = later(s, 0, bank=30 * 4 * (sv.PAUSED_CLICK_SECONDS + 5))
    assert check(s, idle, 8 * 3600) == []
    flood = later(s, 0, bank=30 * 4 * (sv.PAUSED_CLICK_SECONDS + 5) + 100)
    assert rejected(s, flood, 8 * 3600, mentions="loc:")


def test_project_progress_counts_as_written_code():
    o = offer("o1", 100000, 250000)
    s = start(serial=3, projects=[contract("p2", o)])
    assert rejected(s, later(s, projects=[contract("p2", o, done=50000)]), mentions="loc:")


# ---------------------------------------------------------------- apps


def test_starting_an_app():
    assert rejected(
        start(serial=2),
        later(start(serial=2), serial=3, projects=[app_project("p2", 10)]),
        mentions="small apps need studio level 2",
    )
    s = start(serial=2, xp=xp(2))
    loc = sv.js_round(sv.base_loc(C, "small", 0) * 1.05)
    assert check(s, later(s, serial=3, projects=[app_project("p2", loc)])) == []
    small = later(s, serial=3, projects=[app_project("p2", 10)])
    assert rejected(s, small, mentions=f"has 10 LOC, but that app needs {loc}")
    big = later(s, serial=3, projects=[app_project("p2", loc + 2)])
    assert rejected(s, big, mentions="that app needs")
    locked = later(
        s, serial=3, projects=[app_project("p2", loc, spec={**SPEC, "genre": "dating-app"})]
    )
    assert rejected(s, locked, mentions="genre dating-app isn't available")


# Playtest 2026-11-28 (#150): "I developed apps way too fast but they didn't earn a lot".
def test_an_app_grows_with_the_studio_up_to_what_it_could_write():
    s = start(serial=2, xp=xp(6), office=3, staff={"senior-dev": 13}, cash=1e7)
    lo, hi = sv.app_base_range(sv.Transition(s, later(s), 10, C), "small", 0, 0)
    assert lo == sv.base_loc(C, "small", 0)
    assert hi > lo  # 13 seniors write more in a minute than a small app's fixed size

    def started(base: float, loc: float | None = None) -> dict:
        loc = sv.app_loc(C, SPEC, 0, base=base) if loc is None else loc
        return later(s, serial=3, projects=[{**app_project("p2", loc), "base_loc": base}])

    assert check(s, started(lo)) == []
    assert check(s, started(hi)) == []
    assert rejected(s, started(hi * 1.01), mentions="has a base of")
    assert rejected(s, started(lo * 0.9), mentions="has a base of")
    # The project's LOC follows its base.
    assert rejected(s, started(hi, loc=sv.app_loc(C, SPEC, 0)), mentions="that app needs")
    # Once started, the base is fixed.
    p = {**app_project("p2", sv.app_loc(C, SPEC, 0, base=hi)), "base_loc": hi}
    going = start(serial=3, xp=xp(6), office=3, staff={"senior-dev": 13}, cash=1e7, projects=[p])
    grew = later(going, projects=[{**p, "base_loc": hi * 2}])
    assert rejected(going, grew, mentions="changed its size")


@pytest.mark.parametrize("base", [0, -5, "big", True])
def test_a_base_loc_is_a_positive_number(base):
    p = {**app_project("p2", 3000), "base_loc": base}
    assert rejected(start(), later(start(), projects=[p]), mentions="base_loc must be")


def test_a_published_app_earns_on_its_projects_base():
    base = 3 * sv.base_loc(C, "small", 0)
    s0, _ = publish_transition(base=base)
    day = s0["day"] + 5  # publish_transition's launch day
    upper = sv.lifetime_upper(C, SPEC, day, sv.Effects(), False, 0, base)
    fixed = sv.lifetime_upper(C, SPEC, day, sv.Effects(), False)
    assert upper == pytest.approx(fixed * base / sv.base_loc(C, "small", day))
    # About three times the fixed size's best: fine on its project's base, not without it.
    rich = 0.9 * upper
    s, nxt = publish_transition(lifetime=rich, base=base, base_loc=base)
    assert check(s, nxt) == []
    s, nxt = publish_transition(lifetime=rich, base=base)
    assert rejected(s, nxt, mentions="lifetime revenue")
    s, nxt = publish_transition(lifetime=rich, base=base, base_loc=2 * base)
    assert rejected(s, nxt, mentions="its project had")
    # A project from before base_loc ships on the fixed size for the launch year.
    s, nxt = publish_transition(base_loc=sv.base_loc(C, "small", 5))
    assert check(s, nxt) == []
    s, nxt = publish_transition(base_loc=base)
    assert rejected(s, nxt, mentions="an older project ships on")


@pytest.mark.parametrize(
    ("change", "mentions"),
    [
        ({"size": "large"}, "need studio level 6"),
        ({"platforms": []}, "one or more different platforms"),
        ({"platforms": ["windows", "windows"]}, "one or more different platforms"),
        ({"features": ["search", "search"]}, "different features"),
        ({"features": ["search", "export-pdf", "user-accounts"]}, "different features"),
        ({"sequel_of": "a9"}, "same genre and topic"),
        ({"topic": "dragons"}, "topic dragons isn't available"),
    ],
)
def test_app_specs_follow_the_rules(change, mentions):
    s = start(serial=2)
    project = app_project("p2", 5000, spec={**SPEC, **change})
    assert rejected(s, later(s, serial=3, projects=[project]), mentions=mentions)


def test_a_platform_that_only_takes_some_genres():
    platform = next((p for p in C["platforms"] if p["genres"]), None)
    if platform is None:
        pytest.skip("no platform limits its genres in the default content")
    other = next(g["id"] for g in C["genres"] if g["id"] not in platform["genres"])
    s = start(
        serial=2, day=360 * (platform["year"] - 2000), unlocked=[f"platform:{platform['id']}"]
    )
    spec = {**SPEC, "genre": other, "platforms": [platform["id"]]}
    nxt = later(s, serial=3, projects=[app_project("p2", 1e6, spec=spec)])
    assert rejected(s, nxt, mentions="doesn't take")


def publish_transition(
    lifetime: float | None = None, done: float = 2625, base: float | None = None, **app_changes
):
    """A small app project shipped between the saves; `base` gives the project a grown
    base size (apps.ts `appBase`), fully written."""
    loc = 2625
    project = app_project("p2", loc, done)
    if base is not None:
        loc = sv.app_loc(C, SPEC, 0, base=base)
        project = {**app_project("p2", loc, loc), "base_loc": base}
    s = start(serial=3, projects=[project], focus="p2")
    day = s["day"] + 5
    lifetime = legit_lifetime(day) if lifetime is None else lifetime
    app = published("a3", day, lifetime, **app_changes)
    nxt = later(s, serial=4, projects=[], focus=None, apps=[app], researched=["word-processor"])
    nxt["cash"] += app["earned"]
    nxt["xp"] = 50
    nxt["known_pairs"] = ["word-processor:finance"]
    nxt["stats"].update(apps_shipped=1, best_review=5, earned=app["earned"])
    nxt["achievements"] = ["shipped-it"]
    return s, nxt


def test_publishing_an_app():
    s, nxt = publish_transition()
    assert check(s, nxt) == []


def test_publishing_needs_the_code_written():
    # 2625 LOC still to write, but 10 s of clicking writes at most 1800.
    s, nxt = publish_transition(done=0)
    assert rejected(s, nxt, mentions="loc:")
    s, nxt = publish_transition(done=1000)
    assert check(s, nxt) == []


def test_inflated_app_lifetime_is_rejected():
    s, nxt = publish_transition(lifetime=legit_lifetime(5) * 10)
    assert rejected(s, nxt, mentions="lifetime revenue")


@pytest.mark.parametrize("days", [1, 10000])
def test_app_lifespan_stays_in_range(days):
    s, nxt = publish_transition(lifespan_days=days)
    assert rejected(s, nxt, mentions="lifespan")


def test_an_app_earning_its_whole_lifetime_at_once_is_rejected():
    s, nxt = publish_transition()
    app = nxt["apps"][0]
    nxt["cash"] += app["lifetime"] * 2
    app["earned"] += app["lifetime"] * 2
    assert rejected(s, nxt, mentions="earned")


def test_published_apps_keep_their_launch_numbers():
    s, nxt = publish_transition()
    after = later(nxt)
    after["apps"][0]["lifetime"] *= 2
    assert rejected(nxt, after, mentions="changed what was fixed")
    gone = later(nxt, apps=[])
    assert rejected(nxt, gone, mentions="disappeared")


def test_an_app_started_and_published_between_two_saves():
    s = start(serial=2, staff={"intern": 1}, xp=sv.xp_for(C, 2))
    day = 2000
    lifetime = legit_lifetime(day)
    app = published("a3", day, lifetime)
    nxt = later(s, day=day, serial=4, apps=[app], xp=sv.xp_for(C, 2) + 50)
    nxt["cash"] += app["earned"]
    nxt["stats"].update(apps_shipped=1, best_review=5)
    assert check(s, nxt, 4000) == []
    bad = copy.deepcopy(nxt)
    bad["apps"][0]["spec"]["genre"] = "dating-app"
    assert rejected(s, bad, 4000, mentions="isn't available")
    reused = copy.deepcopy(nxt)
    reused["apps"][0]["id"] = "a1"
    assert rejected(s, reused, 4000, mentions="isn't a new app id")
    outside = copy.deepcopy(nxt)
    outside["apps"][0]["launch_day"] = day + 50
    assert rejected(s, outside, 4000, mentions="launched outside")


def test_an_app_whose_genre_left_the_content_is_rejected():
    s, nxt = publish_transition()
    c = copy.deepcopy(C)
    c["genres"] = [g for g in c["genres"] if g["id"] != "word-processor"]
    problems = sv.validate_transition(s, nxt, 10, c)
    assert any("no genre called word-processor" in p for p in problems), problems


# ---------------------------------------------------------------- XP


def test_xp_flood_is_rejected():
    s = start()
    assert rejected(s, later(s, xp=5000), mentions="xp: grew")
    grown = start(xp=100)
    assert rejected(grown, later(grown, xp=50), mentions="xp: went down")


# ---------------------------------------------------------------- bounds vs the engine's quotes


@pytest.mark.parametrize("i", range(len(QUOTES)))
def test_app_bounds_are_never_below_the_engine(i):
    q = QUOTES[i]
    spec, day, bugs = q["spec"], q["day"], q["open_bugs"]
    e = sv.effects(C, q["upgrades"])
    killer = "killer-app" in q["achievements"]
    appeal = sv.appeal_upper(C, spec, day, killer, bugs)
    assert appeal >= q["appeal"] * (1 - 1e-9)
    assert sv.review_of(C, appeal, bugs) >= q["review"]
    assert sv.lifetime_upper(C, spec, day, e, killer, bugs) >= q["lifetime"] * (1 - 1e-9)
    assert sv.app_loc(C, spec, day, e.platform_loc) == q["loc"]


def test_the_engine_quotes_cover_the_hard_cases():
    """The fixture has the cases the old bound got wrong: ads and subscriptions in their
    early years, sequels, bugs, killer-app, many platforms and the platform LOC cap."""
    early_ads = [q for q in QUOTES if q["spec"]["model"] == "ads" and q["day"] < 4 * 360]
    early_subs = [q for q in QUOTES if q["spec"]["model"] == "subscription" and q["day"] < 8 * 360]
    assert len(early_ads) >= 20 and len(early_subs) >= 20
    assert sum(1 for q in QUOTES if q["spec"]["sequel_of"]) >= 20
    assert sum(1 for q in QUOTES if q["open_bugs"] > 0) >= 50
    assert sum(1 for q in QUOTES if "killer-app" in q["achievements"]) >= 50
    assert sum(1 for q in QUOTES if len(q["spec"]["platforms"]) >= 3) >= 50
    assert sum(1 for q in QUOTES if "containerization" in q["upgrades"]) >= 50
    assert {q["spec"]["size"] for q in QUOTES} == set(sv.TIERS)


def test_app_loc_follows_platforms_features_and_the_cap():
    spec = {**SPEC, "platforms": ["windows", "mac", "linux"], "features": ["search"]}
    plat = {p["id"]: p["loc"] for p in C["platforms"]}
    feat = next(f["loc"] for f in C["features"] if f["id"] == "search")
    base = sv.base_loc(C, "small", 0)
    assert sv.app_loc(C, spec, 0) == sv.js_round(base * (1 + plat["mac"] + plat["linux"] + feat))
    assert sv.app_loc(C, spec, 0, 0.1) == sv.js_round(base * (1 + 0.2 + feat))


# ---------------------------------------------------------------- content edits


def without(kind: str, item_id: str) -> dict:
    c = copy.deepcopy(C)
    c[kind] = [x for x in c[kind] if x["id"] != item_id]
    return c


def test_staff_of_a_role_the_content_dropped_can_stay_but_not_grow():
    c = without("roles", "intern")
    s = start(staff={"intern": 2})
    assert sv.validate_transition(s, later(s), 10, c) == []
    assert sv.validate_transition(s, later(s, staff={"intern": 1}), 10, c) == []
    problems = sv.validate_transition(s, later(s, staff={"intern": 3}), 10, c)
    assert any("no role called intern" in p for p in problems), problems


@pytest.mark.parametrize(
    ("kind", "item_id", "key", "entry"),
    [
        ("upgrades", "mech-keyboard", "upgrades", "mech-keyboard"),
        ("platforms", "mac", "unlocked", "platform:mac"),
        ("achievements", "hello-world", "achievements", "hello-world"),
        ("genres", "spreadsheet", "researched", "spreadsheet"),
    ],
)
def test_entries_the_content_dropped_may_stay_or_go(kind, item_id, key, entry):
    c = without(kind, item_id)
    s = start(**{key: [entry]})
    s["stats"]["contracts_done"] = 1
    assert sv.validate_transition(s, later(s), 10, c) == []
    assert sv.validate_transition(s, later(s, **{key: []}), 10, c) == []
    # With the content still having it, it can't be taken away.
    assert rejected(s, later(s, **{key: []}), mentions="was taken away")


# ---------------------------------------------------------------- hired and let go in between


def test_someone_hired_and_let_go_in_between_wrote_code_but_cost_their_hire():
    s = hiring(cash=5000, office=2)  # 12 desks, nobody hired
    clicks = 30 * 4 * 105
    junior = 8 * 100  # the best role at level 1 in 2000, for all 100 s
    assert check(s, later(s, 100, bank=clicks + junior), 100) == []
    assert rejected(s, later(s, 100, bank=clicks + junior + 10), 100, mentions="loc:")
    # That code could have gone into contracts, but the hire was paid: a contract
    # delivered between the saves pays at most its LOC at the going rate, minus 1,500.
    o = offer("o1", clicks + junior, (clicks + junior) * 2.5)
    s = hiring(cash=5000, office=2, serial=2, offers=[o])
    honest = later(s, 100, offers=[], cash=5000 + clicks * 2.5 + 10, xp=10)
    honest["stats"]["contracts_done"] += 1
    assert check(s, honest, 100) == []
    free = {**honest, "cash": 5000 + (clicks + junior) * 2.5}
    assert rejected(s, free, 100, mentions="cash:")
    paid = {**honest, "cash": 5000 + (clicks + junior) * 2.5 - 1500}
    assert check(s, paid, 100) == []


# ---------------------------------------------------------------- contracts never seen


def test_raising_the_serial_doesnt_buy_contracts_or_xp():
    s = start()
    # 10 s: at most 30 × 4 × 15 = 1800 LOC, so at most 12 small contracts of 150 LOC.
    budget = sv.loc_budget(sv.Transition(s, later(s), 10, C))
    assert math.floor((budget + 1) / 150) == 12
    nxt = later(s, serial=1000, xp=120)
    nxt["stats"]["contracts_done"] = 12
    nxt["achievements"] = ["hello-world"]
    assert check(s, nxt) == []
    # 125 XP is still level 2 (130 would open medium contracts and senior devs).
    assert rejected(s, {**nxt, "xp": 125}, mentions="xp: grew")
    more = copy.deepcopy(nxt)
    more["stats"]["contracts_done"] = 13
    assert rejected(s, more, mentions="stats.contracts_done")
    # Code the next save shows can't be spent on unseen contracts as well.
    assert rejected(s, later(s, serial=1000, xp=120, bank=1700), mentions="xp: grew")


def test_new_offers_are_at_least_their_tiers_floor():
    s = start(tutorial_offered=True)
    assert rejected(s, later(s, serial=2, offers=[offer("o1", 100, 250)]), mentions="at least 150")
    unseen = later(s, serial=3, projects=[contract("p2", offer("o1", 100, 250))], focus="p2")
    assert rejected(s, unseen, mentions="at least 150")


def test_only_one_tutorial_offer_may_be_under_the_floor():
    c = copy.deepcopy(C)
    c["balance"]["contracts"]["small"]["floor_loc"] = 300
    s = start()
    one = later(s, serial=2, offers=[offer("o1", 200, 500)], tutorial_offered=True)
    assert sv.validate_transition(s, one, 10, c) == []
    two = later(s, serial=3, offers=[offer("o1", 200, 500), offer("o2", 200, 500)])
    assert any("o2 has 200 LOC" in p for p in sv.validate_transition(s, two, 10, c))
    again = start(tutorial_offered=True)
    nxt = later(again, serial=2, offers=[offer("o1", 200, 500)])
    assert any("o1 has 200 LOC" in p for p in sv.validate_transition(again, nxt, 10, c))
    assert rejected(again, later(again, tutorial_offered=False), mentions="tutorial_offered")


# ---------------------------------------------------------------- salaries


def test_salaries_are_paid_every_month():
    s = start(staff={"intern": 2}, cash=10000, day=25)  # payday on day 30
    paid = later(s, 10)
    assert paid["paid_month"] == 1 and paid["cash"] == 10000 - 240
    assert check(s, paid) == []
    assert rejected(s, {**paid, "cash": 10000}, mentions="cash:")
    assert rejected(s, {**paid, "paid_month": 0}, mentions="paid_month: is 0")
    assert rejected(s, {**paid, "paid_month": 5}, mentions="paid_month: is 5")
    assert rejected(start(paid_month=3), later(start(paid_month=3)), mentions="can't go back")


def test_skipping_paydays_costs_at_least_a_rehire():
    s = start(staff={"intern": 2}, cash=10000, day=0)
    # 10 months: 1,200 per intern in salaries, or let go and hired back for at least 400.
    nxt = later(s, 600, cash=10000 - 2 * 400)
    assert nxt["paid_month"] == 13
    assert check(s, nxt, 600) == []
    assert rejected(s, {**nxt, "cash": 10000 - 2 * 400 + 10}, 600, mentions="cash:")


def test_whoever_was_let_go_isnt_charged():
    s = start(staff={"intern": 2}, cash=10000, day=25)
    assert check(s, later(s, 10, staff={"intern": 1}, cash=10000 - 120)) == []


# ---------------------------------------------------------------- new apps and bugs


def test_an_app_started_and_published_in_between_pays_its_real_loc():
    spec = {**SPEC, "platforms": ["windows", "mac", "linux"]}
    s = start(serial=2, unlocked=["platform:mac", "platform:linux"], xp=sv.xp_for(C, 2))
    app = published("a3", 5, legit_lifetime(5, spec), spec)
    nxt = later(s, serial=4, apps=[app], xp=sv.xp_for(C, 2) + 50, researched=["word-processor"])
    nxt["cash"] += app["earned"]
    nxt["known_pairs"] = ["word-processor:finance"]
    nxt["stats"].update(apps_shipped=1, best_review=5, clean_ships=1)
    nxt["achievements"] = ["shipped-it"]
    # Two more platforms make it far more than 10 s of clicking writes (1,800 LOC, plus
    # a junior dev hired and let go); a minute is enough.
    assert sv.app_loc(C, spec, 0) > 1800 + 60 + 100
    assert rejected(s, nxt, mentions="loc:")
    assert check(s, nxt, 60) == []


def test_a_new_apps_review_and_bugs_fit_its_spec():
    s, nxt = publish_transition()
    best = sv.review_of(C, sv.appeal_upper(C, SPEC, 5, False), 0)
    nxt["apps"][0]["review"] = best
    nxt["stats"]["best_review"] = best
    nxt["xp"] = sv.app_xp(C, "small", best)
    assert check(s, nxt) == []
    assert rejected(s, publish_transition(review=best + 0.1)[1], mentions="review")
    assert rejected(s, publish_transition(appeal=100)[1], mentions="appeal")
    assert rejected(s, publish_transition(open_bugs=-1)[1], mentions="open bugs")
    assert rejected(s, publish_transition(open_bugs=0.5)[1], mentions="open bugs")


def test_publishing_counts_exactly_one_app_and_at_most_one_clean_ship():
    s, nxt = publish_transition()
    for key, value, mentions in (
        ("apps_shipped", 0, "stats.apps_shipped"),
        ("apps_shipped", 2, "stats.apps_shipped"),
        ("clean_ships", 2, "stats.clean_ships"),
    ):
        bad = copy.deepcopy(nxt)
        bad["stats"][key] = value
        assert rejected(s, bad, mentions=mentions)
    nxt["stats"]["clean_ships"] = 1
    assert check(s, nxt) == []
    buggy = publish_transition(open_bugs=1)[1]
    buggy["stats"]["clean_ships"] = 1
    assert rejected(s, buggy, mentions="stats.clean_ships")


def test_xp_for_an_app_follows_its_review():
    s, nxt = publish_transition()
    assert sv.app_xp(C, "small", 5) == 50
    assert check(s, {**nxt, "xp": 50}) == []
    # XP is whole numbers: no slack, so a save can't gain a point per write.
    assert rejected(s, {**nxt, "xp": 51}, mentions="xp: grew")


def test_fixed_bugs_stay_fixed_and_within_the_bugs():
    o = offer()
    s = start(serial=3, projects=[{**contract("p2", o, done=100), "fixed": 1}])
    assert rejected(s, later(s, projects=[contract("p2", o, done=100)]), mentions="un-fixed")
    over = later(s, projects=[{**contract("p2", o, done=100), "fixed": 2}])
    assert rejected(s, over, mentions="fixed outside 0..bugs")


def test_bug_fix_stats_follow_the_fixes():
    o = offer()
    s = start(serial=3, projects=[contract("p2", o, done=100)])
    fixed = later(s, projects=[{**contract("p2", o, done=100), "fixed": 1}])
    fixed["stats"]["bugs_by_hand"] = 1
    assert check(s, fixed) == []
    fixed["stats"]["bugs_auto"] = 1
    assert rejected(s, fixed, mentions="bugs fixed")
    hunter = later(s)
    hunter["stats"]["bugs_by_hand"] = 100
    assert rejected(s, hunter, mentions="bugs fixed")


def test_earned_counts_only_the_rivals_and_events_of_the_apps_life():
    rivals = {r["genre"] for r in C["rivals"] if 2004 <= r["date"] <= 2007}
    genre = next(g for g in C["genres"] if g["id"] not in rivals)
    spec = {**SPEC, "genre": genre["id"], "model": "ads"}
    app = published("a1", 5 * 360, 1e6, spec, lifespan_days=200, earned=0)
    topic = next(t for t in C["topics"] if t["id"] == spec["topic"])
    swing = 1 + max([0, *genre["seasonal"].values()]) + max([0, *topic["seasonal"].values()])
    swing += C["balance"]["noise"]
    assert sv.earned_upper(C, app, 5 * 360 + 200) == pytest.approx(1e6 * swing)


def test_an_upgrade_that_lowers_output_counts_only_once_owned():
    """Content may hold an upgrade that lowers output (an admin's edit): bought between
    two saves, the code written before it was at the old pace."""
    c = copy.deepcopy(C)
    next(u for u in c["upgrades"] if u["id"] == "mech-keyboard")["value"] = -3
    s = start(cash=1000)
    nxt = later(s, cash=700, upgrades=["mech-keyboard"], bank=30 * 4 * 15)
    assert sv.validate_transition(s, nxt, 10, c) == []
    owned = start(upgrades=["mech-keyboard"])
    problems = sv.validate_transition(owned, later(owned, bank=30 * 4 * 15), 10, c)
    assert any(p.startswith("loc:") for p in problems), problems


# ---------------------------------------------------------------- review round (PR #99)


def test_catalog_edits_dont_strand_past_app_earnings():
    """An app's past earnings stay legal when catalog later removes what helped them."""
    app = published("a3", 0, 10_000, earned=9_000, lifespan_days=10_000)
    s = start(serial=4, apps=[app], day=100)
    nxt = later(s, apps=[app])
    stingy = copy.deepcopy(C)
    stingy["events"] = []
    stingy["rivals"] = []
    assert sv.validate_transition(s, nxt, 10, stingy) == []
    grabby = later(s, apps=[{**app, "earned": 9_000 + 5_000}])
    grabby["cash"] += 5_000
    assert any("since the last save" in p for p in sv.validate_transition(s, grabby, 10, stingy))


def test_a_lowered_office_cap_keeps_the_team_but_blocks_hiring():
    s = start(staff={"intern": 3}, cash=10_000)
    smaller = copy.deepcopy(C)
    smaller["offices"][0]["remote"] = 2
    assert sv.validate_transition(s, later(s), 10, smaller) == []
    hired = later(s, staff={"intern": 4}, cash=10_000 - sv.hire_price(C, C["roles"][0], 3))
    problems = sv.validate_transition(s, hired, 10, smaller)
    assert any("don't fit" in p for p in problems), problems


def test_absurd_office_and_staff_numbers_are_refused_early():
    s = start()
    assert rejected(s, later(s, office=10**9), mentions="save.office")
    assert rejected(s, later(s, staff={"intern": 10**9}), mentions="save.staff.intern")


def test_the_most_complete_of_two_twin_projects_shipped():
    twin_empty = app_project("p2", 2625, done=0)
    twin_done = app_project("p3", 2625, done=2625)
    s = start(serial=4, projects=[twin_empty, twin_done], focus="p3")
    day = s["day"] + 5
    app = published("a4", day, legit_lifetime(day))
    nxt = later(s, serial=5, projects=[], focus=None, apps=[app], researched=["word-processor"])
    nxt["cash"] += app["earned"]
    nxt["xp"] = 50
    nxt["known_pairs"] = ["word-processor:finance"]
    nxt["stats"].update(apps_shipped=1, best_review=5, earned=app["earned"])
    nxt["achievements"] = ["shipped-it"]
    assert check(s, nxt) == []


def test_training_with_a_temporary_hire_counts_free_desks():
    # train-intern-10 keeps its id but needs 4 interns since the balance pass (0005).
    s = start(office=2, staff={"intern": 3}, cash=50_000)
    nxt = later(s, upgrades=["train-intern-10"], cash=50_000 - 4_000)
    assert not any("needs 4 intern" in p for p in check(s, nxt))
    full = start(office=1, staff={"intern": 3}, cash=50_000)
    nope = later(full, upgrades=["train-intern-10"], cash=50_000 - 4_000)
    assert rejected(full, nope, mentions="needs 4 intern")


def test_purchases_need_the_cash_at_the_time():
    s = start(cash=2_000)
    # Three juniors (1,500 + 1,680 + 1,882) on $2,000, ending deep in the red.
    nxt = later(s, staff={"junior-dev": 3}, cash=2_000 - 1500 - 1680 - 1882)
    assert rejected(s, nxt, mentions="had at most")


def test_a_strike_in_the_red_still_saves():
    # #143, telemetry game fd889a19579d: payroll pushed cash below 0, a strike started,
    # and the next saves (nothing bought) were refused with "bought 0 worth".
    s = start(staff={"junior-dev": 3}, cash=-864, strike=True, day=25)  # payday on day 30
    nxt = later(s, 10)
    assert nxt["cash"] < -864
    assert check(s, nxt) == []
    assert check(nxt, later(nxt, 10)) == []


def test_buying_in_the_red_is_still_refused():
    s = hiring(staff={"intern": 1}, cash=-864, strike=True)
    price = sv.hire_price(C, C["roles"][0], 1)
    nxt = later(s, staff={"intern": 2}, cash=-864 - price)
    assert rejected(s, nxt, mentions="had at most")


def test_an_offer_has_one_owner():
    o = offer()
    s = start(serial=3, offers=[o])
    twice = later(s, serial=5, offers=[], projects=[contract("p3", o), contract("p4", o)])
    assert rejected(s, twice, mentions="more than one project")
    both = later(s, serial=4, offers=[o], projects=[contract("p3", o)])
    assert rejected(s, both, mentions="still on the board")


def test_the_calendar_cant_outrun_the_games_age():
    s = start(day=100)
    nxt = later(s, seconds=10)
    assert sv.validate_transition(s, nxt, 10, C, lifetime_seconds=10_000) == []
    problems = sv.validate_transition(s, nxt, 10, C, lifetime_seconds=60)
    assert any("old" in p for p in problems), problems
