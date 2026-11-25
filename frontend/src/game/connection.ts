import { ApiError } from "./api";

// How the game behaves when progression can't be reached (spec §8 "Cold start").
// Pure functions, so the rules can be tested without timers or a network.

/** What the screen says about the progression service. */
export type Connection = "connecting" | "ok" | "waking" | "offline";

/** Wait before retry number 1, 2, 3, …; the last value repeats. */
export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 15_000, 30_000];

/**
 * After this many failures in a row (about 90 s of retries) the screen stops saying
 * "waking up" and says "offline". It keeps retrying every 30 s either way.
 */
export const OFFLINE_AFTER_FAILURES = 6;

export function retryDelay(failures: number): number {
  const i = Math.min(Math.max(failures - 1, 0), RETRY_DELAYS_MS.length - 1);
  return RETRY_DELAYS_MS[i];
}

export function connectionState(failures: number, loaded: boolean): Connection {
  if (failures === 0) return loaded ? "ok" : "connecting";
  return failures < OFFLINE_AFTER_FAILURES ? "waking" : "offline";
}

/**
 * True when progression itself is unreachable or still starting: a failed fetch, or a
 * 502/503/504 (Container App cold start, `db_unavailable`). `catalog_unavailable` is a
 * 503 too, but progression answered it, so it doesn't count.
 */
export function isUnreachable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  if (e.code === "catalog_unavailable") return false;
  return e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504;
}

/**
 * Whether a click batch that failed with `e` should be sent again. `POST /code` isn't
 * idempotent (spec §6), so only a 503, which the server sends before touching the game,
 * is safe to resend. A network error or timeout may have been applied: drop the batch.
 */
export function shouldResendClicks(e: unknown): boolean {
  return e instanceof ApiError && e.status === 503;
}
