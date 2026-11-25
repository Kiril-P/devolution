// Local defaults (docker compose). CD overwrites this file with the Azure URLs.
// engine: "http" uses the services; "local" runs the rules in the browser (the default
// until progression has its game endpoints, #9 and #10).
window.DEVOLUTION_CONFIG = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
  engine: "local",
};
