// @vitest-environment jsdom
// The per-project priority control: four buttons instead of a range input.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONTENT as C } from "../game/content";
import type { Project, Save } from "../game/model";
import * as T from "../game/tycoon";
import { Projects } from "./Projects";
import { PrioritySwitch } from "./PrioritySwitch";

afterEach(cleanup);

const proj = (id: string, priority: number, done = 0): Project => ({
  id,
  kind: "app",
  name: id,
  loc: 1000,
  done,
  bugs: 0,
  fixed: 0,
  start_day: 0,
  locked_until: 0,
  priority,
  contract: null,
  app: null,
});

const noop = () => {};

/** The Projects window on a real save, with priority changes applied by the rules. */
function LiveProjects({ initial }: { initial: Save }) {
  const [save, setSave] = useState(initial);
  return (
    <Projects
      content={C}
      save={save}
      derived={T.derive(C, save)}
      onPriority={(id, level) => setSave((s) => T.setPriority(C, s, id, level))}
      onBank={noop}
      onFight={noop}
      onShip={noop}
      onCancel={noop}
      onOpen={noop}
    />
  );
}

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
    const save = { ...base, projects: [proj("a", 3), proj("b", 1)] };
    const onPriority = vi.fn();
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

  it("updates every card's share of new code when a priority changes", () => {
    const base = T.newGame("g1", 1, C);
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 2), proj("b", 2)] }} />);
    expect(screen.getAllByText("50% of new code")).toHaveLength(2);
    const b = screen.getByRole("radiogroup", { name: "b priority" });
    fireEvent.click(b.querySelector("button:last-child")!); // High
    expect(screen.getByText("40% of new code")).toBeTruthy(); // a: 2 / (2 + 3)
    expect(screen.getByText("60% of new code")).toBeTruthy();
    fireEvent.click(b.querySelector("button")!); // Pause
    expect(screen.getByText("100% of new code")).toBeTruthy();
    expect(screen.getByText("0% of new code")).toBeTruthy();
  });

  it("hides the control while only one project is unfinished", () => {
    const base = T.newGame("g1", 1, C);
    // "b" is code complete: it no longer takes a share, so "a" gets everything.
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 2), proj("b", 2, 1000)] }} />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByText(/of new code/)).toBeNull();
  });

  it("keeps the control on a lone paused project, so it can be resumed", () => {
    const base = T.newGame("g1", 1, C);
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 0)] }} />);
    fireEvent.click(screen.getByRole("radio", { name: "Normal" }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
