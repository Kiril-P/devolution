// Local defaults (docker compose). CD overwrites this file with the Azure URLs.
// engine: "http" keeps the save in the progression service (the default); "local" keeps
// it in this browser only, for working on the UI without the backend. A page URL with
// ?engine=local overrides it.
window.DEVOLUTION_CONFIG = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
  engine: "http",
};
