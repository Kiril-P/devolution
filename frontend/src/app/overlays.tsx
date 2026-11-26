import { useEffect, useRef, type CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { awayText } from "../game/away";
import type { AwaySummary, Catalog } from "../game/types";
import * as art from "../scene/assets";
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

const TAPE = Array.from({ length: 12 }, () => "Moving day").join(" · ");

/**
 * Moving day: the new room glowing in the dark behind caution tape, the founder carrying
 * the cat past the boxes, and the route from the garage with the new stop lighting up.
 */
export function MovingDay(props: {
  stage: Catalog["stages"][number];
  stages: Catalog["stages"];
  scale: number;
}) {
  const { stage, scale } = props;
  const stops = [...props.stages].sort((a, b) => a.number - b.number);
  const bg = art.stageBackground(stage.number);
  return (
    <div className="moving" role="status">
      {bg && <span className="moving__bg" style={{ backgroundImage: `url(${bg})` }} />}
      <span className="moving__tape moving__tape--top" aria-hidden="true">
        <span>{TAPE}</span>
      </span>
      <span className="moving__tape moving__tape--bottom" aria-hidden="true">
        <span>{TAPE}</span>
      </span>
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
      <ol className="moving__route" aria-hidden="true">
        {stops.map((s) => (
          <li
            key={s.number}
            className={`moving__stop moving__stop--${
              s.number < stage.number ? "past" : s.number === stage.number ? "new" : "next"
            }`}
          >
            <Icon name={`stage-${s.number}`} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * "While you were away": what the first load's settle covered (spec §8). A native modal
 * <dialog>, so the game behind it is inert, focus stays inside and Escape closes it.
 */
export function WhileAway({ away, onClose }: { away: AwaySummary; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
    return () => d?.close?.();
  }, []);
  const text = awayText(away);
  return (
    <dialog
      ref={ref}
      className="away"
      aria-labelledby="away-title"
      onCancel={(e) => {
        e.preventDefault(); // React decides when it closes
        onClose();
      }}
    >
      <p className="transition__kicker">While you were away</p>
      <p className="away__time" id="away-title">
        {text.title}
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
    </dialog>
  );
}
