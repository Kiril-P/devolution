export type Engine = "local" | "http";

export interface AppConfig {
  progressionUrl: string;
  catalogUrl: string;
  /**
   * "http" keeps the save in progression (definitions from catalog); "local" keeps it in
   * the browser. The rules always run in the browser. Deployments set it in
   * public/config.js; ?engine=local in the page URL overrides it. Without a config, e.g.
   * in tests, the game runs locally.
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
  const override = new URLSearchParams(window.location.search).get("engine");
  const engine = override ?? fromWindow.engine;
  return {
    progressionUrl: stripSlash(fromWindow.progressionUrl ?? FALLBACK.progressionUrl),
    catalogUrl: stripSlash(fromWindow.catalogUrl ?? FALLBACK.catalogUrl),
    engine: engine === "http" || engine === "local" ? engine : FALLBACK.engine,
  };
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
