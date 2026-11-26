import type { AppConfig } from "../config";
import { LocalGameApi, type GameApi } from "./api";
import { HttpGameApi } from "./http";

/** The game engine the runtime config asks for (public/config.js, spec §8). */
export function createGameApi(config: AppConfig): GameApi {
  return config.engine === "http"
    ? new HttpGameApi(config)
    : new LocalGameApi(undefined, undefined, config.rules);
}
