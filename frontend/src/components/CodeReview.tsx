import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { audio } from "../audio";

// REVIEW.EXE: three rounds; each shows three lines from the job's diff and one of them has
// a bug. Pick it before the timer runs out. Each catch cleans up the job; a miss adds a bug.

/** [clean, buggy] versions of one line. */
export const LINES: [string, string][] = [
  ["if (user == admin)", "if (user = admin)"],
  ["for (i = 0; i < n; i++)", "for (i = 0; i <= n; i++)"],
  ["total += price * qty", "total = price * qty"],
  ["await save(user)", "save(user) // fire and forget"],
  ["last = items[items.length - 1]", "last = items[items.length]"],
  ["if (!token) return 401", "if (token) return 401"],
  ["tax = price * 0.2", "tax = price * 20"],
  ["catch (e) { log(e) }", "catch (e) {}"],
  ["DELETE FROM users WHERE id = ?", "DELETE FROM users"],
  ["sleep(1000) // one second", "sleep(1) // one second"],
  ["nums.sort((a, b) => a - b)", "nums.sort() // numbers"],
  ["while (queue.length > 0)", "while (true)"],
  ["retries = 3", "retries = -1"],
  ["git push origin feature", "git push --force origin main"],
  ["timeout = 30_000 // ms", "timeout = 30 // ms"],
  ["return cache.get(key) ?? load(key)", "return cache.get(key) || load(key) || null"],
  ["if (age >= 18)", "if (age > 18) // adults"],
  ["chmod 644 config.yml", "chmod 777 config.yml"],
];

const ROUNDS = 3;
const ROUND_MS = 6000;

interface Round {
  options: string[];
  bad: number;
}

function makeRounds(): Round[] {
  const pool = [...LINES].sort(() => Math.random() - 0.5);
  return Array.from({ length: ROUNDS }, (_, r) => {
    const [a, b, c] = pool.slice(r * 3, r * 3 + 3);
    const bad = Math.floor(Math.random() * 3);
    const options = [a, b, c].map((pair, i) => (i === bad ? pair[1] : pair[0]));
    return { options, bad };
  });
}

export function CodeReview(props: {
  title: string;
  onDone(spotted: number, missed: number): void;
  onClose(): void;
}) {
  const [rounds] = useState(makeRounds);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState({ spotted: 0, missed: 0 });
  const [left, setLeft] = useState(ROUND_MS);
  const started = useRef(0);
  const { onDone } = props;
  const current = rounds[Math.min(round, ROUNDS - 1)];
  const finished = round >= ROUNDS;

  const pick = useCallback(
    (i: number | null) => {
      if (picked !== null || finished) return;
      const hit = i === current.bad;
      setPicked(i ?? -1);
      audio.play(hit ? "coin" : "bounce", { volume: 0.8 });
      const next = {
        spotted: score.spotted + (hit ? 1 : 0),
        missed: score.missed + (hit ? 0 : 1),
      };
      setScore(next);
      window.setTimeout(() => {
        setPicked(null);
        setLeft(ROUND_MS);
        setRound((r) => r + 1);
        if (round + 1 >= ROUNDS) window.setTimeout(() => onDone(next.spotted, next.missed), 900);
      }, 800);
    },
    [picked, finished, current, score, round, onDone],
  );

  // Each round's clock starts when the round shows.
  useEffect(() => {
    started.current = performance.now();
  }, [round]);

  // The round timer: running out counts as a miss.
  useEffect(() => {
    if (finished || picked !== null) return;
    const id = window.setInterval(() => {
      const l = ROUND_MS - (performance.now() - started.current);
      setLeft(Math.max(0, l));
      if (l <= 0) pick(null);
    }, 50);
    return () => window.clearInterval(id);
  }, [finished, picked, pick]);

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
              <p className="pitch__tell">One of these lines has a bug. Which?</p>
              <span
                className="pitch__meter review__timer"
                style={{ "--fill": left / ROUND_MS } as CSSProperties}
              >
                <span />
              </span>
              <div className="review__options">
                {current.options.map((line, i) => {
                  const state =
                    picked === null
                      ? ""
                      : i === current.bad
                        ? " review__line--bug"
                        : i === picked
                          ? " review__line--wrong"
                          : "";
                  return (
                    <button
                      key={line}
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
              Caught {score.spotted} of {ROUNDS} bugs.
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
