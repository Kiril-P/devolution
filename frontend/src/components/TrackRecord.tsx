import { formatMoney } from "../format";
import type { Content, Save } from "../game/model";
import { trackRecord, type Group, type Now } from "../game/record";
import { nameOf } from "./ui";

const NOW_TEXT: Record<Now, string> = {
  hot: "▲ hot",
  crowded: "● crowded",
  cooling: "▼ cooling",
  steady: "steady",
};

const MODEL_TEXT = { paid: "paid", subscription: "subscription", ads: "ads" } as const;

const pct = (x: number, total: number) => (total > 0 ? `${Math.round((x / total) * 100)}%` : "-");

function GroupTable({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <table className="prod__table">
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <th scope="col">Apps</th>
          <th scope="col">Earned</th>
          <th scope="col">Avg review</th>
          <th scope="col">Now</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g) => (
          <tr key={g.id}>
            <th scope="row">{g.name}</th>
            <td>{g.apps}</td>
            <td>{formatMoney(g.earned)}</td>
            <td>{g.avgReview.toFixed(1)}</td>
            <td className={`record__now record__now--${g.now}`}>
              {NOW_TEXT[g.now]}
              {g.now === "cooling" && g.heatThen > 0 && (
                <span className="muted"> ×{(g.heatNow / g.heatThen).toFixed(2)} since launch</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What has earned you money so far, and how those choices look in this month's market. */
export function TrackRecord({ content: c, save }: { content: Content; save: Save }) {
  const r = trackRecord(c, save);
  const i = r.income;
  const money: [string, number][] = [
    [
      i.contractsDone > 0
        ? `Contracts (${i.contractsDone} delivered, avg ${formatMoney(i.avgContract)})`
        : "Contracts",
      i.contracts,
    ],
    ["Apps · paid", i.paid],
    ["Apps · subscription", i.subscription],
    ["Apps · ads", i.ads],
  ];

  return (
    <div className="prod record">
      <h3 className="sect__title">
        Track record <span className="sect__note">What worked then. Tastes change.</span>
      </h3>
      <dl className="stats">
        {money.map(([k, v]) => (
          <div key={k} className="stats__row">
            <dt>{k}</dt>
            <dd>
              {formatMoney(v)} <span className="muted">{pct(v, i.total)}</span>
            </dd>
          </div>
        ))}
      </dl>

      {r.bestApps.length === 0 ? (
        <p className="empty">No apps shipped yet. Contracts paid for everything so far.</p>
      ) : (
        <>
          <h3 className="sect__title">Your best apps</h3>
          <ol className="rows rows--tight record__apps">
            {r.bestApps.map((a) => (
              <li key={a.id} className="buyrow">
                <span className="buyrow__name">
                  {a.name}{" "}
                  <span className="muted">
                    {nameOf(c.genres, a.genre)} × {nameOf(c.topics, a.topic)} ·{" "}
                    {MODEL_TEXT[a.model]} · {a.review.toFixed(1)}/10
                  </span>
                </span>
                <span className="buyrow__note">{formatMoney(a.earned)}</span>
                {a.why.length > 0 && (
                  <span className="muted record__why">
                    Why it worked:{" "}
                    {a.why.map((f) => `${f.label} ×${f.mult.toFixed(2)}`).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ol>
          <GroupTable title="Genre" rows={r.byGenre} />
          <GroupTable title="Topic" rows={r.byTopic} />
          {r.bestCombo && (
            <p className="muted prod__note">
              Best combo: {nameOf(c.genres, r.bestCombo.genre)} ×{" "}
              {nameOf(c.topics, r.bestCombo.topic)}, {formatMoney(r.bestCombo.earned)} over{" "}
              {r.bestCombo.apps} {r.bestCombo.apps === 1 ? "app" : "apps"}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
