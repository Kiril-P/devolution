import { describe, expect, it, vi } from "vitest";
import { MUTE_KEY, createMuteStore } from "./prefs";
import type { KeyValueStorage } from "./prefs";

function fakeStorage(
  initial: Record<string, string> = {},
): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("mute store", () => {
  it("defaults to not muted", () => {
    expect(createMuteStore(fakeStorage()).get()).toBe(false);
    expect(createMuteStore(null).get()).toBe(false);
  });

  it("reads and persists the preference", () => {
    const storage = fakeStorage({ [MUTE_KEY]: "1" });
    const store = createMuteStore(storage);
    expect(store.get()).toBe(true);
    store.set(false);
    expect(storage.data[MUTE_KEY]).toBe("0");
    expect(createMuteStore(storage).get()).toBe(false);
  });

  it("notifies subscribers only on change, and unsubscribes", () => {
    const store = createMuteStore(fakeStorage());
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.set(true);
    store.set(true);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    store.set(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("survives storage that throws", () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const store = createMuteStore(broken);
    expect(store.get()).toBe(false);
    expect(() => store.set(true)).not.toThrow();
    expect(store.get()).toBe(true);
  });
});
