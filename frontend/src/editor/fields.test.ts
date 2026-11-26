import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "../game/defaults";
import { blankForm, fieldForMessage, rowKey, toBody, toForm } from "./fields";

const junior = DEFAULT_CATALOG.tiers[1];
const huddles = DEFAULT_CATALOG.upgrades[3];
const garage = DEFAULT_CATALOG.stages[1];

describe("form round trip", () => {
  it("turns a tier into a form and back without changing it", () => {
    expect(toBody("tiers", toForm("tiers", { ...junior }), true)).toEqual(junior);
  });

  it("does the same for upgrades and stages", () => {
    expect(toBody("upgrades", toForm("upgrades", { ...huddles }), true)).toEqual(huddles);
    expect(toBody("stages", toForm("stages", { ...garage }), false)).toEqual({
      name: garage.name,
      description: garage.description,
      cost: garage.cost,
    });
  });

  it("leaves id out of PUT bodies", () => {
    expect(toBody("tiers", toForm("tiers", { ...junior }), false)).not.toHaveProperty("id");
  });

  it("sends empty nullable fields as null and stage selects as numbers", () => {
    const mike = DEFAULT_CATALOG.tiers.find((t) => t.id === "mike")!;
    const form = { ...toForm("tiers", { ...mike }), max_quantity: "" };
    const body = toBody("tiers", form, true);
    expect(body.max_quantity).toBeNull();
    expect(body.unlock_stage).toBe(5);
    const targeted = toBody(
      "upgrades",
      { ...toForm("upgrades", { ...huddles }), target_tier: " " },
      true,
    );
    expect(targeted.target_tier).toBeNull();
  });

  it("sends an empty required number as null, so the API names the field", () => {
    expect(toBody("tiers", { ...toForm("tiers", { ...junior }), lps: "" }, true).lps).toBeNull();
  });
});

describe("blankForm", () => {
  it("starts new rows with sensible defaults", () => {
    const tier = blankForm("tiers");
    expect(tier).toMatchObject({
      unlock_stage: "1",
      cost_growth: "1.15",
      global_mult: "1",
      display_order: "0",
    });
    expect(blankForm("upgrades")).toMatchObject({ category: "hardware", effect: "click_add" });
  });
});

describe("rowKey", () => {
  it("uses number for stages and id otherwise", () => {
    expect(rowKey("stages", { ...garage })).toBe("2");
    expect(rowKey("tiers", { ...junior })).toBe("junior-dev");
  });
});

describe("fieldForMessage", () => {
  it.each([
    ["tiers", "cost_growth must be between 1.0 and 3.0.", "cost_growth"],
    ["tiers", "base_cost must be more than 0.", "base_cost"],
    ["tiers", "Invalid request: body.lps Input should be a valid number", "lps"],
    ["tiers", "Stages must satisfy 1 <= unlock_stage <= home_stage <= 5.", "unlock_stage"],
    ["stages", "Stage 1 is where every game starts, so its cost must be 0.", "cost"],
    ["upgrades", "value for wage_mult must be between 0.1 and 1.", "value"],
    ["upgrades", "target_tier is only allowed with effect tier_mult.", "target_tier"],
  ] as const)("%s: %s → %s", (resource, message, field) => {
    expect(fieldForMessage(resource, message)).toBe(field);
  });

  it("returns null when no field is named", () => {
    expect(fieldForMessage("tiers", "Something broke on our side.")).toBeNull();
  });
});
