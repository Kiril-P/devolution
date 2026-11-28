// @vitest-environment jsdom
// The per-project priority control (four buttons, not a range input) and the split bar
// that shows what it does to every project's share.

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

/** Opens a project row, where its priority control lives. */
const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** The split bar's segments, left to right. */
const split = () => [...document.querySelectorAll(".split__part")].map((el) => el.textContent);

describe("PrioritySwitch", () => {
  it("shows one option per level with the current one checked", () => {
    render(<PrioritySwitch name="Site" level={2} onChange={() => {}} />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual([...T.PRIORITIES]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "false",
      "true",
      "false",
    ]);
    expect(screen.getByText("Normal")).toBeTruthy();
  });

  it("sets the level that was clicked, and ignores the one already set", () => {
    const onChange = vi.fn();
    render(<PrioritySwitch name="Site" level={2} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "High" }));
    fireEvent.click(screen.getByRole("radio", { name: "Normal" }));
    fireEvent.click(screen.getByRole("radio", { name: "Pause" }));
    expect(onChange.mock.calls).toEqual([[3], [0]]);
  });

  it("uses buttons, not a range input, so a focused control never swallows Space", () => {
    render(<PrioritySwitch name="Site" level={1} onChange={() => {}} />);
    expect(document.querySelector("input")).toBeNull();
    for (const r of screen.getAllByRole("radio")) expect(r.tagName).toBe("BUTTON");
  });

  it("drives a project's priority from its open row", () => {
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
    expect(split()).toEqual(["75%", "25%"]);
    // Closed rows keep it out of the way; one row opens at a time.
    expect(screen.queryByRole("radiogroup")).toBeNull();
    open("b");
    fireEvent.click(screen.getByRole("radio", { name: "Pause" }));
    expect(onPriority).toHaveBeenCalledWith("b", 0);
    open("a");
    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
    expect(screen.getByRole("radiogroup", { name: "a priority" })).toBeTruthy();
  });

  it("moves every project's share on the one split bar when a priority changes", () => {
    const base = T.newGame("g1", 1, C);
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 2), proj("b", 2)] }} />);
    expect(split()).toEqual(["50%", "50%"]);
    open("b");
    fireEvent.click(screen.getByRole("radio", { name: "High" }));
    expect(split()).toEqual(["40%", "60%"]); // a: 2 / (2 + 3)
    fireEvent.click(screen.getByRole("radio", { name: "Pause" }));
    expect(split()).toEqual(["100%"]);
  });

  it("hides the split and the control while only one project is unfinished", () => {
    const base = T.newGame("g1", 1, C);
    // "b" is code complete: it no longer takes a share, so "a" gets everything.
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 2), proj("b", 2, 1000)] }} />);
    expect(split()).toEqual([]);
    open("a");
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("keeps the control on a lone paused project, so it can be resumed", () => {
    const base = T.newGame("g1", 1, C);
    render(<LiveProjects initial={{ ...base, projects: [proj("a", 0)] }} />);
    open("a");
    fireEvent.click(screen.getByRole("radio", { name: "Normal" }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
