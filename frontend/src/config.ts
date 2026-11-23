export interface AppConfig {
  progressionUrl: string;
  catalogUrl: string;
}

declare global {
  interface Window {
    DEVOLUTION_CONFIG?: Partial<AppConfig>;
  }
}

const FALLBACK: AppConfig = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
};

/** Service URLs from public/config.js, loaded before the app (spec §8). */
export function getConfig(): AppConfig {
  const fromWindow = window.DEVOLUTION_CONFIG ?? {};
  return {
    progressionUrl: stripSlash(fromWindow.progressionUrl ?? FALLBACK.progressionUrl),
    catalogUrl: stripSlash(fromWindow.catalogUrl ?? FALLBACK.catalogUrl),
  };
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
