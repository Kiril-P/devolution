import { ApiError } from "../game/api";
import type { ApiErrorBody, Catalog } from "../game/types";

/** The three catalog resources the editor changes (spec §5). */
export type Resource = "tiers" | "upgrades" | "stages";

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

  getCatalog(): Promise<Catalog> {
    return this.request("GET", "/catalog") as Promise<Catalog>;
  }

  create(resource: Resource, body: object, adminKey: string) {
    return this.request("POST", `/${resource}`, body, adminKey);
  }

  update(resource: Resource, key: string | number, body: object, adminKey: string) {
    return this.request("PUT", `/${resource}/${encodeURIComponent(key)}`, body, adminKey);
  }

  remove(resource: Resource, key: string, adminKey: string) {
    return this.request("DELETE", `/${resource}/${encodeURIComponent(key)}`, undefined, adminKey);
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
      throw new ApiError("offline", "Can't reach the catalog service. Is it running?", 0);
    }
    if (res.status === 204) return null;
    const data: unknown = await res.json().catch(() => null);
    if (res.ok) return data;
    const err = data as Partial<ApiErrorBody> | null;
    throw new ApiError(
      err?.error ?? "http_error",
      err?.message ?? `Catalog answered ${res.status}.`,
      res.status,
    );
  }
}
