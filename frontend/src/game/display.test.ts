import { describe, expect, it } from "vitest";
import { stateWith } from "../test/states";
import { displayAt } from "./useGame";

describe("displayAt", () => {
  it("is zero before anything has loaded", () => {
    expect(displayAt({ received: null, unconfirmed: 0 }, 0)).toEqual({
      loc: 0,
      cash: 0,
      payrollIn: null,
      jobProgress: null,
      jobDueIn: null,
      pizzaIn: null,
      jobs: {},
    });
  });

  it("settles LoC and cash forward from the last state", () => {
    const state = stateWith(1, { intern: 2 }, [], { cash: 100, loc: 10 });
    const d = displayAt({ received: { state, at: 1000 }, unconfirmed: 0 }, 3000);
    expect(d.loc).toBeCloseTo(state.loc + state.loc_per_second * 2);
    expect(d.cash).toBeCloseTo(state.cash + state.cash_per_second * 2);
  });

  it("counts clicks the server hasn't confirmed yet", () => {
    const state = stateWith(1);
    const d = displayAt({ received: { state, at: 0 }, unconfirmed: 5 }, 0);
    expect(d.loc).toBe(state.loc + 5 * state.loc_per_click);
    expect(d.cash).toBeCloseTo(state.cash + 5 * state.loc_per_click * state.billing_rate);
  });

  it("counts payroll down and stops cash at zero when it runs out", () => {
    // Remote juniors in the Garage cost more than they bill (spec §6's example).
    const state = stateWith(2, { "junior-dev": 3 }, [], { cash: 10 });
    expect(state.payroll_runs_out_in).not.toBeNull();
    const runsOut = state.payroll_runs_out_in!;
    const before = displayAt({ received: { state, at: 0 }, unconfirmed: 0 }, 0);
    expect(before.payrollIn).toBeCloseTo(runsOut);
    const after = displayAt({ received: { state, at: 0 }, unconfirmed: 0 }, (runsOut + 1) * 1000);
    expect(after.cash).toBe(0);
    expect(after.payrollIn).toBe(0);
  });
});
