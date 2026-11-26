import type { CSSProperties, Ref } from "react";
import { formatCashRate, formatDuration, formatMoney, formatNumber, formatRate } from "../format";
import { PIZZA_MULT } from "../game/studio";
import { useDisplay, type LiveSource } from "../game/useGame";
import type { GameState } from "../game/types";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";

interface Props {
  state: GameState;
  /** Live counters; this component re-renders on their clock, not the whole app. */
  live: LiveSource;
  /** Changes on every click, to bump the LoC counter. */
  locPulse: number;
  /** Changes when a flying coin lands, to bump the cash counter. */
  cashPulse: number;
  /** The cash well, where click coins fly to. */
  cashRef?: Ref<HTMLDivElement>;
  /** Contracts mode: the job widget, where payout coins fly from. */
  jobRef?: Ref<HTMLButtonElement>;
  onJobs?: () => void;
}

/** The top status bar: two LCD wells for LoC and cash, their rates, and the payroll alarm. */
export function Header({ state, live, locPulse, cashPulse, cashRef, jobRef, onJobs }: Props) {
  const display = useDisplay(live);
  const losing = state.cash_per_second < 0;
  const studio = state.studio;
  return (
    <header className="hud">
      <h1 className="hud__title">DEVOLUTION</h1>

      <div className="hud__counter" {...tip("Lines of code", "Spent on upgrades.")}>
        <Icon name="loc" />
        <div className="hud__well">
          <span key={locPulse} className={`hud__num loc${locPulse ? " bump" : ""}`}>
            {formatNumber(display.loc)}
          </span>
        </div>
        <span className="hud__rate loc">+{formatRate(state.loc_per_second)}/s</span>
      </div>

      <div
        className="hud__counter"
        {...(studio
          ? tip("Cash", "Paid when a job ships. Pays hires, stages and wages.")
          : tip("Cash", "Billed for every LoC. Pays hires, stages and wages."))}
      >
        <Icon name="cash" />
        <div className="hud__well" ref={cashRef}>
          <span key={cashPulse} className={`hud__num money${cashPulse ? " bump" : ""}`}>
            {formatMoney(display.cash)}
          </span>
        </div>
        {state.quiet_quitting ? (
          <span className="hud__rate bad">$0/s</span>
        ) : (
          <span className={`hud__rate ${losing ? "bad" : "good"}`}>
            {formatCashRate(state.cash_per_second)}
          </span>
        )}
      </div>

      {studio && (
        <button
          type="button"
          ref={jobRef}
          className={`hud__job${studio.job ? "" : " hud__job--idle"}${display.jobDueIn !== null && display.jobDueIn < 0 ? " hud__job--late" : ""}`}
          onClick={onJobs}
          {...tip(
            studio.job ? studio.job.title : "No job on",
            studio.job
              ? `For ${studio.job.client}. Ships at ${formatNumber(studio.job.size)} LoC.`
              : "Open Jobs and take one: code only pays when it ships.",
            `Reputation ${studio.rep}${studio.next_star_rep !== null ? ` (next ★ at ${studio.next_star_rep})` : ""}.`,
          )}
        >
          <span className="hud__stars" aria-label={`${studio.stars} stars`}>
            {"★".repeat(studio.stars)}
            <span className="stars__off">{"★".repeat(5 - studio.stars)}</span>
          </span>
          {studio.autopilot && <span className="hud__auto">Auto</span>}
          {studio.job ? (
            <>
              <span
                className="hud__jobbar"
                style={
                  {
                    "--fill": Math.min(1, (display.jobProgress ?? 0) / studio.job.size),
                  } as CSSProperties
                }
              >
                <span />
              </span>
              <span className="hud__jobtime">
                {display.jobDueIn !== null && display.jobDueIn < 0
                  ? "LATE"
                  : formatDuration(Math.max(0, display.jobDueIn ?? 0))}
              </span>
            </>
          ) : (
            <span className="hud__jobtime">No job</span>
          )}
        </button>
      )}

      {studio?.pizza_in != null && (
        <p
          className="hud__buff"
          role="status"
          {...tip("Pizza Friday", `Everyone writes ${PIZZA_MULT}× code.`)}
        >
          Pizza ×{PIZZA_MULT} <b>{formatDuration(display.pizzaIn ?? studio.pizza_in)}</b>
        </p>
      )}

      {studio?.event?.kind === "coffee" && (
        <p
          className="hud__buff hud__buff--bad"
          role="status"
          {...tip("Coffee machine broke", "Everyone at half speed. Click the machine to fix it.")}
        >
          No coffee ×0.5
        </p>
      )}

      {studio?.event?.kind === "outage" && (
        <p className="hud__alarm" role="alert">
          <Icon name="warning" />
          <span>
            Prod down <b>{studio.event.crawling?.length ?? 0}</b>
          </span>
        </p>
      )}

      {studio && studio.income > 0 && (
        <p
          className="hud__income"
          {...tip("Retainers", "Happy clients paying you every second for a while.")}
        >
          +{formatCashRate(studio.income).replace(/^\+/, "")}
        </p>
      )}

      {display.payrollIn !== null && (
        <p
          className="hud__alarm"
          role="status"
          {...tip("Payroll", "Cash runs out at this rate. Ship a job before it does.")}
        >
          <Icon name="warning" />
          <span>
            {studio ? "Payroll" : "Payroll bounces in"} <b>{formatDuration(display.payrollIn)}</b>
          </span>
        </p>
      )}
    </header>
  );
}
