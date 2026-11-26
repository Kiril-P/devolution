"""Spec §4 rules. Times are a fake clock: `at(s)` is `s` seconds after T0."""

import math
from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone

import pytest

from app.domain import economy as eco
from app.domain.economy import (
    Game,
    GameRuleError,
    OwnedTier,
    OwnedUpgrade,
    StageDef,
    TierDef,
    UpgradeDef,
)

T0 = datetime(2026, 11, 23, 22, 0, tzinfo=UTC)


def at(seconds: float) -> datetime:
    return T0 + timedelta(seconds=seconds)


# Default balance from spec §4.8
INTERN = TierDef("intern", "Unpaid Intern", 1, 2, 15, 1.15, 1, 0)
JUNIOR = TierDef("junior-dev", "Junior Developer", 2, 3, 120, 1.15, 10, 3.5)
MIKE = TierDef("mike", "Mike", 5, 5, 1e12, 1.15, 6.5e7, 1, global_mult=2, max_quantity=1)
KEYBOARD = UpgradeDef("mech-keyboard", "Mechanical Keyboard", 1, 50, "click_add", 1)
HUDDLES = UpgradeDef("slack-huddles", "Slack Huddles", 2, 3000, "remote_add", 0.15)
GARAGE = StageDef(2, "The Garage", 500)


def owned(tier: TierDef, quantity: int) -> OwnedTier:
    return OwnedTier(tier.name, quantity, tier.lps, tier.wage, tier.home_stage, tier.global_mult)


def bought(up: UpgradeDef) -> OwnedUpgrade:
    return OwnedUpgrade(up.name, up.effect, up.value, up.target_tier)


def game(**kw) -> Game:
    return replace(eco.new_game("g1", T0), **kw)


def spec_example() -> Game:
    """The GameState example in spec §6, before formatting."""
    return game(
        stage=2,
        loc=9070.0,
        cash=1280.0,
        total_loc_earned=9120.0,
        total_cash_earned=4560.0,
        tiers={"intern": owned(INTERN, 1), "junior-dev": owned(JUNIOR, 2)},
        upgrades={"mech-keyboard": bought(KEYBOARD)},
    )


# --- §4.3 derived values ---------------------------------------------------------------


def test_spec_example_game_state():
    s = eco.game_state(spec_example())
    assert s["loc_per_click"] == 2.0
    assert s["loc_per_second"] == 11.0  # intern supervised 1 + juniors remote 2·10·0.5
    assert s["wages_per_second"] == 7.0
    assert s["cash_per_second"] == -1.5
    assert s["billing_rate"] == 0.5
    assert s["remote_efficiency"] == 0.5
    assert s["quiet_quitting"] is False
    assert s["payroll_runs_out_in"] == pytest.approx(853.333, abs=1e-3)
    assert s["staff"] == [
        {
            "tier_id": "intern",
            "name": "Unpaid Intern",
            "quantity": 1,
            "supervised": True,
            "loc_per_second": 1.0,
            "wages_per_second": 0.0,
        },
        {
            "tier_id": "junior-dev",
            "name": "Junior Developer",
            "quantity": 2,
            "supervised": False,
            "loc_per_second": 10.0,
            "wages_per_second": 7.0,
        },
    ]
    assert s["upgrades"] == ["mech-keyboard"]
    assert s["server_time"] == "2026-11-23T22:00:00.000Z"


def test_new_game_is_empty():
    s = eco.game_state(eco.new_game("g1", T0))
    assert (s["stage"], s["loc"], s["cash"], s["staff"], s["upgrades"]) == (1, 0, 0, [], [])
    assert s["loc_per_click"] == 1.0
    assert s["payroll_runs_out_in"] is None


def test_supervision_follows_the_stage():
    g = game(stage=2, tiers={"junior-dev": owned(JUNIOR, 1)})
    assert eco.rates(g).lps_full == 5.0  # remote until stage 3
    assert eco.rates(replace(g, stage=3)).lps_full == 10.0


def test_remote_efficiency_is_capped_at_100_percent():
    ups = {f"u{i}": OwnedUpgrade("x", "remote_add", 0.5) for i in range(3)}
    g = game(stage=2, tiers={"junior-dev": owned(JUNIOR, 1)}, upgrades=ups)
    assert eco.rates(g).remote_efficiency == 1.0
    assert eco.rates(g).lps_full == 10.0


def test_mike_doubles_everyone():
    g = game(stage=5, tiers={"intern": owned(INTERN, 3), "mike": owned(MIKE, 1)})
    r = eco.rates(g)
    assert r.global_mult == 2.0
    assert r.lps_full == (3 * 1 + 6.5e7) * 2


