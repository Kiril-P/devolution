import type { Ref } from "react";
import { formatMoney, formatNumber, formatRate, monthlyFlows } from "../format";
import type { Content, Save } from "../game/model";
import { levelTitle, type Derived } from "../game/rules";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";
import { Meter } from "./ui";

interface Props {
  content: Content;
  save: Save;
  derived: Derived;
  locPulse: number;
  cashPulse: number;
  cashRef?: Ref<HTMLDivElement>;
  onPause(paused: boolean): void;
  /** Opens the level panel: what every studio level opens. */
  onLevels(): void;
}

/** The top bar: the calendar, cash with income and payroll, the LOC bank, and the studio level. */
export function Header({
  content,
  save,
  derived: d,
  locPulse,
  cashPulse,
  cashRef,
  onPause,
  onLevels,
}: Props) {
  return (
    <header className="hud">
      <button
        type="button"
        className={`hud__date${save.paused ? " hud__date--paused" : ""}`}
        onClick={() => onPause(!save.paused)}
        aria-pressed={save.paused}
        {...tip(
          save.paused ? "Paused" : "The calendar",
          `1 day = ${content.balance.seconds_per_day} s. It only runs while this tab is open.`,
          save.paused ? "Click (or P) to carry on." : "Click (or P) to pause.",
        )}
      >
        <span className="hud__date-text">{d.date}</span>
        <span className="hud__date-state">{save.paused ? "▶ PAUSED" : "❚❚"}</span>
      </button>

      <div
        className="hud__counter"
        {...tip(
          "Cash",
          "From contracts (paid on delivery) and your apps (every day).",
          `Apps earn ${formatMoney(d.incomePerMonth)} a month right now.`,
          `Salaries: ${formatMoney(d.salaries)} on the 1st of every month.`,
          "Contracts aren't in the per-month numbers: they pay once, when you deliver.",
        )}
      >
        <Icon name="cash" />
        <div className="hud__well" ref={cashRef}>
          <span
            key={cashPulse}
            className={`hud__num money${cashPulse ? " bump" : ""}${save.cash < 0 ? " bad" : ""}`}
          >
            {formatMoney(save.cash)}
          </span>
        </div>
        <span className="hud__rate">
          {monthlyFlows(d.incomePerMonth, d.salaries).map((f) => (
            <span key={f.label} className={f.tone}>
              {f.text}
            </span>
          ))}
        </span>
      </div>

      <div
        className="hud__counter"
        {...tip(
          "Lines of code",
          "Clicks and your team write code into your projects.",
          `${formatRate(d.locPerClick)} LOC per click.`,
          "With nothing to work on, it piles up in the LOC bank. Pour it into a project any time.",
          d.dutyNow > 0 && `${Math.round(d.dutyNow * 100)}% of the team is on bug duty.`,
        )}
      >
        <Icon name="loc" />
        <div className="hud__well">
          <span key={locPulse} className={`hud__num loc${locPulse ? " bump" : ""}`}>
            {formatNumber(save.bank)}
          </span>
        </div>
        <span className="hud__rate loc">+{formatRate(d.codeLps)}/s</span>
      </div>

      <button
        type="button"
        className="hud__level"
        onClick={onLevels}
        {...tip(
          `Studio level ${d.level} · ${levelTitle(content, d.level)}`,
          "Contracts and published apps give experience.",
          "Every level opens something new. Click for the list.",
        )}
      >
        <span className="hud__level-num">LV {d.level}</span>
        {d.xpNext !== null && (
          <Meter value={d.xpInto} max={d.xpNext} tone="xp" label="Experience" />
        )}
      </button>
    </header>
  );
}
