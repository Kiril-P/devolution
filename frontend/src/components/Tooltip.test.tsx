// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipLayer, blockable } from "./Tooltip";

afterEach(cleanup);

function setup(block: string | null) {
  const onClick = vi.fn();
  render(
    <>
      <button type="button" {...blockable(block, onClick, "Intern", "Fetches coffee.")}>
        Hire
      </button>
      <TooltipLayer />
    </>,
  );
  return { onClick, button: screen.getByRole("button", { name: "Hire" }) };
}

describe("blockable", () => {
  it("keeps a blocked button hoverable and says why in its tooltip", () => {
    const { onClick, button } = setup("The Basement is full. Move to a bigger office.");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    fireEvent.mouseEnter(button);
    expect(screen.getByRole("tooltip").textContent).toContain("The Basement is full.");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows the reason on keyboard focus too", () => {
    const { button } = setup("Needs studio level 3.");
    fireEvent.focus(button);
    expect(screen.getByRole("tooltip").textContent).toContain("Needs studio level 3.");
  });

  it("works normally when nothing blocks it", () => {
    const { onClick, button } = setup(null);
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
