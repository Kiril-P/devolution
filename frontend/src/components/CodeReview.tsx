import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { audio } from "../audio";
import { makeRounds, ROUNDS } from "./reviewRounds";

// REVIEW.EXE: three rounds of three lines (see reviewRounds.ts for the four kinds). Pick the
// right one before the timer runs out. Each right answer cleans up the job; a miss adds a bug.

export function CodeReview(props: {
  title: string;
  onDone(spotted: number, missed: number): void;
  onClose(): void;
}) {
  const [rounds] = useState(makeRounds);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState({ spotted: 0, missed: 0 });
  const [left, setLeft] = useState(rounds[0].ms);
  const started = useRef(0);
  const { onDone } = props;
  const current = rounds[Math.min(round, ROUNDS - 1)];
  const finished = round >= ROUNDS;

  const pick = useCallback(
    (i: number | null) => {
      if (picked !== null || finished) return;
      const hit = i === current.answer;
      setPicked(i ?? -1);
      audio.play(hit ? "coin" : "bounce", { volume: 0.8 });
      const next = {
        spotted: score.spotted + (hit ? 1 : 0),
        missed: score.missed + (hit ? 0 : 1),
      };
      setScore(next);
      window.setTimeout(() => {
        setPicked(null);
        setLeft(rounds[Math.min(round + 1, ROUNDS - 1)].ms);
        setRound((r) => r + 1);
        if (round + 1 >= ROUNDS) window.setTimeout(() => onDone(next.spotted, next.missed), 900);
      }, 800);
    },
    [picked, finished, current, score, round, rounds, onDone],
  );

  // Each round's clock starts when the round shows.
  useEffect(() => {
    started.current = performance.now();
  }, [round]);

  // The round timer: running out counts as a miss.
  useEffect(() => {
    if (finished || picked !== null) return;
    const id = window.setInterval(() => {
      const l = current.ms - (performance.now() - started.current);
      setLeft(Math.max(0, l));
      if (l <= 0) pick(null);
    }, 50);
    return () => window.clearInterval(id);
  }, [finished, picked, pick, current]);

  // 1, 2, 3 pick; Escape leaves before the first pick.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = ["Digit1", "Digit2", "Digit3"].indexOf(e.code);
      if (n >= 0) {
        e.preventDefault();
        e.stopPropagation();
        pick(n);
      } else if (e.code === "Space") {
        e.preventDefault();
        e.stopPropagation();
      } else if (e.code === "Escape" && round === 0 && picked === null) props.onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pick, round, picked, props]);

  return (
    <div className="pitch" role="dialog" aria-modal="true" aria-label="Code review">
      <section className="win pitch__win review__win">
        <header className="win__bar">
          <span className="win__title">REVIEW.EXE</span>
          <span className="win__buttons">
            <span className="win__lights" aria-hidden="true" />
          </span>
        </header>
        <div className="win__body pitch__body">
          <p className="pitch__client">
            <span className="job__kicker">
              {finished ? "Review done" : `Diff ${round + 1} of ${ROUNDS}`}
            </span>
            <span className="card__name">{props.title}</span>
          </p>
          {!finished ? (
            <>
              <p className="pitch__tell">{current.prompt}</p>
              {current.snippet && (
                <pre className={`review__snippet review__snippet--${current.kind}`}>
                  {current.snippet}
                </pre>
              )}
              <span
                className="pitch__meter review__timer"
                style={{ "--fill": left / current.ms } as CSSProperties}
              >
                <span />
              </span>
              <div className="review__options">
                {current.options.map((line, i) => {
                  const state =
                    picked === null
                      ? ""
                      : i === current.answer
                        ? " review__line--bug"
                        : i === picked
                          ? " review__line--wrong"
                          : "";
                  return (
                    <button
                      key={`${round}:${line}`}
                      type="button"
                      className={`review__line${state}`}
                      onClick={() => pick(i)}
                      disabled={picked !== null}
                      autoFocus={i === 0}
                    >
                      <span className="review__key">{i + 1}</span>
                      <code>{line}</code>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="pitch__tell">
              Got {score.spotted} of {ROUNDS} right.
            </p>
          )}
          <p className="pitch__list muted">
            Caught {score.spotted} · missed {score.missed}
          </p>
        </div>
      </section>
    </div>
  );
}
