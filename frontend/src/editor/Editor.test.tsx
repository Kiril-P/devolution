// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogError, type CatalogClient, type Item, type Kind } from "./client";
import Editor from "./Editor";

const DATA: Partial<Record<Kind, Item[]>> = {
  balance: [{ start_cash: 2000, board_size: 3 }],
  role: [
    { id: "intern", name: "Intern", hire: 400, order: 10 },
    { id: "junior-dev", name: "Junior Developer", hire: 2500, order: 20 },
  ],
  contract: [{ id: "bakery-landing", title: "Landing page for a bakery", tier: "small" }],
};

function fakeClient(overrides: Partial<Record<keyof CatalogClient, unknown>> = {}) {
  const data = structuredClone(DATA);
  return {
    list: vi.fn(async (kind: Kind) => data[kind] ?? []),
    create: vi.fn(async () => ({})),
    update: vi.fn(async () => ({})),
    remove: vi.fn(async () => null),
    ...overrides,
  } as unknown as CatalogClient &
    Record<"list" | "create" | "update" | "remove", ReturnType<typeof vi.fn>>;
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

async function open(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
}

function pickKind(kind: Kind) {
  fireEvent.change(screen.getByLabelText("Definitions"), { target: { value: kind } });
}

function json(): HTMLTextAreaElement {
  return screen.getByLabelText(/^JSON/) as HTMLTextAreaElement;
}

function typeJson(value: unknown) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  fireEvent.change(json(), { target: { value: text } });
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

describe("Editor", () => {
  it("lists roles first and switches kinds", async () => {
    const client = fakeClient();
    render(<Editor client={client} />);
    expect(await screen.findByText("Intern")).toBeTruthy();
    expect(screen.getByText("junior-dev")).toBeTruthy();
    expect(button("+ New role")).toBeTruthy();

    pickKind("contract");
    expect(await screen.findByText("Landing page for a bakery")).toBeTruthy();
    expect(client.list).toHaveBeenLastCalledWith("contract");
    expect(button("+ New contract")).toBeTruthy();
  });

  it("shows the item as pretty JSON and saves it with the admin key", async () => {
    const client = fakeClient();
    render(<Editor client={client} />);
    await open("Junior Developer");
    expect(json().value).toBe(JSON.stringify(DATA.role![1], null, 2));
    expect(button("Save").disabled).toBe(true);

    enterKey();
    expect(sessionStorage.getItem("devolution.adminKey")).toBe("secret");
    const changed = { ...DATA.role![1], hire: 3000 };
    typeJson(changed);
    fireEvent.click(button("Save"));

    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Saved junior-dev.");
    expect(client.update).toHaveBeenCalledWith("role", "junior-dev", changed, "secret");
    // The list is reloaded from the server after a write.
    expect(client.list).toHaveBeenCalledTimes(2);
  });

  it("checks the JSON before sending it", async () => {
    const client = fakeClient();
    render(<Editor client={client} />);
    enterKey();
    await open("Intern");
    typeJson("{ not json");
    expect(screen.getByText(/Not valid JSON/)).toBeTruthy();
    expect(json().getAttribute("aria-invalid")).toBe("true");
    expect(button("Save").disabled).toBe(true);
    fireEvent.submit(json().closest("form")!);
    expect(client.update).not.toHaveBeenCalled();

    typeJson([1, 2]);
    expect(screen.getByText(/must be a JSON object/)).toBeTruthy();
    typeJson(DATA.role![0]);
    expect(screen.queryByText(/must be a JSON object/)).toBeNull();
    expect(button("Save").disabled).toBe(false);
  });

  it("remembers the key from sessionStorage", async () => {
    sessionStorage.setItem("devolution.adminKey", "kept");
    render(<Editor client={fakeClient()} />);
    expect(await screen.findByText("Admin key set for this tab.")).toBeTruthy();
    fireEvent.click(button("Forget key"));
    expect(sessionStorage.getItem("devolution.adminKey")).toBeNull();
    expect(screen.getByLabelText(/needed to save/)).toBeTruthy();
  });

  it("shows the server's validation message under the JSON", async () => {
    const message = "hire must be a number >= 0.";
    const client = fakeClient({
      update: vi.fn().mockRejectedValue(new CatalogError("validation_error", message, 422)),
    });
    render(<Editor client={client} />);
    await open("Intern");
    enterKey();
    fireEvent.click(button("Save"));

    expect((await screen.findByRole("alert")).textContent).toBe(message);
    await waitFor(() => expect(json().getAttribute("aria-invalid")).toBe("true"));
  });

  it("clears a wrong key on 401 and says so", async () => {
    const client = fakeClient({
      update: vi.fn().mockRejectedValue(new CatalogError("admin_key_required", "nope", 401)),
    });
    render(<Editor client={client} />);
    await open("Intern");
    enterKey("bad");
    fireEvent.click(button("Save"));

    expect(await screen.findByText(/Wrong admin key/)).toBeTruthy();
    expect(sessionStorage.getItem("devolution.adminKey")).toBeNull();
  });

  it("creates from a copy of the first item, then deletes after confirming", async () => {
    const client = fakeClient();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    render(<Editor client={client} />);
    enterKey();
    await screen.findByText("Intern");
    fireEvent.click(button("+ New role"));
    expect(JSON.parse(json().value)).toEqual({ ...DATA.role![0], id: "" });
    // A blank id is caught before sending.
    expect(screen.getByText(/needs an "id"/)).toBeTruthy();
    expect(button("Create").disabled).toBe(true);

    const fresh = { ...DATA.role![0], id: "pair-programmer", name: "Pair Programmer" };
    typeJson(fresh);
    fireEvent.click(button("Create"));
    expect(await screen.findByText("Created pair-programmer.")).toBeTruthy();
    expect(client.create).toHaveBeenCalledWith("role", fresh, "secret");

    await open("Intern");
    fireEvent.click(button("Delete"));
    expect(await screen.findByText("Deleted intern.")).toBeTruthy();
    expect(client.remove).toHaveBeenCalledWith("role", "intern", "secret");
  });

  it("shows a 409 under the form", async () => {
    const client = fakeClient({
      create: vi
        .fn()
        .mockRejectedValue(
          new CatalogError("definition_exists", "A role with id intern already exists.", 409),
        ),
    });
    render(<Editor client={client} />);
    enterKey();
    await screen.findByText("Intern");
    fireEvent.click(button("+ New role"));
    typeJson(DATA.role![0]);
    fireEvent.click(button("Create"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already exists/);
  });

  it("does nothing when the delete is cancelled", async () => {
    const client = fakeClient();
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    render(<Editor client={client} />);
    enterKey();
    await open("Intern");
    fireEvent.click(button("Delete"));
    expect(client.remove).not.toHaveBeenCalled();
  });

  it("edits balance with PUT default and offers no new or delete", async () => {
    const client = fakeClient();
    render(<Editor client={client} />);
    enterKey();
    await screen.findByText("Intern");
    pickKind("balance");
    await open("Balance");
    expect(screen.queryByRole("button", { name: /\+ New/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    typeJson({ start_cash: 5000, board_size: 3 });
    fireEvent.click(button("Save"));
    expect(await screen.findByText("Saved default.")).toBeTruthy();
    expect(client.update).toHaveBeenCalledWith(
      "balance",
      "default",
      { start_cash: 5000, board_size: 3 },
      "secret",
    );
  });

  it("shows a retry banner when catalog can't be reached", async () => {
    const list = vi
      .fn()
      .mockRejectedValueOnce(new CatalogError("offline", "Can't reach the catalog service.", 0))
      .mockResolvedValue(structuredClone(DATA.role));
    render(<Editor client={fakeClient({ list })} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Can't reach/);
    fireEvent.click(button("Retry"));
    expect(await screen.findByText("Intern")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ignores a slow answer for a kind the user already left", async () => {
    let answerRoles: (items: Item[]) => void = () => {};
    const list = vi.fn((kind: Kind) =>
      kind === "role"
        ? new Promise<Item[]>((resolve) => (answerRoles = resolve))
        : Promise.resolve(structuredClone(DATA[kind] ?? [])),
    );
    render(<Editor client={fakeClient({ list })} />);
    pickKind("contract");
    expect(await screen.findByText("Landing page for a bakery")).toBeTruthy();
    answerRoles(structuredClone(DATA.role!));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Intern")).toBeNull();
  });
});

describe("Editor with an unexpected error", () => {
  it("shows a message instead of an unhandled rejection", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = fakeClient({ update: vi.fn().mockRejectedValue(new TypeError("boom")) });
    render(<Editor client={client} />);
    await open("Junior Developer");
    enterKey();
    fireEvent.click(button("Save"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Something went wrong/);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
