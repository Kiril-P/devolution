import { appStatus } from "../game/apps";
import { competition } from "../game/market";
import type { AppSpec, Breakdown, Content, PublishedApp, Save } from "../game/model";
import { levelOf, yearAt } from "../game/rules";
import { tip } from "./Tooltip";
import { Empty, Meter, Mult, gameTime, money, nameOf } from "./ui";

const STATUS_TEXT = {
  launch: "Launch week",
  growing: "Growing",
  peak: "At its peak",
  declining: "Declining",
  sunset: "Sunset",
} as const;

const BREAKDOWN: [keyof Breakdown, string][] = [
  ["synergy", "Genre × topic"],
  ["features", "Features"],
  ["model", "Business model"],
  ["popularity", "Market demand"],
  ["trend", "Trends"],
  ["bugs", "Bugs at launch"],
  ["mobile", "Mobile"],
  ["expected", "Must-have features"],
  ["sequel", "Sequel"],
];

/** Your published apps (design §6.7): what each earns now, over its life, and why. */
export function Portfolio(props: { content: Content; save: Save; onSequel(spec: AppSpec): void }) {
  const { content: c, save } = props;
  const apps = [...save.apps].sort((a, b) => b.launch_day - a.launch_day);
  const live = apps.filter((a) => appStatus(a, save.day) !== "sunset");
  const old = apps.filter((a) => appStatus(a, save.day) === "sunset");
  if (apps.length === 0)
    return (
      <Empty>No apps yet. Build one in New App: it earns money for months after launch.</Empty>
    );
  return (
    <div className="portfolio">
      <ul className="rows">
        {live.map((a) => (
          <AppRow key={a.id} c={c} save={save} a={a} onSequel={props.onSequel} />
        ))}
      </ul>
      {old.length > 0 && (
        <details className="portfolio__old">
          <summary>Sunset ({old.length})</summary>
          <ul className="rows">
            {old.map((a) => (
              <AppRow key={a.id} c={c} save={save} a={a} onSequel={props.onSequel} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function AppRow({
  c,
  save,
  a,
  onSequel,
}: {
  c: Content;
  save: Save;
  a: PublishedApp;
  onSequel(spec: AppSpec): void;
}) {
  const status = appStatus(a, save.day);
  const age = save.day - a.launch_day;
  const comp = competition(
    c,
    a.spec.genre,
    a.spec.topic,
    a.review,
    yearAt(c, a.launch_day),
    yearAt(c, save.day),
  );
  const canSequel = levelOf(c, save.xp) >= 5;
  return (
    <li className={`app app--${status}`}>
      <div className="app__head">
        <span className="app__name">{a.name}</span>
        <span className={`app__review ${a.review >= 7 ? "good" : a.review >= 4.5 ? "" : "bad"}`}>
          {a.review.toFixed(1)}/10
        </span>
      </div>
      <p className="muted app__sub">
        {nameOf(c.genres, a.spec.genre)} · {nameOf(c.topics, a.spec.topic)} · {a.spec.size} ·{" "}
        {a.spec.model}
        {a.open_bugs > 0 && <span className="bad"> · shipped with {a.open_bugs} 🐞</span>}
      </p>
      <Meter value={age} max={a.lifespan_days} tone="money" label="Lifespan" />
      <p className="app__line">
        <span>{STATUS_TEXT[status]}</span>
        <span className="money">
          {status === "sunset" ? "" : `${money(a.rate * c.balance.days_per_month)}/mo`}
        </span>
        <span className="muted">earned {money(a.earned)}</span>
      </p>
      <p className="app__line">
        <span
          className="linkish"
          tabIndex={0}
          {...tip(
            "Why it sells like this",
            ...BREAKDOWN.filter(([k]) => Math.abs(a.breakdown[k] - 1) > 0.005).map(
              ([k, label]) => `${label}: ×${a.breakdown[k].toFixed(2)}`,
            ),
            `Platforms reach: ${a.breakdown.reach.toFixed(2)}`,
            Math.abs(comp - 1) > 0.005 ? `Rivals right now: ×${comp.toFixed(2)}` : null,
          )}
        >
          Breakdown
        </span>
        {Math.abs(comp - 1) > 0.005 && (
          <span>
            rivals <Mult value={comp} />
          </span>
        )}
        <span className="muted">
          {status === "sunset"
            ? "retired"
            : `${gameTime(c, Math.max(0, a.lifespan_days - age))} left`}
        </span>
        {canSequel && (
          <button
            type="button"
            className="btn"
            onClick={() => onSequel({ ...a.spec, sequel_of: a.id })}
            {...tip(
              "Version 2.0",
              "Same genre and topic. A hit makes the sequel sell better; rushing it out within a year sells worse.",
            )}
          >
            Sequel
          </button>
        )}
      </p>
    </li>
  );
}