def test_upgrade_effects():
    ups = {
        "a": OwnedUpgrade("a", "click_add", 2),
        "b": OwnedUpgrade("b", "click_mult", 2),
        "c": OwnedUpgrade("c", "billing_mult", 1.5),
        "d": OwnedUpgrade("d", "wage_mult", 0.9),
        "e": OwnedUpgrade("e", "tier_mult", 2, "junior-dev"),
        "f": OwnedUpgrade("f", "tier_mult", 1.5),  # every tier
    }
    g = game(stage=3, tiers={"intern": owned(INTERN, 1), "junior-dev": owned(JUNIOR, 1)})
    r = eco.rates(replace(g, upgrades=ups))
    assert r.loc_per_click == 6.0
    assert r.billing_rate == 0.75
    assert r.wages == pytest.approx(3.15)
    assert r.lps_full == pytest.approx(1 * 1.5 + 10 * 2 * 1.5)


def test_laid_off_tiers_count_for_nothing():
    g = game(stage=3, tiers={"junior-dev": owned(JUNIOR, 0)})
    assert eco.rates(g).wages == 0
    assert eco.game_state(g)["staff"] == []


# --- §4.4 settle --------------------------------------------------------------------------


def test_settle_while_payroll_holds():
    g = eco.settle(spec_example(), at(100))
    assert g.loc == pytest.approx(9070 + 1100)
    assert g.cash == pytest.approx(1280 - 150)
    assert g.total_loc_earned == pytest.approx(9120 + 1100)
    assert g.total_cash_earned == pytest.approx(4560 + 550)
    assert g.last_settled_at == at(100)


def test_settle_splits_when_cash_runs_out_midway():
    # 1280 / 1.5 = 853.33 s at full effort, then 1000 − 853.33 s with juniors at 20%.
    g = eco.settle(spec_example(), at(1000))
    t0 = 1280 / 1.5
    lps_quiet = 1 + 10 * 0.2  # the intern is unpaid, so immune
    assert g.cash == 0
    assert g.loc == pytest.approx(9070 + 11 * t0 + lps_quiet * (1000 - t0))
    assert eco.is_quiet_quitting(g)


def test_settle_when_already_quiet_quitting():
    g = eco.settle(replace(spec_example(), cash=0.0), at(60))
    assert g.cash == 0
    assert g.loc == pytest.approx(9070 + 3 * 60)
    s = eco.game_state(g)
    assert s["quiet_quitting"] is True
    assert s["loc_per_second"] == 3.0
    assert s["cash_per_second"] == 0
    assert s["payroll_runs_out_in"] is None
    assert [x["loc_per_second"] for x in s["staff"]] == [1.0, 2.0]


def test_settle_caps_offline_time_at_8_hours():
    g = game(stage=2, tiers={"intern": owned(INTERN, 1)})
    assert eco.settle(g, at(24 * 3600)).loc == 8 * 3600


def test_settle_ignores_a_clock_that_went_backwards():
    g = eco.settle(spec_example(), at(-50))
    assert g.loc == 9070
    assert g.cash == 1280
    # And the stored time stays put, so the next settle doesn't count −50..0 again.
    assert g.last_settled_at == T0
    assert eco.settle(g, at(10)).loc == pytest.approx(9070 + 110)


@pytest.mark.parametrize("split", [100, 853, 900, 5000])
def test_settle_twice_equals_settle_once(split):
    once = eco.settle(spec_example(), at(6000))
    twice = eco.settle(eco.settle(spec_example(), at(split)), at(6000))
    assert twice.loc == pytest.approx(once.loc)
    assert twice.cash == pytest.approx(once.cash, abs=1e-9)
    assert twice.total_cash_earned == pytest.approx(once.total_cash_earned)


def test_quiet_quitting_never_builds_debt():
    g = eco.settle(replace(spec_example(), cash=0.0), at(8 * 3600))
    assert g.cash == 0


# --- §4.4 away summary (GET /games/{id}) -------------------------------------------------


def test_away_matches_the_spec_example():
    # The §6 example left alone for 26 h: cash runs out after 853.3 s, then 3 LoC/s.
    g, away = eco.settle_with_away(spec_example(), at(26 * 3600))
    t0 = 1280 / 1.5
    assert away["elapsed_seconds"] == 26 * 3600
    assert away["seconds"] == 8 * 3600
    assert away["capped"] is True
    assert away["loc"] == pytest.approx(11 * t0 + 3 * (8 * 3600 - t0))
    assert away["loc"] == g.loc - 9070  # the same number the settle stored
    assert away["cash_billed"] == pytest.approx(away["loc"] * 0.5)
    assert away["cash_change"] == -1280
    assert away["wages_paid"] == pytest.approx(away["cash_billed"] + 1280)
    assert away["quiet_quitting_started"] is True
    assert away["payroll_ran_out_after"] == pytest.approx(t0)
    assert g == eco.settle(spec_example(), at(26 * 3600))


