// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../game/api";
import { DEFAULT_CATALOG } from "../game/defaults";
import type { Catalog } from "../game/types";
import type { CatalogClient } from "./client";
import Editor from "./Editor";

function fakeClient(overrides: Partial<Record<keyof CatalogClient, unknown>> = {}) {
  const catalog: Catalog = structuredClone(DEFAULT_CATALOG);
  return {
    getCatalog: vi.fn(async () => catalog),
    create: vi.fn(async () => ({})),
    update: vi.fn(async () => ({})),
    remove: vi.fn(async () => null),
    ...overrides,
  } as unknown as CatalogClient &
    Record<"getCatalog" | "create" | "update" | "remove", ReturnType<typeof vi.fn>>;
}

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function enterKey(key = "secret") {
  fireEvent.change(screen.getByLabelText(/needed to save/), { target: { value: key } });
  fireEvent.click(screen.getByRole("button", { name: "Use key" }));
}

async function openTier(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
}

describe("Editor", () => {
  it("lists tiers, upgrades and stages; stages can only be edited", async () => {
    render(<Editor client={fakeClient()} />);
    expect(await screen.findByText("Unpaid Intern")).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ New tier" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Upgrades" }));
    expect(screen.getByText("Mechanical Keyboard")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Stages" }));
    expect(screen.queryByRole("button", { name: /\+ New/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /The Garage/ }));
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("asks for the admin key once and sends it with a save", async () => {
    const client = fakeClient();
    render(<Editor client={client} />);
    await openTier("Junior Developer");
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);

    enterKey();
    expect(sessionStorage.getItem("devolution.adminKey")).toBe("secret");
    fireEvent.change(screen.getByLabelText(/LoC \/ s/), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Saved junior-dev.");
    const [resource, key, body, adminKey] = client.update.mock.calls[0];
    expect([resource, key, adminKey]).toEqual(["tiers", "junior-dev", "secret"]);
    expect(body).toMatchObject({ lps: 12, name: "Junior Developer" });
    expect(body).not.toHaveProperty("id");
    // The list is reloaded from the server after a write.
    expect(client.getCatalog).toHaveBeenCalledTimes(2);
  });

  it("remembers the key from sessionStorage", async () => {
    sessionStorage.setItem("devolution.adminKey", "kept");
    render(<Editor client={fakeClient()} />);
    expect(await screen.findByText("Admin key set for this tab.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Forget key" }));
    expect(sessionStorage.getItem("devolution.adminKey")).toBeNull();
    expect(screen.getByLabelText(/needed to save/)).toBeTruthy();
  });

  it("shows a validation error next to its field", async () => {
    const message = "cost_growth must be between 1.0 and 3.0.";
    const client = fakeClient({
      update: vi.fn().mockRejectedValue(new ApiError("validation_error", message, 422)),
    });
    render(<Editor client={client} />);
    await openTier("Junior Developer");
    enterKey();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const input = await screen.findByLabelText(/Cost growth/);
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    const field = input.closest(".editor__field") as HTMLElement;
    expect(within(field).getByText(message)).toBeTruthy();
  });

  it("clears a wrong key on 401 and says so", async () => {
    const client = fakeClient({
      update: vi.fn().mockRejectedValue(new ApiError("admin_key_required", "nope", 401)),
    });
    render(<Editor client={client} />);
    await openTier("Junior Developer");
    enterKey("bad");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/Wrong admin key/)).toBeTruthy();
    expect(sessionStorage.getItem("devolution.adminKey")).toBeNull();
  });

  it("shows other errors under the form", async () => {
    const client = fakeClient({
      create: vi
        .fn()
        .mockRejectedValue(
          new ApiError("upgrade_exists", "A upgrade with id x already exists.", 409),
        ),
    });
    render(<Editor client={client} />);
    enterKey();
    fireEvent.click(await screen.findByRole("tab", { name: "Upgrades" }));
    fireEvent.click(screen.getByRole("button", { name: "+ New upgrade" }));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already exists/);
  });

  it("creates an upgrade and deletes it after confirming", async () => {
    const client = fakeClient();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    render(<Editor client={client} />);
    enterKey();
    fireEvent.click(await screen.findByRole("tab", { name: "Upgrades" }));
    fireEvent.click(screen.getByRole("button", { name: "+ New upgrade" }));
    fireEvent.change(screen.getByLabelText(/^Id/), { target: { value: "rubber-duck" } });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Rubber Duck" } });
    fireEvent.change(screen.getByLabelText(/Cost \(LoC\)/), { target: { value: "75" } });
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Created rubber-duck.")).toBeTruthy();
    expect(client.create.mock.calls[0][1]).toMatchObject({
      id: "rubber-duck",
      category: "hardware",
      required_stage: 1,
      cost_loc: 75,
      effect: "click_add",
      target_tier: null,
      value: 2,
    });

    fireEvent.click(screen.getByRole("button", { name: /Mechanical Keyboard/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Deleted mech-keyboard.")).toBeTruthy();
    expect(client.remove).toHaveBeenCalledWith("upgrades", "mech-keyboard", "secret");
  });

  it("does nothing when the delete is cancelled", async () => {
    const client = fakeClient();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    render(<Editor client={client} />);
    enterKey();
    await openTier("Mike");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(client.remove).not.toHaveBeenCalled();
  });

  it("shows a retry banner when catalog can't be reached", async () => {
    const getCatalog = vi
      .fn()
      .mockRejectedValueOnce(new ApiError("offline", "Can't reach the catalog service.", 0))
      .mockResolvedValue(structuredClone(DEFAULT_CATALOG));
    render(<Editor client={fakeClient({ getCatalog })} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Can't reach/);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Unpaid Intern")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Editor with an unexpected error", () => {
  it("shows a message instead of an unhandled rejection", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = fakeClient({ update: vi.fn().mockRejectedValue(new TypeError("boom")) });
    render(<Editor client={client} />);
    await openTier("Junior Developer");
    enterKey();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Something went wrong/);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
