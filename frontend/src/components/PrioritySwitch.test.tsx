// @vitest-environment jsdom
// The per-project priority control: four buttons instead of a range input.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONTENT as C } from "../game/content";
import type { Project } from "../game/model";
import * as T from "../game/tycoon";
import { Projects } from "./Projects";
import { PrioritySwitch } from "./PrioritySwitch";

afterEach(cleanup);

describe("PrioritySwitch", () => {
  it("shows one option per level with the current one checked", () => {
    render(<PrioritySwitch name="Site" level={2} share={1 / 3} onChange={() => {}} />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([...T.PRIORITIES]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "false",
      "true",
      "false",
    ]);
    expect(screen.getByText("33% of new code")).toBeTruthy();
  });

  it("sets the level that was clicked, and ignores the one already set", () => {
    const onChange = vi.fn();
    render(<PrioritySwitch name="Site" level={2} share={0.5} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "High" }));
    fireEvent.click(screen.getByRole("radio", { name: "Normal" }));
    fireEvent.click(screen.getByRole("radio", { name: "Pause" }));
    expect(onChange.mock.calls).toEqual([[3], [0]]);
  });

  it("uses buttons, not a range input, so a focused control never swallows Space", () => {
    render(<PrioritySwitch name="Site" level={1} share={0.2} onChange={() => {}} />);
    expect(document.querySelector("input")).toBeNull();
    for (const r of screen.getAllByRole("radio")) expect(r.tagName).toBe("BUTTON");
  });

  it("drives each project card's priority in the Projects window", () => {
    const base = T.newGame("g1", 1, C);
    const proj = (id: string): Project => ({
      id,
      kind: "app",
      name: id,
      loc: 1000,
      done: 0,
      bugs: 0,
      fixed: 0,
      start_day: 0,
      locked_until: 0,
      priority: id === "a" ? 3 : 1,
      contract: null,
      app: null,
    });
    const save = { ...base, projects: [proj("a"), proj("b")] };
    const onPriority = vi.fn();
    const noop = () => {};
    render(
      <Projects
        content={C}
        save={save}
        derived={T.derive(C, save)}
        onPriority={onPriority}
        onBank={noop}
        onFight={noop}
        onShip={noop}
        onCancel={noop}
        onOpen={noop}
      />,
    );
    expect(screen.getByText("75% of new code")).toBeTruthy();
    expect(screen.getByText("25% of new code")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("radiogroup", { name: "b priority" }).querySelector("button")!,
    );
    expect(onPriority).toHaveBeenCalledWith("b", 0);
  });
});
