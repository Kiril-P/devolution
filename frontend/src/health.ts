export type HealthState = "checking" | "ok" | "degraded" | "offline";

/** Map a /health fetch outcome to what the UI shows (spec §3, §8). */
export function healthFromResponse(status: number | null): HealthState {
  if (status === null) return "offline";
  if (status === 200) return "ok";
  return "degraded";
}

export async function checkHealth(baseUrl: string, timeoutMs = 5000): Promise<HealthState> {
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    return healthFromResponse(res.status);
  } catch {
    return healthFromResponse(null);
  }
}