def test_away_while_payroll_holds():
    _, away = eco.settle_with_away(spec_example(), at(100))
    assert away["seconds"] == 100 and away["capped"] is False
    assert away["loc"] == pytest.approx(1100)
    assert away["cash_billed"] == pytest.approx(550)
    assert away["wages_paid"] == pytest.approx(700)
    assert away["cash_change"] == pytest.approx(-150)
    assert away["quiet_quitting_started"] is False
    assert away["payroll_ran_out_after"] is None


def test_away_when_cash_hits_exactly_zero_at_the_end():
    # $1.50/s for 100 s from $150: the payroll branch, ending on exactly $0.
    _, away = eco.settle_with_away(replace(spec_example(), cash=150.0), at(100))
    assert away["cash_change"] == -150
    assert away["quiet_quitting_started"] is True
    assert away["payroll_ran_out_after"] == 100


def test_away_when_already_quiet_quitting_did_not_start_it():
    _, away = eco.settle_with_away(replace(spec_example(), cash=0.0), at(60))
    assert away["quiet_quitting_started"] is False
    assert away["payroll_ran_out_after"] is None
    # All the billing went to wages; cash stayed at 0.
    assert away["wages_paid"] == pytest.approx(away["cash_billed"])
    assert away["cash_change"] == 0


def test_away_with_unpaid_staff_pays_no_wages():
    g = game(stage=2, tiers={"intern": owned(INTERN, 1)})
    _, away = eco.settle_with_away(g, at(60))
    assert away["wages_paid"] == 0
    assert away["cash_billed"] == away["cash_change"] == 30


def test_away_ignores_a_clock_that_went_backwards():
    _, away = eco.settle_with_away(spec_example(), at(-50))
    assert away["elapsed_seconds"] == 0 and away["seconds"] == 0
    assert away["loc"] == 0 and away["wages_paid"] == 0


# --- §4.5 actions ----------------------------------------------------------------------


@pytest.mark.parametrize(("clicks", "counted"), [(5, 5), (0, 0), (-3, 0), (500, 60)])
def test_write_code_clamps_and_bills(clicks, counted):
    g = eco.write_code(spec_example(), clicks)
    assert g.loc == 9070 + 2 * counted
    assert g.cash == 1280 + counted
    assert g.total_cash_earned == 4560 + counted


def test_hire_price_grows_and_ignores_float_noise():
    assert [eco.hire_price(JUNIOR, n) for n in range(3)] == [120, 138, 159]
    noisy = TierDef("x", "X", 1, 1, 100, 1.1, 1, 0)
    assert 100 * 1.1 == pytest.approx(110) and 100 * 1.1 != 110
    assert eco.hire_price(noisy, 1) == 110


def test_hire_pays_and_refreshes_the_snapshot():
    old = replace(owned(JUNIOR, 2), lps=5, name="Old Name")
    g = game(stage=2, cash=200.0, tiers={"junior-dev": old})
    g = eco.hire(g, JUNIOR, seen=2)
    assert g.cash == 200 - 159
    assert g.tiers["junior-dev"] == owned(JUNIOR, 3)


@pytest.mark.parametrize(
    ("g", "tier", "seen", "code"),
    [
        (game(stage=2, cash=1e6), JUNIOR, 1, "stale_quantity"),
        (game(stage=1, cash=1e6), JUNIOR, 0, "stage_locked"),
        (game(stage=5, cash=1e13, tiers={"mike": owned(MIKE, 1)}), MIKE, 1, "max_quantity_reached"),
        (game(stage=2, cash=119.0), JUNIOR, 0, "insufficient_cash"),
    ],
)
def test_hire_refusals(g, tier, seen, code):
    with pytest.raises(GameRuleError) as e:
        eco.hire(g, tier, seen)
    assert (e.value.code, e.value.status) == (code, 409)


def test_lay_off_keeps_the_snapshot_and_refunds_nothing():
    g = game(stage=2, cash=10.0, tiers={"junior-dev": owned(JUNIOR, 2)})
    g = eco.lay_off(g, "junior-dev", seen=2)
    assert g.tiers["junior-dev"].quantity == 1
    assert g.tiers["junior-dev"].lps == 10
    assert g.cash == 10


