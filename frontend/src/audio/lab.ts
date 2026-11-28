// Dev-only preview page: open http://localhost:5173/audio-lab.html while `npm run dev` runs.

import { audio } from "./index";
import type { SfxName } from "./index";

const root = document.getElementById("lab");
if (!root) throw new Error("audio lab: #lab missing");

function section(title: string): HTMLDivElement {
  const s = document.createElement("section");
  const h = document.createElement("h2");
  h.textContent = title;
  const row = document.createElement("div");
  row.className = "row";
  s.append(h, row);
  root!.append(s);
  return row;
}

function button(row: HTMLElement, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", onClick);
  row.append(b);
  return b;
}

/** Calls `fn` `perSecond` times a second for `seconds`, with a little human jitter. */
function burst(perSecond: number, seconds: number, fn: () => void): void {
  const n = Math.round(perSecond * seconds);
  for (let i = 0; i < n; i++) {
    const jitter = (Math.random() - 0.5) * (300 / perSecond);
    setTimeout(fn, Math.max(0, (i * 1000) / perSecond + jitter));
  }
}

const effects = section("Sound effects");
const names: SfxName[] = [
  "click",
  "coin",
  "buy",
  "hire",
  "stage",
  "milestone",
  "bounce",
  "recover",
  "tick",
  "meow",
  "ring",
];
for (const name of names) button(effects, name, () => audio.play(name));
button(effects, "click (mech)", () => audio.play("click", { mech: true }));

const stress = section("Bursts");
button(stress, "typing 15/s", () => burst(15, 2, () => audio.play("click")));
button(stress, "mech typing 15/s", () => burst(15, 2, () => audio.play("click", { mech: true })));
button(stress, "coin shower 8/s", () => burst(8, 2, () => audio.play("coin")));
button(stress, "hover ticks", () => burst(12, 1, () => audio.play("tick")));

const music = section("Stage loops");
const stageNames = ["Off", "1 Basement", "2 Garage", "3 Coworking", "4 Campus", "5 Orbital"];
const stageButtons = stageNames.map((label, n) => button(music, label, () => audio.setStage(n)));
// The loading screen's theme plays while the stage is "Off".
const bootButton = button(music, "Boot screen", () => audio.setBoot(!audio.state().boot));

const state = section("State");
const quiet = button(state, "quiet (payroll bounced)", () => {
  const on = !audio.state().quiet;
  audio.setQuiet(on);
  audio.play(on ? "bounce" : "recover");
});
const mute = button(state, "mute", () => audio.setMuted(!audio.isMuted()));
const volume = document.createElement("input");
volume.type = "range";
volume.min = "0";
volume.max = "1";
volume.step = "0.01";
volume.value = String(audio.getVolume());
volume.setAttribute("aria-label", "Master volume");
volume.addEventListener("input", () => audio.setVolume(Number(volume.value)));
state.append(volume);

const status = document.createElement("div");
status.id = "status";
section("Status").append(status);

function render(): void {
  const s = audio.state();
  stageButtons.forEach((b, n) => b.setAttribute("aria-pressed", String(s.stage === n)));
  bootButton.setAttribute("aria-pressed", String(s.boot));
  quiet.setAttribute("aria-pressed", String(s.quiet));
  mute.setAttribute("aria-pressed", String(s.muted));
  status.textContent =
    `web audio: ${s.available ? "yes" : "no"}   unlocked: ${s.unlocked}   running: ${s.running}\n` +
    `stage: ${s.stage}   quiet: ${s.quiet}   muted: ${s.muted}   volume: ${s.volume.toFixed(2)}`;
}
audio.subscribe(render);
setInterval(render, 500);
render();
