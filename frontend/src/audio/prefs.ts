// Mute preference: a tiny external store persisted to localStorage.

export const MUTE_KEY = "devolution.audio.muted";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage if it exists and can be touched, otherwise null (SSR, tests, blocked storage). */
export function browserStorage(): KeyValueStorage | null {
  try {
    if (typeof window === "undefined" || typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export interface MuteStore {
  get(): boolean;
  set(on: boolean): void;
  subscribe(listener: () => void): () => void;
}

export function createMuteStore(storage: KeyValueStorage | null): MuteStore {
  let muted = false;
  try {
    const raw = storage?.getItem(MUTE_KEY);
    muted = raw === "1" || raw === "true";
  } catch {
    // Unreadable storage: fall back to the default (not muted).
  }
  const listeners = new Set<() => void>();

  return {
    get: () => muted,
    set(on: boolean) {
      if (on === muted) return;
      muted = on;
      try {
        storage?.setItem(MUTE_KEY, on ? "1" : "0");
      } catch {
        // Quota or privacy mode: keep the in-memory value.
      }
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
