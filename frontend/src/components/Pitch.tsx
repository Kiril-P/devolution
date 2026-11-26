import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { audio } from "../audio";
import { formatMoney } from "../format";
import { PITCH_MAX, rng, type OfferView } from "../game/studio";

// PITCH.EXE: once you start, your asking price climbs on its own. The client's patience
// drains as it gets close to what they'll pay. Hit Deal (or Space) before they walk.

const RISE_MS = 5600;

type Phase = "ready" | "rising" | "deal" | "walked";

/** How the client looks at multiplier `m`: honest, with a little noise per offer. */
export function mood(offer: Pick<OfferView, "id" | "patience">, m: number) {
  const noise = (rng(`${offer.id}:mood`)() - 0.5) * 0.06;
  const gap = offer.patience - m + noise;
  if (gap > 0.25) return { text: "Nodding along.", level: "good" as const, gap };
  if (gap > 0.12) return { text: "Raises an eyebrow.", level: "ok" as const, gap };
  if (gap > 0.04) return { text: "Checks their watch.", level: "warn" as const, gap };
  return { text: "Reaching for their coat!", level: "bad" as const, gap };
}

export function Pitch(props: {
  offer: OfferView;
  onDeal(multiplier: number): void;
  onWalk(): void;
  onClose(): void;
}) {
  const { offer } = props;
  const [phase, setPhase] = useState<Phase>("ready");
  const [m, setM] = useState(1);
  const started = useRef(0);
  const lastStep = useRef(0);
  const { onWalk, onDeal } = props;

  // The climb: eases in, so the last stretch goes fast.
  useEffect(() => {
    if (phase !== "rising") return;
    let frame = 0;
    const loop = (t: number) => {
      if (!started.current) started.current = t;
      const k = Math.min(1, (t - started.current) / RISE_MS);
      const next = 1 + (PITCH_MAX - 1) * Math.pow(k, 1.4);
      setM(next);
      const step = Math.floor((next - 1) * 20);
      if (step !== lastStep.current) {
        lastStep.current = step;
        audio.play("tick");
      }
      if (next > offer.patience) {
        setPhase("walked");
        audio.play("bounce");
        window.setTimeout(onWalk, 1400);
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [phase, offer.patience, onWalk]);

  const deal = useCallback(() => {
    if (phase !== "rising") return;
    setPhase("deal");
    audio.play("buy");
    const final = Math.min(m, offer.patience);
    window.setTimeout(() => onDeal(Math.floor(final * 100) / 100), 700);
  }, [phase, m, offer.patience, onDeal]);

  // Space or Enter: start, then deal. Escape: leave before starting.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (phase === "ready") setPhase("rising");
        else deal();
      } else if (e.code === "Escape" && phase === "ready") props.onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, deal, props]);

  const md = mood(offer, m);
  const patience = phase === "walked" ? 0 : Math.max(0, Math.min(1, md.gap / 0.45));
  const fill = (m - 1) / (PITCH_MAX - 1);
  const price = Math.round(offer.payout * Math.min(m, phase === "walked" ? m : offer.patience));

  return (
    <div className="pitch" role="dialog" aria-modal="true" aria-label="Pitch">
      <section className="win pitch__win">
        <header className="win__bar">
          <span className="win__title">PITCH.EXE</span>
          <span className="win__buttons">
            <span className="win__lights" aria-hidden="true" />
          </span>
        </header>
        <div className="win__body pitch__body">
          <p className="pitch__client">
            <span className="job__kicker">{offer.client}</span>
            <span className="card__name">{offer.title}</span>
          </p>

          <div className="pitch__price hud__well">
            <span className={`hud__num money${phase === "deal" ? " bump" : ""}`}>
              {formatMoney(price)}
            </span>
          </div>
          <p className="pitch__list muted">
            List {formatMoney(offer.payout)} · asking +{Math.round((m - 1) * 100)}%
          </p>

          <span className="pitch__meter" style={{ "--fill": fill } as CSSProperties}>
            <span />
          </span>

          <p className="pitch__mood">
            <span className="pitch__label">Patience</span>
            <span
              className={`pitch__patience pitch__patience--${md.level}`}
              style={{ "--fill": patience } as CSSProperties}
            >
              <span />
            </span>
          </p>
          <p className={`pitch__tell pitch__tell--${phase === "walked" ? "bad" : md.level}`}>
            {phase === "ready" && "They're listening. Name your price."}
            {phase === "rising" && md.text}
            {phase === "deal" && "Deal! Handshake."}
            {phase === "walked" && "They walked out. The offer is gone."}
          </p>

          <div className="pitch__buttons">
            {phase === "ready" && (
              <>
                <button type="button" className="btn" onClick={() => setPhase("rising")}>
                  Start pitch
                </button>
                <button type="button" className="btn btn--quiet" onClick={props.onClose}>
                  Never mind
                </button>
              </>
            )}
            {phase === "rising" && (
              <button type="button" className="btn pitch__deal" onClick={deal} autoFocus>
                Deal! <span className="pitch__key">Space</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
