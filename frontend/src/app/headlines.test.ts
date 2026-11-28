import { describe, expect, it } from "vitest";
import type { News } from "../game/model";
import { POPUP_GAP_MS, headlineKind, pickPopup, shortHeadline } from "./headlines";

const n = (text: string, tone: News["tone"] = "info"): News => ({ day: 62, tone, text });

const pay = n('Midtown Insurance paid $780 for "Check a payroll script for Y2K bugs".', "good");
const launch = n("Pixel Pets launched. Reviews: 8.2/10. Launch week: $12,400.", "great");
const strike = n(
  "Payroll bounced. The team is on strike (25% output) until you're back above $0.",
  "bad",
);
const rival = n("Napster launched: a Utility for Music. Quality 7/10.");
const event = n("Dot-com crash: investors pull out.");
const rnd = n("R&D: Puzzle unlocked.", "good");

describe("headlineKind", () => {
  it("tells the player's own work from the rest of the world", () => {
    expect(headlineKind(pay)).toBe("pay");
    expect(headlineKind(launch)).toBe("launch");
    expect(headlineKind(strike)).toBe("strike");
    expect(headlineKind(n("Payroll cleared. The strike is over.", "good"))).toBe("recovered");
    // A rival's launch reads "launched:", not "launched.".
    expect(headlineKind(rival)).toBe("other");
    expect(headlineKind(event)).toBe("other");
    expect(headlineKind(rnd)).toBe("other");
  });
});

describe("shortHeadline", () => {
  it("leads with the money and drops the sentence clutter", () => {
    expect(shortHeadline(pay)).toBe(
      '+$780 · Midtown Insurance paid for "Check a payroll script for Y2K bugs"',
    );
    expect(shortHeadline(launch)).toBe("+$12,400 · Pixel Pets is out · reviews 8.2/10");
    expect(shortHeadline(n("Tiny Tool launched. Reviews: 4.0/10.", "bad"))).toBe(
      "Tiny Tool is out · reviews 4.0/10",
    );
    expect(shortHeadline(strike)).toMatch(/^Payroll bounced · /);
  });
});

describe("pickPopup", () => {
  it("pops up only headlines that matter to the player", () => {
    expect(pickPopup([rival, event, rnd], 100_000, -Infinity)).toBeNull();
    expect(pickPopup([rival, pay], 100_000, -Infinity)).toBe(pay);
  });

  it("skips ordinary ones within the gap instead of queueing them", () => {
    expect(pickPopup([pay], 100_000, 100_000 - POPUP_GAP_MS + 1)).toBeNull();
    expect(pickPopup([pay], 100_000, 100_000 - POPUP_GAP_MS)).toBe(pay);
  });

  it("lets a bad event that needs action through the gap, and prefers it", () => {
    expect(pickPopup([strike], 100_000, 99_000)).toBe(strike);
    expect(pickPopup([pay, strike], 100_000, -Infinity)).toBe(strike);
  });
});
