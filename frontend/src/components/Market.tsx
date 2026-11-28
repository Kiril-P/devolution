import { useState } from "react";
import {
  activeEvents,
  genreHeat,
  isDeclining,
  isSaturated,
  launchesIn,
  MUST_HAVE_NOTICE_YEARS,
  mustHaves,
  shareVs,
  trending,
} from "../game/market";
import type { Content, Save } from "../game/model";
import { monthLabel, yearAt } from "../game/rules";
import { Section, nameOf } from "./ui";

const launches = (n: number) => `${n} launch${n === 1 ? "" : "es"} this year`;

const TABS = ["Trends", "Rivals", "Must-haves"] as const;

/** The market intelligence panel (design §8.4), refreshed every month. */
export function Market(props: { content: Content; save: Save }) {
  const { content: c, save } = props;
  const [tab, setTab] = useState<(typeof TABS)[number]>("Trends");
  const year = yearAt(c, save.day);
  const hot = trending(c, save);
  // Genres on the market: released by now, or already researched by this studio.
  const genres = c.genres.filter(
    (g) => g.year <= year || g.start || save.unlocked.includes(`genre:${g.id}`),
  );
  const next = c.rivals.find((r) => r.date > year);
  const must = mustHaves(c, save);
  return (
    <div className="market">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tabs__tab${tab === t ? " tabs__tab--on" : ""}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Trends" && (
        <>
          <Section title="Trending this month" note="Releasing into a trend sells more">
            <p>
              🔥 {hot.genres.map((g) => nameOf(c.genres, g)).join(", ")} ·{" "}
              {hot.topics.map((t) => nameOf(c.topics, t)).join(", ")}
            </p>
          </Section>
          <Section title="Genres">
            <ul className="rows rows--tight">
              {genres
                .map((g) => ({ g, heat: genreHeat(c, g, save.day) }))
                .sort((a, b) => b.heat - a.heat)
                .map(({ g, heat }) => {
                  const sat = isSaturated(c, save, g.id);
                  const dec = isDeclining(c, g, save.day);
                  return (
                    <li key={g.id} className="buyrow">
                      <span className="buyrow__name">
                        {g.name}
                        {hot.genres.includes(g.id) && " 🔥"}
                      </span>
                      <span className="heat" aria-label={`demand ${heat.toFixed(2)}`}>
                        <span
                          className="heat__bar"
                          style={{ width: `${Math.min(100, heat * 50)}%` }}
                        />
                      </span>
                      <span className={sat || dec ? "bad" : "muted"}>
                        {sat
                          ? `Crowded: ${launches(launchesIn(c, save, g.id))}`
                          : dec
                            ? "Declining"
                            : launches(launchesIn(c, save, g.id))}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Section>
          {activeEvents(c, year).length > 0 && (
            <Section title="In the news">
              {activeEvents(c, year).map((e) => (
                <p key={e.id}>
                  <b>{e.name}</b> <span className="muted">until {monthLabel(c, e.end)}.</span>{" "}
                  {e.text}
                </p>
              ))}
            </Section>
          )}
        </>
      )}

      {tab === "Rivals" && (
        <Section title="Recent launches" note="Same genre within a year = competition">
          <ul className="rows rows--tight">
            {c.rivals
              .filter((r) => r.date <= year && r.date > year - 4)
              .sort((a, b) => b.date - a.date)
              .map((r) => {
                const mine = save.apps.filter(
                  (a) =>
                    a.spec.genre === r.genre && Math.abs(yearAt(c, a.launch_day) - r.date) <= 1,
                );
                return (
                  <li key={r.id} className="rival">
                    <span className="buyrow__name">
                      {r.name} <span className="muted">· {monthLabel(c, r.date)}</span>
                    </span>
                    <span className="muted">
                      {nameOf(c.genres, r.genre)} · {nameOf(c.topics, r.topic)} · quality{" "}
                      {r.quality}/10
                    </span>
                    {mine.map((a) => {
                      const share = shareVs(a.review, r.quality);
                      return (
                        <span key={a.id} className={share > 0.5 ? "good" : "bad"}>
                          vs your {a.name}: you hold {Math.round(share * 100)}%
                          {r.topic === a.spec.topic ? "" : " (same genre only)"}
                        </span>
                      );
                    })}
                  </li>
                );
              })}
          </ul>
          {next && (
            <p className="muted">
              Rumour: a big {nameOf(c.genres, next.genre)} launch is coming in{" "}
              {Math.floor(next.date)}.
            </p>
          )}
        </Section>
      )}

      {tab === "Must-haves" && (
        <Section
          title="Features users expect"
          note={`Apps without them lose ${Math.round((1 - c.balance.missing_expected) * 100)}% each`}
        >
          {must.length === 0 ? (
            <p className="muted">
              Nothing yet. A feature shows up here {MUST_HAVE_NOTICE_YEARS} years before users start
              to expect it.
            </p>
          ) : (
            <ul className="rows rows--tight">
              {must.map(({ feature: f, now, owned }) => (
                <li key={f.id} className="buyrow">
                  <span className="buyrow__name">{f.name}</span>
                  <span className="muted">
                    {f.expected_genres.length
                      ? f.expected_genres.map((g) => nameOf(c.genres, g)).join(", ")
                      : "every app"}
                  </span>
                  <span className={now ? "bad" : "muted"}>
                    {now ? "expected now" : `from ${monthLabel(c, f.expected_from!)}`}
                  </span>
                  <span className={owned ? "good" : "muted"}>
                    {owned ? "owned" : "unlock in R&D"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
