// Local defaults (docker compose). CD overwrites this file with the Azure URLs.
// engine: "http" uses the services (the default); "local" runs the rules in the browser,
// for working on the UI without the backend.
window.DEVOLUTION_CONFIG = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
  engine: "http",
};
