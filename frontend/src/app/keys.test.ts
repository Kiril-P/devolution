// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isTextEntry, spaceAction } from "./keys";

const base = { typing: false, quiz: false };

describe("spaceAction", () => {
  it("writes code in normal play, also while Borja talks or a dialog is open", () => {
    expect(spaceAction(base)).toBe("write");
  });

  it("is swallowed during the bug quiz, even while typing", () => {
    expect(spaceAction({ ...base, quiz: true })).toBe("block");
    expect(spaceAction({ ...base, quiz: true, typing: true })).toBe("block");
  });

  it("is left alone while typing", () => {
    expect(spaceAction({ ...base, typing: true })).toBe("pass");
  });
});

describe("isTextEntry", () => {
  const make = (html: string) => {
    const box = document.createElement("div");
    box.innerHTML = html;
    return box.firstElementChild;
  };

  it("keeps Space in text fields", () => {
    expect(isTextEntry(make("<input>"))).toBe(true);
    expect(isTextEntry(make('<input type="search">'))).toBe(true);
    expect(isTextEntry(make("<textarea></textarea>"))).toBe(true);
    expect(isTextEntry(make("<select></select>"))).toBe(true);
  });

  it("takes Space from buttons, ranges, checkboxes and plain elements", () => {
    expect(isTextEntry(make("<button></button>"))).toBe(false);
    expect(isTextEntry(make('<input type="range">'))).toBe(false);
    expect(isTextEntry(make('<input type="checkbox">'))).toBe(false);
    expect(isTextEntry(make("<div></div>"))).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});
