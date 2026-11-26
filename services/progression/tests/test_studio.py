"""Contracts rules (app/domain/studio.py) beyond the recorded parity games."""

import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.domain import economy as eco
from app.domain import studio as st

T0 = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)
FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "studio_parity.json").read_text())


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


@pytest.mark.parametrize("seed", FIXTURE["rng"])
def test_rng_rolls_the_same_numbers_as_the_typescript(seed):
    r = st.rng(seed)
    assert [r() for _ in range(10)] == FIXTURE["rng"][seed]


def test_js_rounding_and_nice_numbers():
    assert st._js_round(2.5) == 3 and st._js_round(-2.5) == -2 and st._js_round(0.4999) == 0
    assert [st.nice(x) for x in (0.4, 87.4, 1234, 98_765)] == [1, 87, 1200, 99_000]


def test_ms_round_trip_is_exact():
    t = datetime(2026, 11, 26, 12, 0, 0, 123_456, tzinfo=UTC)
    assert st.from_ms(st.to_ms(t)) == t
    assert st.to_ms(st.from_ms(1_764_000_000_123)) == 1_764_000_000_123


def test_a_new_studio_starts_with_the_gentle_first_job_on_a_full_board():
    sg = st.new_studio_game("g1", T0)
    board = sg.studio["board"]
    assert len(board) == st.BOARD_SIZE
    assert board[0]["title"] == "Fix my WordPress"
    assert {o["scale"] for o in board} == {"quick", "normal", "big"}
    assert sg.studio["next_event_at"] == st.to_ms(T0) + st.FIRST_EVENT_MS


def test_inputs_are_never_changed():
    sg = st.new_studio_game("g1", T0)
    before = json.dumps(sg.studio)
    after = st.accept_offer(sg, sg.studio["board"][0]["id"], 1, T0)
    st.write_code_studio(after, 60, at(1))
    assert json.dumps(sg.studio) == before
    assert len(after.studio["jobs"]) == 1


def test_settle_never_goes_backwards():
    sg = st.new_studio_game("g1", T0)
    back = st.settle_studio(sg, T0 - timedelta(hours=1))
    assert back.game.last_settled_at == T0


def test_more_than_8_h_away_catches_the_board_and_events_up_to_now():
    sg = st.new_studio_game("g1", T0)
    sg = st.accept_offer(sg, "j1", 1, T0)
    now = at(20 * 3600)
    after = st.settle_studio(sg, now)
    now_ms = st.to_ms(now)
    assert after.game.last_settled_at == now
    assert len([o for o in after.studio["board"] if not o["rush"]]) == st.BOARD_SIZE
    assert all(o["expires_at"] > now_ms for o in after.studio["board"])
    assert after.studio["next_event_at"] > now_ms
    assert after.studio["event"]["expires_at"] > now_ms
    view = st.studio_state(after)["studio"]
    assert all(o["expires_in"] > 0 for o in view["board"])
    # An offer the player sees (and has the stars for) can be taken in the next request.
    offer = next(o["id"] for o in view["board"] if not o["locked"])
    later = now + timedelta(seconds=1)
    again = st.drop_job(st.settle_studio(after, later), later)  # free the only slot
    st.accept_offer(again, offer, 1, later)


def test_clicks_ship_the_first_job_early_with_a_tip():
    sg = st.new_studio_game("g1", T0)
    sg = st.accept_offer(sg, "j1", 1, T0)
    sg = st.write_code_studio(sg, 60, at(5))  # 60 clicks × 1 LoC ≥ size 40
    assert sg.studio["jobs"] == []
    assert sg.studio["deliveries"][-1]["outcome"] == "early"
    assert sg.game.cash == pytest.approx(25 * 1.1)
    assert sg.game.loc == 60  # all clicks still count for upgrades


def test_autopilot_needs_five_deliveries():
    sg = st.new_studio_game("g1", T0)
    with pytest.raises(eco.GameRuleError) as e:
        st.set_autopilot(sg, True, T0)
    assert e.value.code == "autopilot_locked"
    off = st.set_autopilot(sg, False, T0)
    assert off.studio["autopilot"] is False


def test_an_outage_needs_the_bug_you_clicked():
    sg = st.new_studio_game("g1", T0)
    outage = {
        "id": "j9",
        "kind": "outage",
        "expires_at": st.to_ms(at(15)),
        "spot": 0.5,
        "crawling": [0, 1],
    }
    sg = st.StudioGame(sg.game, {**sg.studio, "event": outage, "rep": 3})
    with pytest.raises(eco.GameRuleError) as e:
        st.claim_event(sg, "j9", T0, part=7)
    assert e.value.code == "missed"
    sg = st.claim_event(sg, "j9", T0, part=0)
    assert sg.studio["event"]["crawling"] == [1]
    sg = st.claim_event(sg, "j9", T0, part=1)
    assert sg.studio["event"] is None and sg.studio["rep"] == 4
    with pytest.raises(eco.GameRuleError) as e:
        st.claim_event(sg, "j9", T0)
    assert (e.value.code, e.value.status) == ("event_gone", 404)


def test_a_review_result_is_clamped_to_three_rounds():
    sg = st.new_studio_game("g1", T0)
    sg = st.accept_offer(sg, "j1", 1, T0)
    job = sg.studio["jobs"][0]
    sg = st.StudioGame(sg.game, {**sg.studio, "jobs": [{**job, "bugs": 10.0}]})
    reviewed = st.review_job(sg, "j1", spotted=99, missed=99)
    assert reviewed.studio["jobs"][0]["bugs"] == pytest.approx(10 * 0.65**3)


def test_slots_grow_with_the_office_and_a_scrum_team():
    g = eco.new_game("g1", T0)
    assert [st.slots_of(replace(g, stage=s)) for s in range(1, 6)] == st.SLOTS_BY_STAGE
    scrum = eco.OwnedTier("Agile Scrum Team", 1, 1400, 490, 4)
    assert st.slots_of(replace(g, stage=3, tiers={"scrum-team": scrum})) == 3


def test_one_long_settle_equals_many_short_ones():
    """The recorded offline games: one request after 9 h, or one a minute."""
    by_name = {s["name"]: s for s in FIXTURE["scenarios"]}
    once, steps = by_name["offline-once"], by_name["offline-steps"]
    a = once["checkpoints"][str(len(once["steps"]) - 1)]
    b = steps["checkpoints"][str(len(steps["steps"]) - 1)]
    for key in ("loc", "cash", "total_loc_earned", "total_cash_earned"):
        assert a[key] == pytest.approx(b[key], rel=1e-9), key
    assert a["studio"]["deliveries"] == b["studio"]["deliveries"]
