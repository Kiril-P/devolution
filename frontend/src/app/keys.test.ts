import { describe, expect, it } from "vitest";
import { spaceAction } from "./keys";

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
