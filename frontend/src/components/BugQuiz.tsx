import { useEffect, useState } from "react";
import { Dialog } from "../app/overlays";
import type { Challenge, Content, Save } from "../game/model";
import { hash } from "../game/rng";
import { yearAt } from "../game/rules";

const KIND_TITLE: Record<Challenge["kind"], string> = {
  fix: "Fix the error",
  safe: "Safe execution",
  output: "Predict the output",
};

/** A question from this era, different every attempt. */
export function pickChallenge(c: Content, save: Save, attempt: number): Challenge {
  const year = yearAt(c, save.day);
  const pool = c.challenges.filter((q) => q.year <= year && (q.until === null || q.until > year));
  const from = pool.length ? pool : c.challenges;
  return from[Math.floor(hash(save.seed, "quiz", attempt) * from.length)];
}

/** The bug-fixing minigame (design §4.3): one question, 3 answers, a timer. */
export function BugQuiz(props: {
  content: Content;
  save: Save;
  projectName: string;
  attempt: number;
  onAnswer(correct: boolean): void;
}) {
  const { content: c } = props;
  // One question per dialog: picked when it opens, kept while the game ticks behind it.
  const [q] = useState(() => pickChallenge(c, props.save, props.attempt));
  const [left, setLeft] = useState(c.balance.quiz_seconds);
  const [chosen, setPicked] = useState<number | null>(null);

  useEffect(() => {
    if (chosen !== null || left <= 0) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left, chosen]);

  // Running out of time counts as a wrong answer (-1).
  const picked = chosen ?? (left <= 0 ? -1 : null);
  const done = picked !== null;
  const right = picked === q.answer;

  // 1, 2, 3 pick an answer; Enter carries on once answered.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = e.code.match(/^(?:Digit|Numpad)([123])$/);
      if (!done && m) {
        e.preventDefault();
        setPicked(Number(m[1]) - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done]);

  return (
    <Dialog
      title={KIND_TITLE[q.kind]}
      kicker={`Bug in ${props.projectName} · ${q.language}`}
      className="quiz"
      // Closing without answering counts as a miss, so Esc isn't a free new question.
      onClose={() => (done ? props.onAnswer(right) : props.onAnswer(false))}
    >
      <p className="quiz__prompt">{q.prompt}</p>
      {q.code && <pre className="quiz__code">{q.code}</pre>}
      <ol className="quiz__options">
        {q.options.map((o, i) => (
          <li key={i}>
            <button
              type="button"
              className={`quiz__opt${done && i === q.answer ? " quiz__opt--right" : ""}${done && i === picked && !right ? " quiz__opt--wrong" : ""}`}
              disabled={done}
              onClick={() => setPicked(i)}
            >
              <span className="quiz__key" aria-hidden="true">
                {done && i === q.answer ? "✓" : done && i === picked ? "✗" : i + 1}
              </span>
              <code>{o}</code>
            </button>
          </li>
        ))}
      </ol>
      {!done && (
        <p className={`quiz__timer${left <= 5 ? " bad" : ""}`} aria-live="polite">
          {left} s · press 1, 2 or 3 · Esc gives up
        </p>
      )}
      {done && (
        <>
          <p className={`away__note ${right ? "good" : "bad"}`}>
            {right ? "Squashed." : picked === -1 ? "Too slow." : "Nope."} {q.explain}
          </p>
          {!right && (
            <p className="away__note muted">
              That bug can't be tried again for {c.balance.quiz_lock_seconds} s.
            </p>
          )}
          <div className="dialog__actions">
            <button type="button" className="btn" onClick={() => props.onAnswer(right)} autoFocus>
              {right ? "Next" : "OK"}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
