import { describe, expect, it } from "vitest";
import { hotkey, spaceAction } from "./keys";

const base = { typing: false, quiz: false, cutscene: false };

describe("spaceAction", () => {
  it("writes code in normal play", () => {
    expect(spaceAction(base)).toBe("write");
  });

  it("is swallowed during the bug quiz, even though the quiz is a dialog", () => {
    expect(spaceAction({ ...base, quiz: true })).toBe("block");
    expect(spaceAction({ ...base, quiz: true, typing: true })).toBe("block");
  });

  it("is swallowed while Borja talks, so it can't skip his lines", () => {
    expect(spaceAction({ ...base, cutscene: true })).toBe("block");
  });

  it("is left alone while typing or in another dialog", () => {
    expect(spaceAction({ ...base, typing: true })).toBe("pass");
    expect(spaceAction({ ...base, typing: true, cutscene: true })).toBe("pass");
  });
});

describe("hotkey", () => {
  const key = (
    code: string,
    mods: Partial<Record<"repeat" | "metaKey" | "ctrlKey" | "altKey", boolean>> = {},
  ) => ({
    code,
    repeat: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...mods,
  });
  const play = { typing: false, quiz: false };

  it("hides every window with H and pauses with P", () => {
    expect(hotkey(key("KeyH"), play)).toBe("hide");
    expect(hotkey(key("KeyP"), play)).toBe("pause");
    expect(hotkey(key("KeyX"), play)).toBeNull();
  });

  it("is ignored while typing, in a dialog or the quiz", () => {
    expect(hotkey(key("KeyH"), { typing: true, quiz: false })).toBeNull();
    expect(hotkey(key("KeyH"), { typing: false, quiz: true })).toBeNull();
  });

  it("leaves held keys and browser shortcuts alone", () => {
    expect(hotkey(key("KeyH", { repeat: true }), play)).toBeNull();
    expect(hotkey(key("KeyH", { metaKey: true }), play)).toBeNull();
    expect(hotkey(key("KeyP", { ctrlKey: true }), play)).toBeNull();
    expect(hotkey(key("KeyH", { altKey: true }), play)).toBeNull();
  });
});
