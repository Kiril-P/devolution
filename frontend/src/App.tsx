import { useEffect, useState } from "react";
import { getConfig } from "./config";
import { checkHealth, type HealthState } from "./health";

const POLL_MS = 10_000;

const LABELS: Record<HealthState, string> = {
  checking: "checking…",
  ok: "online",
  degraded: "degraded (DB unavailable)",
  offline: "offline / waking up",
};

function useHealth(url: string): HealthState {
  const [state, setState] = useState<HealthState>("checking");
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const next = await checkHealth(url);
      if (!cancelled) setState(next);
    };
    void run();
    const id = window.setInterval(() => void run(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [url]);
  return state;
}

function ServiceRow({ name, url }: { name: string; url: string }) {
  const state = useHealth(url);
  return (
    <li className={`service service--${state}`}>
      <span className="service__dot" aria-hidden="true" />
      <span className="service__name">{name}</span>
      <span className="service__state">{LABELS[state]}</span>
      <code className="service__url">{url}</code>
    </li>
  );
}

export default function App() {
  const config = getConfig();
  return (
    <main className="app">
      <h1>DEVOLUTION</h1>
      <p className="tagline">From one tired developer in a basement to Mike.</p>
      <ul className="services" aria-label="Service health">
        <ServiceRow name="progression" url={config.progressionUrl} />
        <ServiceRow name="catalog" url={config.catalogUrl} />
      </ul>
    </main>
  );
}
