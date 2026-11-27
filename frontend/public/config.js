// Local defaults (docker compose). CD overwrites this file with the Azure URLs.
// engine: "http" keeps the save in the progression service; "local" keeps it in this
// browser only. A page URL with ?engine=local overrides it. "local" until progression
// stores v3 saves (the next PR switches it to "http").
window.DEVOLUTION_CONFIG = {
  progressionUrl: "http://localhost:8001",
  catalogUrl: "http://localhost:8002",
  engine: "local",
};