@pytest.mark.parametrize(
    ("tiers", "seen", "code"),
    [
        ({}, 0, "not_owned"),
        ({"junior-dev": owned(JUNIOR, 0)}, 0, "not_owned"),
        ({"junior-dev": owned(JUNIOR, 2)}, 3, "stale_quantity"),
    ],
)
def test_lay_off_refusals(tiers, seen, code):
    with pytest.raises(GameRuleError) as e:
        eco.lay_off(game(tiers=tiers), "junior-dev", seen)
    assert e.value.code == code


def test_buy_upgrade_spends_loc_and_snapshots():
    g = eco.buy_upgrade(game(loc=60.0), KEYBOARD)
    assert g.loc == 10
    assert g.upgrades == {"mech-keyboard": bought(KEYBOARD)}
    assert eco.rates(g).loc_per_click == 2


@pytest.mark.parametrize(
    ("g", "up", "code"),
    [
        (game(loc=1e6, upgrades={"mech-keyboard": bought(KEYBOARD)}), KEYBOARD, "already_owned"),
        (game(stage=1, loc=1e6), HUDDLES, "stage_locked"),
        (game(loc=49.0), KEYBOARD, "insufficient_loc"),
    ],
)
def test_upgrade_refusals(g, up, code):
    with pytest.raises(GameRuleError) as e:
        eco.buy_upgrade(g, up)
    assert e.value.code == code


def test_expand_to_the_next_stage_supervises_staff():
    g = game(cash=600.0, tiers={"intern": owned(INTERN, 2)})
    assert eco.rates(g).lps_full == 1.0
    g = eco.expand(g, GARAGE)
    assert (g.stage, g.cash) == (2, 100)
    assert eco.rates(g).lps_full == 2.0


@pytest.mark.parametrize(
    ("stage", "message"), [(1, "already built"), (2, "already built"), (4, "in order")]
)
def test_only_the_next_stage_can_be_built(stage, message):
    with pytest.raises(GameRuleError, match=message) as e:
        eco.check_next_stage(game(stage=2), stage)
    assert e.value.code == "stale_stage"


def test_expand_needs_the_cash():
    with pytest.raises(GameRuleError) as e:
        eco.expand(game(cash=499.0), GARAGE)
    assert e.value.code == "insufficient_cash"


def test_full_example_from_a_new_game():
    """Play the start of the spec §6 example through the actions and settle."""
    g = eco.new_game("g1", T0)
    for _ in range(9):
        g = eco.write_code(g, 60)  # 540 LoC, $270
    g = eco.hire(g, INTERN, 0)  # $15
    g = eco.settle(g, at(300))  # intern, remote at stage 1: 0.5 LoC/s
    assert g.loc == pytest.approx(540 + 150)
    assert g.cash == pytest.approx(270 - 15 + 75)
    g = eco.buy_upgrade(g, KEYBOARD)
    assert eco.rates(g).loc_per_click == 2


# --- From the #49 review -------------------------------------------------------------------


def test_exact_cash_and_loc_are_enough():
    assert eco.hire(game(stage=2, cash=120.0), JUNIOR, 0).cash == 0
    assert eco.buy_upgrade(game(loc=50.0), KEYBOARD).loc == 0
    assert eco.expand(game(cash=500.0), GARAGE).cash == 0


def test_settle_split_updates_the_totals():
    g = eco.settle(spec_example(), at(1000))
    t0 = 1280 / 1.5
    d_loc = 11 * t0 + 3 * (1000 - t0)
    assert g.total_loc_earned == pytest.approx(9120 + d_loc)
    assert g.total_cash_earned == pytest.approx(4560 + d_loc * 0.5)


def test_write_code_counts_total_loc():
    assert eco.write_code(spec_example(), 5).total_loc_earned == 9120 + 10


def test_server_time_keeps_milliseconds_and_is_utc():
    g = replace(spec_example(), last_settled_at=T0 + timedelta(milliseconds=123))
    assert eco.game_state(g)["server_time"] == "2026-11-23T22:00:00.123Z"
    plus_one = datetime(2026, 11, 23, 23, 0, tzinfo=timezone(timedelta(hours=1)))
    assert eco.game_state(eco.new_game("g", plus_one))["server_time"] == "2026-11-23T22:00:00.000Z"


def test_naive_datetimes_are_refused():
    with pytest.raises(ValueError):
        eco.new_game("g", datetime(2026, 11, 23, 22, 0))
    with pytest.raises(ValueError):
        eco.settle(spec_example(), datetime(2026, 11, 23, 22, 1))


