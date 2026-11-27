/** The definition kinds catalog stores (services/catalog, `GET /definitions/{kind}`). */
export const KINDS = [
  "balance",
  "role",
  "office",
  "upgrade",
  "genre",
  "topic",
  "platform",
  "feature",
  "contract",
  "rival",
  "event",
  "challenge",
  "achievement",
] as const;
export type Kind = (typeof KINDS)[number];

/** One definition as JSON: the shapes in game/model.ts, kept as plain objects here. */
export type Item = Record<string, unknown>;

/** A non-2xx answer from catalog, with its `{error, message}` body (spec §3). */
export class CatalogError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CatalogError";
  }
}

const KEY_STORAGE = "devolution.adminKey";

/** The admin key lives in sessionStorage: asked for once, gone when the tab closes. */
export function readAdminKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveAdminKey(key: string) {
  try {
    if (key) sessionStorage.setItem(KEY_STORAGE, key);
    else sessionStorage.removeItem(KEY_STORAGE);
  } catch {
    // Storage blocked: the key still works for this page, it just isn't remembered.
  }
}

/** Talks to catalog only, so the editor keeps working while progression is down. */
export class CatalogClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 10_000,
  ) {}

  list(kind: Kind): Promise<Item[]> {
    return this.request("GET", `/definitions/${kind}`) as Promise<Item[]>;
  }

  create(kind: Kind, item: Item, adminKey: string) {
    return this.request("POST", `/definitions/${kind}`, item, adminKey);
  }

  update(kind: Kind, id: string, item: Item, adminKey: string) {
    return this.request("PUT", `/definitions/${kind}/${encodeURIComponent(id)}`, item, adminKey);
  }

  remove(kind: Kind, id: string, adminKey: string) {
    const path = `/definitions/${kind}/${encodeURIComponent(id)}`;
    return this.request("DELETE", path, undefined, adminKey);
  }

  private async request(
    method: string,
    path: string,
    body?: object,
    adminKey?: string,
  ): Promise<unknown> {
    const headers: Record<string, string> = {};
    if (body) headers["Content-Type"] = "application/json";
    if (adminKey !== undefined) headers["X-Admin-Key"] = adminKey;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new CatalogError("offline", "Can't reach the catalog service. Is it running?", 0);
    }
    if (res.status === 204) return null;
    const data: unknown = await res.json().catch(() => null);
    if (res.ok) return data;
    const err = data as { error?: string; message?: string } | null;
    throw new CatalogError(
      err?.error ?? "http_error",
      err?.message ?? `Catalog answered ${res.status}.`,
      res.status,
    );
  }
}
