import type { Ref } from "react";
import { formatCashRate, formatDuration, formatMoney, formatNumber, formatRate } from "../format";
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
}

/** The top status bar: two LCD wells for LoC and cash, their rates, and the payroll alarm. */
export function Header({ state, live, locPulse, cashPulse, cashRef }: Props) {
  const display = useDisplay(live);
  const losing = state.cash_per_second < 0;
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
        {...tip("Cash", "Billed for every LoC. Pays hires, stages and wages.")}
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

      {display.payrollIn !== null && (
        <p className="hud__alarm" role="status">
          <Icon name="warning" />
          <span>
            Payroll bounces in <b>{formatDuration(display.payrollIn)}</b>
          </span>
        </p>
      )}
    </header>
  );
}
