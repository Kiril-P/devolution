export type Engine = "local" | "http";

export interface AppConfig {
  progressionUrl: string;
  catalogUrl: string;
  /**
   * "http" talks to the services; "local" runs the rules in the browser. Deployments set
   * it in public/config.js (CD and compose use "http"; set "local" there to work on the UI
   * without the backend). Without a config, e.g. in tests, the game runs locally.
   */
  engine: Engine;
}

declare global {
  interface Window {
    DEVOLUTION_CONFIG?: Partial<AppConfig>;
  }
}

const FALLBACK: AppConfig = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
  engine: "local",
};

/** Service URLs from public/config.js, loaded before the app (spec §8). */
export function getConfig(): AppConfig {
  const fromWindow = window.DEVOLUTION_CONFIG ?? {};
  return {
    progressionUrl: stripSlash(fromWindow.progressionUrl ?? FALLBACK.progressionUrl),
    catalogUrl: stripSlash(fromWindow.catalogUrl ?? FALLBACK.catalogUrl),
    engine:
      fromWindow.engine === "http" || fromWindow.engine === "local"
        ? fromWindow.engine
        : FALLBACK.engine,
  };
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
