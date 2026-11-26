import type { CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { awayText } from "../game/away";
import type { AwaySummary, Catalog } from "../game/types";
import { hash } from "../scene/life";

// Things drawn over the whole game: flying coins, confetti and moving day.

export interface Coin {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A coin flying from the CRT to the cash counter. */
export function Coins({ coins }: { coins: Coin[] }) {
  return (
    <>
      {coins.map((c) => (
        <span
          key={c.id}
          className="coin"
          style={{ left: c.x, top: c.y, "--dx": `${c.dx}px`, "--dy": `${c.dy}px` } as CSSProperties}
          aria-hidden="true"
        >
          <span className="coin__y">
            <span className="coin__img" />
          </span>
        </span>
      ))}
    </>
  );
}

/** Code glyphs and coins raining from the milestone banner. */
export function Confetti({ seed }: { seed: number }) {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => {
        const r = (k: number) => hash(seed * 97 + i * 13 + k);
        return (
          <span
            key={i}
            className={`confetti__bit${r(1) > 0.6 ? " confetti__bit--coin" : ""}`}
            style={
              {
                left: `${Math.round(20 + r(2) * 60)}%`,
                "--fx": `${Math.round((r(3) - 0.5) * 240)}px`,
                "--fy": `${Math.round(260 + r(4) * 300)}px`,
                "--frame": Math.floor(r(5) * 8),
                animationDelay: `${Math.round(r(6) * 500)}ms`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** Moving day: boxes, the founder carrying the cat across, then the new room. */
export function MovingDay({ stage, scale }: { stage: Catalog["stages"][number]; scale: number }) {
  return (
    <div className="moving" role="status">
      <div className="moving__strip" style={{ "--s": scale } as CSSProperties}>
        <span className="moving__boxes" />
        <span className="moving__walk">
          <span className="moving__founder" />
        </span>
        <span className="moving__floor" />
      </div>
      <div className="transition">
        <span className="transition__icon">
          <Icon name={`stage-${stage.number}`} />
        </span>
        <p className="transition__kicker">Moving day · Stage {stage.number}</p>
        <p className="transition__name">{stage.name}</p>
        <p className="transition__desc">{stage.description}</p>
      </div>
    </div>
  );
}

/** "While you were away": what the first load's settle covered (spec §8). */
export function WhileAway({ away, onClose }: { away: AwaySummary; onClose: () => void }) {
  const text = awayText(away);
  return (
    <div className="away" role="dialog" aria-modal="true" aria-labelledby="away-title">
      <div className="away__card">
        <p className="transition__kicker">While you were away</p>
        <p className="away__time" id="away-title">
          You were gone {text.time}
        </p>
        <dl className="away__rows">
          {text.rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {text.notes.map((n) => (
          <p key={n} className="away__note">
            {n}
          </p>
        ))}
        <button type="button" className="btn" onClick={onClose} autoFocus>
          Back to work
        </button>
      </div>
    </div>
  );
}
