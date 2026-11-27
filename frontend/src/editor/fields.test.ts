import { describe, expect, it } from "vitest";
import { KINDS } from "./client";
import { KIND_LABELS, itemKey, itemLabel, parseItem, pretty, template } from "./fields";

describe("item keys and labels", () => {
  it("uses the item's id, and `default` for balance", () => {
    expect(itemKey("role", { id: "intern" })).toBe("intern");
    expect(itemKey("balance", { start_cash: 2000 })).toBe("default");
  });

  it("shows a name, title or prompt, else the id", () => {
    expect(itemLabel("role", { id: "intern", name: "Intern" })).toBe("Intern");
    expect(itemLabel("contract", { id: "bakery", title: "Bakery site" })).toBe("Bakery site");
    expect(itemLabel("challenge", { id: "q1", prompt: "What prints?" })).toBe("What prints?");
    expect(itemLabel("rival", { id: "r1", name: "" })).toBe("r1");
    expect(itemLabel("balance", {})).toMatch(/Balance/);
  });

  it("has a label for every kind", () => {
    for (const kind of KINDS) expect(KIND_LABELS[kind][0]).toBeTruthy();
  });
});

describe("parseItem", () => {
  it("accepts a JSON object with an id", () => {
    const item = { id: "intern", hire: 400, art: null };
    expect(parseItem("role", pretty(item))).toEqual({ ok: true, item });
  });

  it("balance needs no id", () => {
    expect(parseItem("balance", '{"start_cash": 1}')).toEqual({
      ok: true,
      item: { start_cash: 1 },
    });
  });

  it.each([
    ["{ id: 'x' }", /Not valid JSON/],
    ["", /Not valid JSON/],
    ["[1, 2]", /must be a JSON object/],
    ["null", /must be a JSON object/],
    ['"text"', /must be a JSON object/],
    ['{"name": "No id"}', /needs an "id"/],
    ['{"id": ""}', /needs an "id"/],
    ['{"id": 5}', /needs an "id"/],
  ])("rejects %s", (text, message) => {
    const result = parseItem("role", text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});

describe("template", () => {
  it("copies the first item with a blank id", () => {
    const first = { id: "intern", name: "Intern", reach: [[2000, 1]] };
    const copy = template([first]);
    expect(copy).toEqual({ ...first, id: "" });
    (copy.reach as number[][])[0][1] = 9;
    expect(first.reach[0][1]).toBe(1);
  });

  it("starts from just an id when the list is empty", () => {
    expect(template([])).toEqual({ id: "" });
  });

  it("pretty-prints with two spaces", () => {
    expect(pretty({ id: "x", n: [1] })).toBe('{\n  "id": "x",\n  "n": [\n    1\n  ]\n}');
  });
});
