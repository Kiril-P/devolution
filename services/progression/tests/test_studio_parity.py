"""studio.py against studio.ts: replays games recorded from the TypeScript copy.

tests/fixtures/studio_parity.json is written by frontend/src/game/studio.parity.test.ts.
Each scenario is a list of requests (settle, then one action, like the browser's local
engine). Every request's outcome (ok or the error code) must match, and so must the whole
game at each recorded checkpoint, number for number.
"""

import json
from dataclasses import replace
from pathlib import Path

import pytest

from app.domain import economy as eco
from app.domain import studio as st

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "studio_parity.json").read_text())
TIERS = {
    tid: eco.TierDef(
        id=t["id"],
        name=t["name"],
        unlock_stage=t["unlock_stage"],
        home_stage=t["home_stage"],
        base_cost=t["base_cost"],
        cost_growth=t["cost_growth"],
        lps=t["lps"],
        wage=t["wage"],
        global_mult=t["global_mult"],
        max_quantity=t["max_quantity"],
    )
    for tid, t in FIXTURE["tiers"].items()
}


def act(sg: st.StudioGame, step: dict, now) -> st.StudioGame:
    op = step["op"]
    if op == "settle":
        return sg
    if op == "code":
        return st.write_code_studio(sg, step["clicks"], now)
    if op == "patch":
        g = sg.game
        game = replace(g, cash=step.get("cash", g.cash), stage=step.get("stage", g.stage))
        return st.StudioGame(game, sg.studio)
    if op == "hire":
        tier = TIERS[step["tier"]]
        game = eco.hire(sg.game, tier, eco.owned_quantity(sg.game, tier.id))
        return st.StudioGame(game, sg.studio)
    sg = st.seen(sg, now)
    if op == "accept":
        return st.accept_offer(sg, step["offer"], step["pitch"], now)
    if op == "walk":
        return st.walk_away(sg, step["offer"], now)
    if op == "drop":
        return st.drop_job(sg, now, step.get("job"))
    if op == "focus":
        return st.focus_job(sg, step["job"])
    if op == "review":
        return st.review_job(sg, step["job"], step["spotted"], step["missed"])
    if op == "claim":
        return st.claim_event(sg, step["event"], now, step.get("part"))
    if op == "autopilot":
        return st.set_autopilot(sg, step["on"], now)
    raise AssertionError(op)


def as_model(sg: st.StudioGame) -> dict:
    """The game in the TypeScript `StudioGame` JSON shape."""
    g = sg.game
    return {
        "id": g.id,
        "stage": g.stage,
        "loc": g.loc,
        "cash": g.cash,
        "total_loc_earned": g.total_loc_earned,
        "total_cash_earned": g.total_cash_earned,
        "last_settled_at": st.to_ms(g.last_settled_at),
        "tiers": {k: vars(v) for k, v in g.tiers.items()},
        "upgrades": {k: vars(v) for k, v in g.upgrades.items()},
        "studio": sg.studio,
    }


def diff(a, b, path="") -> list[str]:
    """Where two JSON values differ. Numbers must be equal (an int equals the same float);
    a key that is missing on one side is a difference."""
    if isinstance(a, dict) and isinstance(b, dict):
        out = []
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append(f"{path}.{k}: only on one side")
            else:
                out += diff(a[k], b[k], f"{path}.{k}")
        return out
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return [f"{path}: {len(a)} vs {len(b)} items"]
        return [
            d for i, (x, y) in enumerate(zip(a, b, strict=True)) for d in diff(x, y, f"{path}[{i}]")
        ]
    if isinstance(a, bool) or isinstance(b, bool):
        return [] if a is b else [f"{path}: {a!r} vs {b!r}"]
    return [] if a == b else [f"{path}: {a!r} vs {b!r}"]


@pytest.mark.parametrize("scenario", FIXTURE["scenarios"], ids=lambda s: s["name"])
def test_same_game_as_the_typescript(scenario):
    sg = st.new_studio_game(scenario["id"], st.from_ms(scenario["start"]))
    for i, step in enumerate(scenario["steps"]):
        now = st.from_ms(step["at"])
        settled = st.settle_studio(sg, now)
        try:
            sg, outcome = act(settled, step, now), "ok"
        except eco.GameRuleError as e:
            sg, outcome = settled, e.code
        assert outcome == scenario["outcomes"][i], f"step {i} {step}"
        expected = scenario["checkpoints"].get(str(i))
        if expected is not None:
            problems = diff(as_model(sg), expected)
            assert not problems, f"step {i} {step}: {problems[:5]}"


def test_the_fixtures_cover_every_rule():
    """The recorded games really reach what they are meant to test."""
    outcomes = {o for s in FIXTURE["scenarios"] for o in s["outcomes"]}
    assert {"slot_busy", "offer_gone", "not_enough_stars", "client_walked", "no_job"} <= outcomes
    assert {"already_reviewed", "event_gone"} <= outcomes
    kinds, results = set(), set()
    for s in FIXTURE["scenarios"]:
        for cp in s["checkpoints"].values():
            results |= {d["outcome"] for d in cp["studio"]["deliveries"]}
            if cp["studio"]["retainers"]:
                results.add("retainer")
    for s in FIXTURE["scenarios"]:
        sg = st.new_studio_game(s["id"], st.from_ms(s["start"]))
        for step in s["steps"]:
            now = st.from_ms(step["at"])
            sg = st.settle_studio(sg, now)
            if sg.studio["event"]:
                kinds.add(sg.studio["event"]["kind"])
            try:
                sg = act(sg, step, now)
            except eco.GameRuleError:
                pass
    assert kinds == {"pizza", "rush", "coffee", "outage"}
    assert {"early", "on_time", "late", "dropped", "walked", "retainer"} <= results


@pytest.mark.parametrize("scenario", FIXTURE["scenarios"], ids=lambda s: s["name"])
def test_the_browser_gets_the_same_view(scenario):
    """studio_state() of the final game equals the TypeScript toStudioState()."""
    final = scenario["checkpoints"][str(len(scenario["steps"]) - 1)]
    tiers = {k: eco.OwnedTier(**v) for k, v in final["tiers"].items()}
    game = eco.Game(
        final["id"],
        final["stage"],
        final["loc"],
        final["cash"],
        final["total_loc_earned"],
        final["total_cash_earned"],
        st.from_ms(final["last_settled_at"]),
        tiers,
    )
    problems = diff(st.studio_state(st.StudioGame(game, final["studio"])), scenario["view"])
    assert not problems, problems[:5]
