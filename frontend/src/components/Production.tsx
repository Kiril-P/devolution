import { useEffect, useRef, useState } from "react";
import { formatCents, formatMoney, formatNumber, formatRate } from "../format";
import type { Content, Save } from "../game/model";
import { clickRate, production, type ClickSample } from "../game/production";
import { perMinute } from "./ui";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const times = (x: number) => `×${formatRate(Math.round(x * 100) / 100)}`;

/** The founder's clicks per second over the last few seconds, while this panel is open. */
function useClickRate(clicks: number): number {
  const samples = useRef<ClickSample[]>([]);
  const [rate, setRate] = useState(0);
  useEffect(() => {
    const t = Date.now();
    samples.current = [...samples.current.filter((s) => t - s.t <= 10_000), { t, clicks }];
  }, [clicks]);
  useEffect(() => {
    const id = window.setInterval(() => setRate(clickRate(samples.current, Date.now())), 1000);
    return () => window.clearInterval(id);
  }, []);
  return rate;
}

function Row({ k, v, tone }: { k: string; v: string; tone?: "bad" | "good" }) {
  return (
    <div className={`stats__row${tone ? ` stats__row--${tone}` : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

/** Who writes how much code, what's being lost, where bugs come from, and who pays for themselves. */
export function Production({ content: c, save }: { content: Content; save: Save }) {
  const cps = useClickRate(save.stats.clicks);
  const p = production(c, save, cps);
  const net = p.money.appIncomePerMonth - p.money.salariesPerMonth;

  return (
    <div className="prod">
      <h3 className="sect__title">
        Production <span className="sect__note">{formatRate(p.totalLps)} LOC/s</span>
      </h3>
      <dl className="stats">
        <Row
          k={`You (${formatRate(Math.round(cps * 10) / 10)} clicks/s × ${formatRate(p.founder.locPerClick)} LOC)`}
          v={`${formatRate(p.founder.lps)} LOC/s`}
        />
        <Row k="Team" v={`${formatRate(p.teamLps)} LOC/s`} />
        {p.upgradeGain > 0 && (
          <Row k="Added by upgrades" v={`+${formatRate(p.upgradeGain)} LOC/s`} tone="good" />
        )}
        {p.striking && (
          <Row
            k="Lost to the strike (payroll bounced)"
            v={`−${formatRate(p.strikeLoss)} LOC/s`}
            tone="bad"
          />
        )}
      </dl>

      {p.roles.length === 0 ? (
        <p className="empty">No staff yet: every line is yours. Hire someone in the Team window.</p>
      ) : (
        <table className="prod__table">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col">LOC/s</th>
              <th scope="col">Output</th>
              <th scope="col">Bugs</th>
              <th scope="col">Salary/mo</th>
              <th scope="col">Code worth/mo</th>
              <th scope="col">Net/mo</th>
            </tr>
          </thead>
          <tbody>
            {p.roles.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  {r.count} × {r.name}
                </th>
                <td>
                  {formatRate(r.lps)}
                  {r.boost !== 1 && <span className="muted"> {times(r.boost)}</span>}
                </td>
                <td>{pct(r.share)}</td>
                <td>
                  {pct(r.bugShare)}
                  <span className="muted"> {times(r.bugRate)}</span>
                </td>
                <td>{formatMoney(r.salaryPerMonth)}</td>
                <td className={r.valuePerMonth < r.salaryPerMonth ? "prod__bad" : undefined}>
                  {formatMoney(r.valuePerMonth)}
                </td>
                <td className={r.netPerMonth < 0 ? "prod__bad" : "prod__good"}>
                  {r.netPerMonth >= 0 ? "+" : ""}
                  {formatMoney(r.netPerMonth)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 className="sect__title">Money per month</h3>
      <dl className="stats">
        <Row k="Salaries" v={`−${formatMoney(p.money.salariesPerMonth)}`} />
        <Row k="App income now" v={formatMoney(p.money.appIncomePerMonth)} />
        <Row k="Apps − salaries" v={formatMoney(net)} tone={net < 0 ? "bad" : "good"} />
        <Row
          k={`Team's code at ${formatCents(p.money.rate)}/LOC`}
          v={formatMoney(p.money.valuePerMonth)}
        />
      </dl>
      <p className="muted prod__note">
        Code turns into cash when it ships: contracts pay this rate or more, apps pay by sales. A
        red &quot;code worth&quot; means that role writes less than its salary at this rate.
      </p>

      <h3 className="sect__title">Bugs</h3>
      <dl className="stats">
        <Row k="Team bug rate (LOC-weighted)" v={times(p.bugs.teamRate)} />
        <Row
          k="DevOps upgrades"
          v={times(p.bugs.devops)}
          tone={p.bugs.devops < 1 ? "good" : undefined}
        />
        <Row k="New projects get" v={`${times(p.bugs.multiplier)} bugs`} />
        <Row
          k="Automatic fixes"
          v={
            p.bugs.autofixSeconds === null
              ? "needs QA Automation"
              : `one every ${formatRate(Math.round(p.bugs.autofixSeconds * 10) / 10)} s`
          }
        />
        <Row
          k="Bug duty"
          v={
            p.bugs.duty > 0
              ? `${Math.round(p.bugs.duty * 100)}% of the team · ${perMinute(p.bugs.dutyPerSecond)} bugs/min while bugs are open`
              : "off"
          }
        />
        <Row k="Fixed by hand / by the team" v={`${p.bugs.byHand} / ${p.bugs.auto}`} />
      </dl>
      {p.bugs.projects.length > 0 && (
        <table className="prod__table">
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Bugs</th>
              <th scope="col">Found</th>
              <th scope="col">Fixed</th>
              <th scope="col">Open</th>
            </tr>
          </thead>
          <tbody>
            {p.bugs.projects.map((b) => (
              <tr key={b.id}>
                <th scope="row">
                  {b.name}
                  {b.fromSpec > 0 && (
                    <span className="muted">
                      {" "}
                      (+{formatNumber(b.fromSpec)} from platforms and features)
                    </span>
                  )}
                </th>
                <td>{b.total}</td>
                <td>{b.spawned}</td>
                <td>{b.fixed}</td>
                <td className={b.open > 0 ? "prod__bad" : undefined}>{b.open}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
