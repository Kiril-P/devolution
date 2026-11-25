import { useEffect, useState } from "react";
import { useMuted } from "../audio";
import { getConfig } from "../config";
import { formatCents, formatMoney, formatNumber, formatRate } from "../format";
import type { GameState } from "../game/types";
import { checkHealth, type HealthState } from "../health";

/** Values the Devo Digits font can set on its own; anything with words uses the body font. */
const DIGITS_ONLY = /^[0-9,.:KMBTQai$+\-−/s ]+$/;

export function Stats({ state }: { state: GameState }) {
  const rows: [string, string][] = [
    ["LoC written, all time", formatNumber(state.total_loc_earned)],
    ["Cash billed, all time", formatMoney(state.total_cash_earned)],
    ["LoC per click", formatRate(state.loc_per_click)],
    ["Billing rate", `${formatCents(state.billing_rate * 100)} per 100 LoC`],
    ["Payroll", `${formatCents(state.wages_per_second)}/s`],
    ["Remote effort", `${Math.round(state.remote_efficiency * 100)}%`],
    ["Staff", String(state.staff.reduce((n, s) => n + s.quantity, 0))],
  ];
  return (
    <dl className="stats">
      {rows.map(([k, v]) => (
        <div key={k} className="stats__row">
          <dt>{k}</dt>
          <dd className={DIGITS_ONLY.test(v) ? "stats__num" : undefined}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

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
    const id = window.setInterval(() => void run(), 10_000);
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

export function Settings({
  engine,
  onReset,
  onPostcard,
}: {
  engine: "local" | "http";
  onReset?: () => void;
  onPostcard?: () => void;
}) {
  const config = getConfig();
  return (
    <div className="settings">
      <h3 className="settings__heading">Game engine</h3>
      <p className="muted">
        {engine === "local"
          ? "Local: the rules run in your browser until the progression service is ready. Progress is saved in this browser only."
          : "Server: progress is saved by the progression service."}
      </p>
      <SoundToggle />
      {onPostcard && (
        <>
          <h3 className="settings__heading">Postcard</h3>
          <p className="muted">Save a picture of your office, as it is right now.</p>
          <button type="button" className="btn" onClick={onPostcard}>
            Save postcard
          </button>
        </>
      )}
      {onReset && (
        <button type="button" className="btn btn--danger" onClick={onReset}>
          Start over
        </button>
      )}
      <h3 className="settings__heading">Services</h3>
      <ul className="services" aria-label="Service health">
        <ServiceRow name="progression" url={config.progressionUrl} />
        <ServiceRow name="catalog" url={config.catalogUrl} />
      </ul>
    </div>
  );
}

function SoundToggle() {
  const [muted, setMuted] = useMuted();
  return (
    <>
      <h3 className="settings__heading">Sound</h3>
      <p className="muted">Lo-fi for every room, keyboard clacks and coins.</p>
      <button type="button" className="btn" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
        {muted ? "Turn sound on" : "Turn sound off"}
      </button>
    </>
  );
}
