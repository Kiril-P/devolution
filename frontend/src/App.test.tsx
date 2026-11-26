// @vitest-environment jsdom
// A smoke test of the whole screen with the local engine: it boots, takes clicks,
// hires, buys, switches windows and builds the next stage, without throwing.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { DEFAULT_CATALOG } from "./game/defaults";
import { newGame, toGameState } from "./game/economy";
import { installFakeStorage } from "./test/storage";

const SAVE = "devolution.localGame.v1";

beforeEach(() => {
  installFakeStorage();
  // jsdom has no matchMedia; the scene only asks about reduced motion.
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
  vi.unstubAllGlobals();
  delete window.DEVOLUTION_CONFIG;
});

// The keycap ("Write code" + "Space"), not the founder's desk.
const writeCode = () => screen.getByRole("button", { name: /^write code\s*space$/i });

describe("App", () => {
  it("boots into the Basement with the HUD and the job board", async () => {
    render(<App />);
    expect(await screen.findByText("The Basement")).toBeTruthy();
    expect(screen.getByText("DEVOLUTION", { selector: "h1" })).toBeTruthy();
    expect(screen.getByLabelText("JOBS.EXE")).toBeTruthy();
    expect(screen.getByText("Fix my WordPress")).toBeTruthy();
  });

  it("takes a job, writes it, and gets paid when it ships", async () => {
    render(<App />);
    await screen.findByText("Fix my WordPress");
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /^take$/i })[0]);
    });
    expect(await screen.findByText("In progress · Your nephew")).toBeTruthy();
    // Clicking alone earns nothing: cash only comes when the job ships (40 LoC).
    for (let i = 0; i < 40; i++) fireEvent.click(writeCode());
    // The clicks are sent in the 2 s flush; the job ships on the way in.
    const save = () => JSON.parse(localStorage.getItem(SAVE) ?? "{}");
    await vi.waitFor(() => expect(save().cash).toBeGreaterThan(0), { timeout: 4000 });
    expect(save().studio.delivered).toBe(1);
  });

  it("hires an intern who shows up on the TV", async () => {
    localStorage.setItem(SAVE, JSON.stringify({ ...newGame("t", Date.now()), cash: 100 }));
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /roster/i, pressed: false }));
    const hire = screen.getAllByRole("button", { name: /\$15/ })[0];
    await act(async () => {
      fireEvent.click(hire);
    });
    expect(await screen.findByLabelText("1 hired")).toBeTruthy();
    // A remote intern is a video tile on the wall TV.
    expect(document.querySelectorAll(".tile").length).toBe(1);
  });

  it("switches windows from the taskbar", async () => {
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /upgrades/i, pressed: false }));
    expect(await screen.findByLabelText("UPGRADES.EXE")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /stats/i, pressed: false }));
    expect(await screen.findByLabelText("STATS.TXT")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /settings/i, pressed: false }));
    expect(await screen.findByText("Save postcard")).toBeTruthy();
  });

  it("asks before starting over", async () => {
    localStorage.setItem(SAVE, JSON.stringify({ ...newGame("t", Date.now()), loc: 500 }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /settings/i, pressed: false }));
    fireEvent.click(await screen.findByText("Start over"));
    expect(confirm).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(SAVE) ?? "{}").loc).toBe(500);
    confirm.mockRestore();
  });

  it("buys an upgrade with lines of code", async () => {
    localStorage.setItem(SAVE, JSON.stringify({ ...newGame("t", Date.now()), loc: 500 }));
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /upgrades/i, pressed: false }));
    const buy = await screen.findAllByRole("button", { name: /^\s*50\s*$/ });
    await act(async () => {
      fireEvent.click(buy[0]);
    });
    expect(document.querySelector(".chips")).toBeTruthy();
  });

  it("builds the Garage: moving day, then the new room", async () => {
    localStorage.setItem(SAVE, JSON.stringify({ ...newGame("t", Date.now()), cash: 600 }));
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /^build$/i, pressed: false }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /build.*\$500/i }));
    });
    expect(await screen.findByText(/moving day · stage/i)).toBeTruthy();
    expect(screen.getAllByText("The Garage").length).toBeGreaterThan(0);
  });

  it("starts a fresh moving day when a second stage is built during the first", async () => {
    localStorage.setItem(SAVE, JSON.stringify({ ...newGame("t", Date.now()), cash: 7_000 }));
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /^build$/i, pressed: false }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /build.*\$500/i }));
    });
    expect(await screen.findByText(/moving day · stage 2/i)).toBeTruthy();
    const first = document.querySelector(".moving");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /build.*\$6,000/i }));
    });
    expect(await screen.findByText(/moving day · stage 3/i)).toBeTruthy();
    // A new element, so its animation starts from the beginning instead of the first one's fade.
    expect(document.querySelector(".moving")).not.toBe(first);
  });

  // With reduced motion he is already standing there, so the tests don't wait for the walk.
  const reducedMotion = () =>
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
  const professorSays = (opts?: { timeout: number }) =>
    screen.findByRole("button", { name: /^borja:/i }, opts);

  it("opens with the professor's assignment, once per game", async () => {
    reducedMotion();
    const { unmount } = render(<App />);
    expect((await professorSays()).textContent).toMatch(/crash course/i);
    // The tour points at the Jobs board first.
    expect(document.querySelector(".game")?.getAttribute("data-tour")).toBe("jobs");
    fireEvent.click(await professorSays());
    expect(document.querySelector(".game")?.getAttribute("data-tour")).toBe("write");
    // Skip jumps to the assignment.
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect((await professorSays()).textContent).toMatch(/Halting Problem detector/);
    expect(document.querySelector(".game")?.hasAttribute("data-tour")).toBe(false);
    // Space moves him on too, instead of writing code.
    fireEvent.keyDown(document.body, { code: "Space" });
    expect((await professorSays()).textContent).toMatch(/hexillion/);
    fireEvent.click(await professorSays());
    fireEvent.click(await professorSays());
    // He walks out (at once, with reduced motion).
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: /^borja:/i })).toBeNull());
    expect(document.querySelector(".scene__prof")).toBeNull();
    unmount();
    render(<App />);
    await screen.findByText("The Basement");
    expect(screen.queryByRole("button", { name: /^borja:/i })).toBeNull();
  });

  it("lets Space write code while he walks in, and only moves him on once he talks", async () => {
    render(<App />);
    await screen.findByText("The Basement");
    await vi.waitFor(() => expect(document.querySelector(".scene__prof")).not.toBeNull());
    // Mashing Space during the walk-in writes code and skips nothing.
    for (let i = 0; i < 5; i++) fireEvent.keyDown(document.body, { code: "Space" });
    expect(screen.queryByRole("button", { name: /^borja:/i })).toBeNull();
    const bubble = await professorSays({ timeout: 5000 });
    expect(bubble.textContent).toMatch(/crash course/i);
    expect(bubble.textContent).toMatch(/1\/9/);
  });

  it("keeps the professor out of moving day", async () => {
    reducedMotion();
    const game = { ...newGame("t", Date.now()), cash: 600 };
    localStorage.setItem(SAVE, JSON.stringify(game));
    localStorage.setItem(
      "devolution.professor.v1",
      JSON.stringify({ game: game.id, seen: ["intro"] }),
    );
    render(<App />);
    await screen.findByText("The Basement");
    fireEvent.click(screen.getByRole("button", { name: /^build$/i, pressed: false }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /build.*\$500/i }));
    });
    expect(await screen.findByText(/moving day · stage/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^borja:/i })).toBeNull();
    expect((await professorSays({ timeout: 5000 })).textContent).toMatch(/garage/i);
  });

  it("dims the office when payroll has bounced", async () => {
    const g = newGame("t", Date.now());
    g.stage = 2;
    g.cash = 0;
    g.tiers["junior-dev"] = {
      name: "Junior Developer",
      quantity: 3,
      lps: 10,
      wage: 3.5,
      home_stage: 3,
      global_mult: 1,
    };
    localStorage.setItem(SAVE, JSON.stringify(g));
    render(<App />);
    expect(await screen.findByText("Payroll bounced")).toBeTruthy();
    expect(document.querySelector(".game--quiet")).toBeTruthy();
  });
});

