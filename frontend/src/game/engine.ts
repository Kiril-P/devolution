import type { AppConfig } from "../config";
import { LocalTycoonApi, type TycoonApi } from "./api";
import { HttpTycoonApi } from "./http";

/** The engine public/config.js asks for: progression + catalog, or the browser only. */
export function createGameApi(config: AppConfig): TycoonApi {
  return config.engine === "http" ? new HttpTycoonApi(config) : new LocalTycoonApi();
}