def test_staff_wages_include_wage_mult():
    g = replace(spec_example(), upgrades={"p": OwnedUpgrade("p", "wage_mult", 0.9)})
    rows = eco.game_state(g)["staff"]
    assert [r["wages_per_second"] for r in rows] == [0.0, pytest.approx(6.3)]


def test_global_mult_is_raised_to_quantity():
    mikes = replace(owned(MIKE, 2), lps=0.0)
    g = game(stage=5, tiers={"mike": mikes, "intern": owned(INTERN, 1)})
    assert eco.rates(g).global_mult == 4.0


def test_hire_refreshes_global_mult_in_the_snapshot():
    g = game(stage=5, cash=1e13, tiers={"mike": replace(owned(MIKE, 0), global_mult=1.0)})
    assert eco.hire(g, MIKE, 0).tiers["mike"].global_mult == 2.0


def test_expand_refuses_a_skipped_stage():
    with pytest.raises(GameRuleError) as e:
        eco.expand(game(stage=1, cash=1e9), StageDef(3, "Coworking Space", 6000))
    assert e.value.code == "stale_stage"


def test_lay_off_checks_stale_before_not_owned():
    with pytest.raises(GameRuleError) as e:
        eco.lay_off(game(tiers={}), "junior-dev", 1)
    assert e.value.code == "stale_quantity"


def test_big_hire_prices_match_the_typescript_copy():
    """frontend/src/game/economy.test.ts pins the same two numbers."""
    senior = TierDef("senior-10x", "Senior 10x Engineer", 3, 4, 14_000, 1.15, 260, 91)
    assert eco.hire_price(senior, 176) == 674_447_171_889_426
    assert eco.hire_price(INTERN, 225) == 680_934_500_099_282


def test_game_state_refuses_a_naive_time():
    with pytest.raises(ValueError):
        eco.game_state(replace(game(), last_settled_at=datetime(2026, 11, 23, 22, 0)))


def test_settle_uses_real_elapsed_time_across_a_dst_change():
    """New York's clocks go back at 02:00 on 1 Nov 2026, so 01:45 (first pass, EDT) is
    05:45Z and 01:15 (second pass, EST) is 06:15Z. Comparing wall clocks would settle
    30 min and move the clock back to 05:45Z."""
    from zoneinfo import ZoneInfo

    ny = ZoneInfo("America/New_York")
    last = datetime(2026, 11, 1, 1, 15, fold=1, tzinfo=ny)  # 06:15Z
    now = datetime(2026, 11, 1, 1, 45, fold=0, tzinfo=ny)  # 05:45Z, i.e. 30 min earlier
    g = game(stage=2, last_settled_at=last, tiers={"intern": owned(INTERN, 1)})
    after = eco.settle(g, now)
    assert after.loc == 0
    assert after.last_settled_at == datetime(2026, 11, 1, 6, 15, tzinfo=UTC)
    assert eco.game_state(after)["server_time"] == "2026-11-01T06:15:00.000Z"


def test_a_price_too_big_for_a_float_is_insufficient_cash():
    """Same as the TypeScript copy: an infinite price is refused, not a 500."""
    cheap_but_steep = TierDef("x", "X", 1, 1, 15, 3.0, 1, 0)
    assert eco.hire_price(cheap_but_steep, 650) == math.inf
    g = game(cash=1e300, tiers={"x": owned(cheap_but_steep, 650)})
    with pytest.raises(GameRuleError) as e:
        eco.hire(g, cheap_but_steep, 650)
    assert e.value.code == "insufficient_cash"


def test_payroll_bounce_adds_up_like_the_typescript_copy():
    """Plain left-to-right sums, tiers in id order (spec §4.3). Python's sum() would make
    lps_full exactly 1.2, so net_full = 0.6 - 0.6000000000000001 < 0 and the staff would
    quiet-quit; JavaScript gets 1.2000000000000002 and full production. economy.test.ts
    pins the same numbers."""
    tiers = {
        "a": OwnedTier("A", 1, 1.0, 0.6000000000000001, 1),
        "b": OwnedTier("B", 1, 0.1, 0.0, 1),
        "c": OwnedTier("C", 1, 0.1, 0.0, 1),
    }
    g = game(cash=0.0, tiers=tiers)
    r = eco.rates(g)
    assert r.lps_full == 1.2000000000000002
    assert r.net_full == 0.0
    assert not eco.is_quiet_quitting(g, r)
    assert eco.settle(g, at(10)).loc == 12.000000000000002