describe("App with the HTTP engine", () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  /** Route fetches: progression and catalog each either answer or are down. */
  function serve(progression: "up" | "down", catalog: "up" | "down") {
    window.DEVOLUTION_CONFIG = {
      progressionUrl: "http://prog",
      catalogUrl: "http://cat",
      engine: "http",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const up = url.startsWith("http://prog") ? progression : catalog;
        if (up === "down") throw new TypeError("Failed to fetch");
        if (url === "http://cat/catalog") return json(200, DEFAULT_CATALOG);
        return json(201, toGameState({ ...newGame("g1", Date.now()), cash: 600 }));
      }),
    );
  }

  it("says the servers are waking up instead of a blank screen", async () => {
    serve("down", "up");
    render(<App />);
    expect(await screen.findByText(/Servers are waking up/)).toBeTruthy();
  });

  it("still plays when catalog is down, with buying paused", async () => {
    serve("up", "down");
    render(<App />);
    await screen.findByText("The Basement");
    expect(screen.getByText(/Catalog offline\. Hiring/)).toBeTruthy();
    const hire = screen.getAllByRole("button", { name: /\$15/ })[0] as HTMLButtonElement;
    expect(hire.disabled).toBe(true);
    expect(writeCode()).toBeTruthy();
  });
});
