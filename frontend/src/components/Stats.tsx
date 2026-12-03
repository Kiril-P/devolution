import { useEffect, useState } from "react";
import { useMuted } from "../audio";
import { getConfig } from "../config";
import { formatMoney, formatNumber } from "../format";
import type { Content, Save } from "../game/model";
import { dateLabel } from "../game/rules";
import { checkHealth, type HealthState } from "../health";
import { Production } from "./Production";
import { TrackRecord } from "./TrackRecord";

/** Values the Devo Digits font can set on its own; anything with words uses the body font. */
const DIGITS_ONLY = /^[0-9,.:KMBTQai$+\-−/s ]+$/;

export function Stats({ content: c, save }: { content: Content; save: Save }) {
  const st = save.stats;
  const rows: [string, string][] = [
    ["Lines written", formatNumber(st.loc_written)],
    ["Money earned", formatMoney(st.earned)],
    ["Contracts delivered", String(st.contracts_done)],
    ["Apps published", String(st.apps_shipped)],
    ["Best review", st.best_review ? `${st.best_review.toFixed(1)}/10` : "-"],
    ["Bugs fixed by hand", String(st.bugs_by_hand)],
    ["Bugs fixed by the team", String(st.bugs_auto)],
    ["Rivals beaten", String(st.rivals_beaten)],
  ];
  return (
    <>
      <Production content={c} save={save} />
      <TrackRecord content={c} save={save} />
      <h3 className="sect__title">Studio totals</h3>
      <dl className="stats">
        {rows.map(([k, v]) => (
          <div key={k} className="stats__row">
            <dt>{k}</dt>
            <dd className={DIGITS_ONLY.test(v) ? "stats__num" : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="sect__title">Achievements</h3>
      <ul className="rows rows--tight">
        {[...c.achievements]
          .sort((a, b) => a.order - b.order)
          .map((a) => {
            const got = save.achievements.includes(a.id);
            return (
              <li key={a.id} className={`buyrow${got ? "" : " buyrow--locked"}`}>
                <span className="buyrow__name">
                  {got ? "★" : "☆"} {a.name}
                </span>
                <span className="muted buyrow__note">{a.description}</span>
              </li>
            );
          })}
      </ul>
    </>
  );
}

/** The headlines: rival launches, events, payouts, reviews. */
export function NewsLog({ content: c, save }: { content: Content; save: Save }) {
  return (
    <ul className="rows rows--tight news">
      {save.news.map((n, i) => (
        <li key={`${n.day}-${i}`} className={`news__item news__item--${n.tone}`}>
          <span className="muted news__date">{dateLabel(c, n.day)}</span>
          <span>{n.text}</span>
        </li>
      ))}
    </ul>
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
          ? "Local: the whole game runs in this browser and is saved here only."
          : "Server: the game runs in your browser; the progression service stores your save and checks every one it gets."}
      </p>
      <SoundToggle />
      {onPostcard && (
        <>
          <h3 className="settings__heading">Postcard</h3>
          <p className="muted">Save a picture of your office, exactly as it looks right now.</p>
          <button type="button" className="btn" onClick={onPostcard}>
            Save postcard
          </button>
        </>
      )}
      <h3 className="settings__heading">Services</h3>
      <ul className="services" aria-label="Service health">
        <ServiceRow name="progression" url={config.progressionUrl} />
        <ServiceRow name="catalog" url={config.catalogUrl} />
      </ul>
      {onReset && (
        <>
          <h3 className="settings__heading">Start over</h3>
          <p className="muted">Deletes this studio for good.</p>
          <button type="button" className="btn btn--danger" onClick={onReset}>
            Start over
          </button>
        </>
      )}
    </div>
  );
}

function SoundToggle() {
  const [muted, setMuted] = useMuted();
  return (
    <>
      <h3 className="settings__heading">Sound</h3>
      <p className="muted">Lo-fi beats for every room, plus keyboard clacks and coins.</p>
      <button type="button" className="btn" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
        {muted ? "Turn sound on" : "Turn sound off"}
      </button>
    </>
  );
}
