// @vitest-environment jsdom
// A smoke test of the whole screen with the local engine: it boots, takes the first
// contract, writes it, fixes its bug, delivers it, hires, and opens every window.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LOCAL_KEY } from "./game/api";
import { DEFAULT_CONTENT } from "./game/content";
import type { Save } from "./game/model";
import { HIRE_AFTER_CONTRACTS, xpFor } from "./game/rules";
import { newGame } from "./game/tycoon";
import { installFakeStorage } from "./test/storage";

beforeEach(() => {
  installFakeStorage();
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 820, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.DEVOLUTION_CONFIG;
});

const writeCode = () => screen.getByRole("button", { name: /^write code\s*space$/i });
const save = () => JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}");

/** A new game that has delivered its first contracts by hand, so Team is open. */
function pastTheOpening(over: Partial<Save> = {}): Save {
  const s = newGame("hiring", 1, DEFAULT_CONTENT);
  return { ...s, ...over, stats: { ...s.stats, contracts_done: HIRE_AFTER_CONTRACTS } };
}

async function boot(start?: Save) {
  if (start) localStorage.setItem(LOCAL_KEY, JSON.stringify(start));
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(<App />);
  expect(await screen.findByText("The Basement")).toBeTruthy();
  // Half an in-game day or so for the first offer to arrive.
  for (let i = 0; i < 10 && !screen.queryByText(/neighbourhood bakery/); i++)
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
}

/** Opens the contract board from the taskbar (only Projects is open at start). */
function openContracts() {
  fireEvent.click(screen.getByRole("button", { name: /^contracts/i }));
  return screen.getByLabelText("CONTRACTS.EXE");
}

