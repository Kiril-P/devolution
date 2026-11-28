import { useEffect, type CSSProperties, type ReactNode } from "react";
import { audio } from "../audio";
import * as art from "../scene/assets";
import { hash, useTicker } from "../scene/life";

// The boot screen before the first game state: the garage in the dark, a CRT typing out
// a boot log that never runs out of lines, and the cat strolling past.

const BOOT = [
  "DEVOLUTION BIOS v0.1 (c) a garage",
  "Memory test ........ 640K OK",
  "Detecting keyboard . mostly OK",
  "Mounting /garage ... OK",
];

const QUIPS = [
  "Brewing coffee",
  "Waking the cat",
  "Reticulating splines",
  "npm install-ing feelings",
  "Untangling the ethernet",
  "Rebasing on main",
  "Warming up the CRT",
  "Counting lines of code",
  "Bribing the compiler",
  "Feeding the build server",
  "Asking Stack Overflow",
  "Blowing on the cartridge",
  "Rewriting it in Rust",
  "Closing 47 browser tabs",
];

const STEP_MS = 700;
const SHOWN = 7;

/** Line `i` of the endless boot log: the BIOS header, then quips with a status. */
export function bootLine(i: number): { text: string; ok: string } {
  if (i < BOOT.length) return { text: BOOT[i], ok: "" };
  const k = i - BOOT.length;
  const q = QUIPS[Math.floor(hash(k * 7.3) * QUIPS.length)];
  const ok = hash(k * 3.1) < 0.12 ? "RETRY" : "OK";
  return { text: `${q} ${".".repeat(Math.max(2, 24 - q.length))}`, ok };
}

export function BootScreen(props: { status: ReactNode; children?: ReactNode }) {
  const t = useTicker(STEP_MS);
  // A calm theme while we wait (audio/stages.ts → BOOT_THEME). Once the game is ready, the
  // stage's loop takes over after it has faded out.
  useEffect(() => {
    audio.setBoot(true);
    return () => audio.setBoot(false);
  }, []);
  const first = Math.max(0, t + 1 - SHOWN);
  const lines = Array.from({ length: t + 1 - first }, (_, n) => first + n);
  const bg = art.stageBackground(1);
  const cat = art.asset("founder/cat-walk.png");

  return (
    <main className="boot">
      {bg && <span className="boot__bg" style={{ backgroundImage: `url(${bg})` }} />}
      <span className="boot__scan" aria-hidden="true" />

      <h1 className="boot__title" data-text="DEVOLUTION">
        DEVOLUTION
      </h1>

      <div className="boot__crt">
        <ol className="boot__log" aria-hidden="true">
          {lines.map((i) => {
            const l = bootLine(i);
            return (
              <li key={i} className="boot__line">
                <span className="boot__type" style={{ "--n": l.text.length } as CSSProperties}>
                  {l.text}
                </span>
                {l.ok && (
                  <span className={`boot__ok${l.ok === "OK" ? "" : " boot__ok--retry"}`}>
                    {l.ok}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="boot__status">
          <span className="boot__prompt">&gt;</span> {props.status}
          <span className="boot__cursor" aria-hidden="true" />
        </div>
        <div className="boot__bar" aria-hidden="true">
          <span />
        </div>
      </div>

      {props.children}

      {cat && (
        <span className="boot__walk" aria-hidden="true">
          <span className="boot__cat" style={{ backgroundImage: `url(${cat})` }} />
        </span>
      )}
    </main>
  );
}