describe("App", () => {
  it("boots into the Basement with only Projects open, and the board a click away", async () => {
    await boot();
    expect(screen.getAllByText(/Jan 2000/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/PROJECTS\.EXE/)).toBeTruthy();
    expect(screen.queryByLabelText("CONTRACTS.EXE")).toBeNull();
    openContracts();
    expect(screen.getByText("Landing page for a neighbourhood bakery")).toBeTruthy();
  });

  it("takes a contract, writes it, fixes the bug and gets paid", async () => {
    await boot();
    const board = openContracts();
    await act(async () => {
      fireEvent.click(within(board).getAllByRole("button", { name: /take it/i })[0]);
    });
    const projects = screen.getByLabelText(/PROJECTS\.EXE/);
    expect(within(projects).getByText("Landing page for a neighbourhood bakery")).toBeTruthy();
    for (let i = 0; i < 50; i++) fireEvent.click(writeCode());
    // The bug quiz: answer it (right or wrong, the dialog must work).
    fireEvent.click(within(projects).getAllByRole("button", { name: /fix bug/i })[0]);
    const quiz = await screen.findByRole("dialog");
    fireEvent.click(within(quiz).getAllByRole("button")[0]);
    fireEvent.click(within(quiz).getByRole("button", { name: /next|ok/i }));
    // Deliver, fixed or not. With the bug fixed it's the row's one action; with a bug left
    // it waits in the row's details, and the confirm dialog asks first.
    const deliver = () => within(projects).queryByRole("button", { name: /deliver/i });
    if (!deliver())
      fireEvent.click(within(projects).getByRole("button", { name: /neighbourhood bakery/i }));
    fireEvent.click(deliver()!);
    const confirm = screen.queryByRole("dialog");
    if (confirm) fireEvent.click(within(confirm).getByRole("button", { name: /ship anyway/i }));
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(save().stats.contracts_done).toBe(1);
    expect(save().cash).toBeGreaterThan(DEFAULT_CONTENT.balance.start_cash);
  });

  it("keeps a new studio calm and lets Borja walk the player through it", async () => {
    await boot();
    // Only the contracts and the Write key: no Team, no Upgrades, no greyed New App, no move.
    const tabs = screen.getByRole("navigation", { name: "Windows" });
    for (const name of [/^team$/i, /^upgrades$/i, /^new app/i, /^move office/i])
      expect(within(tabs).queryByRole("button", { name })).toBeNull();
    expect(within(tabs).getByRole("button", { name: /^contracts/i })).toBeTruthy();
    // Borja talks first, then the step itself stays up (and isn't repeated in Projects).
    const borja = screen.getByRole("complementary", { name: "Borja" });
    expect(within(borja).getByText("Prof. Borja")).toBeTruthy();
    const task = { name: "Take the bakery job in Contracts." };
    for (let i = 0; i < 8 && !within(borja).queryByRole("button", task); i++) {
      // The first click finishes the typing, the second moves on.
      fireEvent.click(within(borja).getByRole("button", { name: /continue/i }));
      fireEvent.click(within(borja).getByRole("button", { name: /continue/i }));
    }
    expect(within(borja).getByRole("button", task)).toBeTruthy();
    const inProjects = () => within(screen.getByLabelText(/PROJECTS\.EXE/)).queryByText(task.name);
    expect(inProjects()).toBeNull();
    // Hidden, he leaves the step to the Projects window.
    fireEvent.click(within(borja).getByRole("button", { name: /hide borja/i }));
    expect(inProjects()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /show the next step/i }));
    expect(inProjects()).toBeNull();
  });

  it("hires from the Team window and opens every window", async () => {
    await boot(pastTheOpening());
    fireEvent.click(screen.getByRole("button", { name: /^team$/i }));
    const team = screen.getByLabelText("TEAM.EXE");
    await act(async () => {
      fireEvent.click(within(team).getAllByRole("button", { name: /hire \$400/i })[0]);
    });
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(save().staff.intern).toBe(1);
    // Level 1: New App is the next window to open (greyed), the Market is still hidden.
    expect(screen.getByRole("button", { name: /^new app\s*lv 2$/i }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.queryByRole("button", { name: /^market/i })).toBeNull();
    for (const name of [/^upgrades$/i, /^contracts\s*\d*$/i]) {
      fireEvent.click(screen.getAllByRole("button", { name })[0]);
    }
    for (const name of ["News", "Stats", "Settings"])
      fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByLabelText("CONTROL.PNL")).toBeTruthy();
  });

  it("opens every window at a high studio level and lists the levels", async () => {
    const s = pastTheOpening({ xp: 1e6, cash: 1e6, staff: { intern: 1 } });
    localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App />);
    expect(await screen.findByText("The Basement")).toBeTruthy();
    for (const name of [/^new app/i, /^my apps$/i, /^upgrades/i, /^contracts/i, /^market$/i])
      fireEvent.click(screen.getAllByRole("button", { name })[0]);
    expect(screen.getByLabelText("MARKET.EXE")).toBeTruthy();
    fireEvent.click(screen.getByText(/^LV 20$/));
    expect(screen.getByText("Level 20 · Antitrust Case")).toBeTruthy();
    expect(screen.getAllByText(/^Opens Apps$/).length).toBe(1);
  });

  it("continues a saved game", async () => {
    const s = { ...newGame("saved", 1, DEFAULT_CONTENT), cash: 12345, day: 400 };
    localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App />);
    expect(await screen.findByText("$12,345")).toBeTruthy();
    expect(screen.getAllByText(/2001/).length).toBeGreaterThan(0);
  });

  it("moves office from the taskbar after a confirm, and not before it is affordable", async () => {
    const office2 = DEFAULT_CONTENT.offices.find((o) => o.number === 2)!;
    const day = (office2.year - DEFAULT_CONTENT.balance.start_year) * 360 + 1;
    // The studio is at the office's level, so only the money is missing.
    const xp = xpFor(DEFAULT_CONTENT, office2.level ?? 1);
    const s = pastTheOpening({ cash: office2.cost - 1, day, xp, staff: { intern: 1 } });
    localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<App />);
    const button = await screen.findByRole("button", { name: /^move office/i });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(screen.queryByText(`Move to ${office2.name}?`)).toBeNull();
    cleanup();

    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...s, cash: office2.cost + 1000 }));
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /^move office/i }));
    expect(screen.getByText(`Move to ${office2.name}?`)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^move for/i }));
    });
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(save().office).toBe(2);
  });

  it("ignores Space during the bug quiz: no answer picked, no code written", async () => {
    await boot();
    const board = openContracts();
    await act(async () => {
      fireEvent.click(within(board).getAllByRole("button", { name: /take it/i })[0]);
    });
    const projects = screen.getByLabelText(/PROJECTS\.EXE/);
    for (let i = 0; i < 50; i++) fireEvent.click(writeCode());
    fireEvent.click(within(projects).getAllByRole("button", { name: /fix bug/i })[0]);
    const quiz = await screen.findByRole("dialog");
    const first = within(quiz).getAllByRole("button")[0];
    first.focus();
    const before = JSON.stringify(save().projects);
    // fireEvent returns false when the default (pressing the focused button) was prevented.
    expect(fireEvent.keyDown(first, { code: "Space", key: " " })).toBe(false);
    expect(fireEvent.keyUp(first, { code: "Space", key: " " })).toBe(false);
    expect((first as HTMLButtonElement).disabled).toBe(false);
    expect(within(quiz).queryByRole("button", { name: /next|ok/i })).toBeNull();
    expect(JSON.stringify(save().projects)).toBe(before);
  });

  it("writes code with Space wherever focus is, and drops focus from the last button", async () => {
    await boot(pastTheOpening());
    openContracts();
    const clicks = () => save().stats?.clicks ?? 0;
    const before = clicks();
    const take = within(screen.getByLabelText("CONTRACTS.EXE")).getAllByRole("button", {
      name: /take it/i,
    })[0];
    take.focus();
    // Not pressed (default prevented), focus dropped, and a line of code written.
    expect(fireEvent.keyDown(take, { code: "Space", key: " " })).toBe(false);
    expect(fireEvent.keyUp(take, { code: "Space", key: " " })).toBe(false);
    expect(document.activeElement).toBe(document.body);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(clicks()).toBe(before + 1);
    expect(screen.getByLabelText("CONTRACTS.EXE")).toBeTruthy();
  });

  it("pauses with P", async () => {
    await boot();
    const day = () => save().day;
    fireEvent.keyDown(window, { code: "KeyP" });
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    const d = day();
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(day()).toBe(d);
    expect(screen.getAllByText(/paused/i).length).toBeGreaterThan(0);
  });

  it("hides every window with H or Hide UI, and the keycap still writes code", async () => {
    await boot(pastTheOpening());
    const projects = () => screen.queryByLabelText(/PROJECTS\.EXE/);
    const board = () => screen.queryByLabelText("CONTRACTS.EXE");
    openContracts();
    fireEvent.keyDown(window, { code: "KeyH" });
    expect(projects()).toBeNull();
    expect(board()).toBeNull();
    const saved = async () => {
      await act(async () => {
        vi.advanceTimersByTime(2500);
      });
      return save().stats.clicks as number;
    };
    // The Space keycap stays on the taskbar and still writes code.
    const clicks = await saved();
    for (let i = 0; i < 3; i++) fireEvent.click(writeCode());
    expect(await saved()).toBe(clicks + 3);
    // H again brings back what was open.
    fireEvent.keyDown(window, { code: "KeyH" });
    expect(projects()).toBeTruthy();
    expect(board()).toBeTruthy();
    // The taskbar button does the same, and opening any window restores them all.
    fireEvent.click(screen.getByRole("button", { name: /^hide ui$/i }));
    expect(projects()).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /^team$/i })[0]);
    expect(screen.getByLabelText("TEAM.EXE")).toBeTruthy();
    expect(projects()).toBeTruthy();
  });

  it("ignores H while typing", async () => {
    await boot();
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { code: "KeyH" });
    expect(screen.queryByLabelText(/PROJECTS\.EXE/)).toBeTruthy();
    input.remove();
  });
  it("says Catalog offline where you buy while catalog is down, and drops it when it's back", async () => {
    const start = pastTheOpening({ id: "g1" });
    let catalogUp = false;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        if (url.startsWith("http://cat")) {
          if (!catalogUp) throw new TypeError("network");
          return json(DEFAULT_CONTENT);
        }
        if (url.endsWith("/saves") && init.method === "POST")
          return json({ id: "g1", revision: 1, save: start }, 201);
        if (url.includes("/saves/")) return json({ id: "g1", revision: 1, save: start });
        return json({});
      }),
    );
    window.DEVOLUTION_CONFIG = {
      progressionUrl: "http://prog",
      catalogUrl: "http://cat",
      engine: "http",
    };
    try {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      render(<App />);
      expect(await screen.findByText("The Basement")).toBeTruthy();
      // Not a toast: the game itself keeps going.
      expect(screen.queryByText(/catalog offline/i)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^team$/i }));
      expect(within(screen.getByLabelText("TEAM.EXE")).getByText(/catalog offline/i)).toBeTruthy();
      fireEvent.click(screen.getAllByRole("button", { name: /^upgrades$/i })[0]);
      expect(screen.getAllByText(/catalog offline/i).length).toBeGreaterThan(0);
      // Catalog wakes up: the next background retry picks it up and the note goes.
      catalogUp = true;
      await act(async () => {
        vi.advanceTimersByTime(16_000);
      });
      expect(screen.queryByText(/catalog offline/i)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
