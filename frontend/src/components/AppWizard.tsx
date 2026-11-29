import { useState } from "react";
import {
  MODELS,
  FEATURE_PAYBACK,
  featurePayback,
  FIT,
  SIZES,
  fitOf,
  missingMustHaves,
  modelFit,
  modelLifetime,
  quote,
  specProblem,
  synergyKnown,
  synergyOf,
} from "../game/apps";
import { isSaturated, platformReach, trending } from "../game/market";
import type { Fit } from "../game/apps";
import type { AppSpec, Content, Model, Save, Tier } from "../game/model";
import type { Derived } from "../game/rules";
import { eventMults } from "../game/market";
import { isAvailable, levelOf, rateAt, yearAt, type UnlockKind } from "../game/rules";
import { appName, nextNameRoll } from "../game/appNames";
import { SLOTS_FULL } from "./Contracts";
import { blockable } from "./Tooltip";
import { Mult, gameTime, loc, money, nameOf, realTime } from "./ui";

const IN_RND = "Unlock it in R&D (Upgrades) first.";

const STEPS = ["Size", "Genre & topic", "Platforms", "Features", "Business"] as const;

const SYNERGY_WORD = (v: number) =>
  v >= 1.25 ? "Great" : v >= 1.05 ? "Good" : v > 0.95 ? "OK" : v >= 0.75 ? "Poor" : "Terrible";
const MODEL_WORD = (v: number) =>
  v >= 1.15 ? "Great" : v >= 1.05 ? "Good" : v > 0.95 ? "OK" : v >= 0.8 ? "Poor" : "Bad";
/** A feature's fit as the wizard shows it: the sales it adds to this genre, on top of its code. */
const FIT_LABEL: Record<Fit, string> = {
  great: `Great +${Math.round(FIT.great * 100)}%`,
  good: `Good +${Math.round(FIT.good * 100)}%`,
  neutral: "Neutral fit",
  bad: `Bad ${Math.round(FIT.bad * 100)}%`,
};
const FIT_CLASS: Record<Fit, string> = {
  great: "good",
  good: "good",
  neutral: "muted",
  bad: "bad",
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const MODEL_TEXT: Record<Model, string> = {
  paid: "Paid upfront: the biggest launch week, then sales drop off fast. Best for utility software and games.",
  subscription: "Subscription: grows, holds steady, fades at the end. Best for ongoing services.",
  ads: "Ad-supported: like subscription but scales with how many people can reach it. Poor on professional or sensitive topics.",
};

export function emptySpec(c: Content, save: Save): AppSpec {
  const own = (k: UnlockKind, items: { id: string }[]) =>
    items.find((x) => isAvailable(c, save, k, x.id))?.id ?? "";
  // Start from a genre that isn't crowded, if there is one.
  const genres = c.genres.filter((g) => isAvailable(c, save, "genre", g.id));
  const genre = (genres.find((g) => !isSaturated(c, save, g.id)) ?? genres[0])?.id ?? "";
  return {
    size: "small",
    genre,
    topic: own("topic", c.topics),
    platforms: [own("platform", c.platforms)].filter(Boolean),
    features: [],
    model: "paid",
    sequel_of: null,
  };
}

/** The five-step app designer (design §6.1) with a live summary. */
export function AppWizard(props: {
  content: Content;
  save: Save;
  derived: Derived;
  initial?: AppSpec;
  onStart(spec: AppSpec, name: string): boolean;
  onOpenRnd(): void;
}) {
  const { content: c, save, derived: d } = props;
  const [step, setStep] = useState(0);
  // A sequel starts from the original's spec, minus platforms that have been retired since.
  const [spec, setSpec] = useState<AppSpec>(() => {
    if (!props.initial) return emptySpec(c, save);
    const now = yearAt(c, save.day);
    const live = (id: string) => {
      const p = c.platforms.find((x) => x.id === id);
      return Boolean(p) && (p!.until === null || now < p!.until);
    };
    const platforms = props.initial.platforms.filter(live);
    return { ...props.initial, platforms };
  });
  // null = use the generated name, which follows genre and topic until the player types.
  const [typed, setTyped] = useState<string | null>(() =>
    props.initial?.sequel_of ? sequelName(save, props.initial.sequel_of) : null,
  );
  const [nameRoll, setNameRoll] = useState(0);
  const year = yearAt(c, save.day);
  const level = levelOf(c, save.xp);
  const hot = trending(c, save);
  const slots = c.balance.apps[spec.size].slots;
  const known = synergyKnown(save, spec.genre, spec.topic);
  const genreKnown =
    save.researched.includes(spec.genre) ||
    save.known_pairs.some((k) => k.startsWith(`${spec.genre}:`));
  const problem = specProblem(c, save, spec);
  const q = quote(c, save, spec);
  const capacity = d.teamLps + c.balance.assumed_clicks * d.locPerClick;
  const missing = missingMustHaves(c, spec, year);
  // What a contract of the same tier pays for this much code, to compare with.
  const contractPay =
    q.loc *
    rateAt(c, save.day) *
    c.balance.contracts[spec.size].premium *
    eventMults(c, year).contracts;
  const set = (patch: Partial<AppSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const toggle = (list: string[], id: string, max = Infinity) =>
    list.includes(id) ? list.filter((x) => x !== id) : list.length < max ? [...list, id] : list;
  const sequel = Boolean(spec.sequel_of);
  const suggested = appName(spec.genre, spec.topic, save.seed + save.serial, nameRoll);
  const name = typed?.trim() || suggested;
  const reroll = () => {
    setTyped(null);
    setNameRoll((n) => nextNameRoll(spec.genre, spec.topic, save.seed + save.serial, n));
  };

  const lockedNote = (k: UnlockKind, item: { id: string }) =>
    isAvailable(c, save, k, item.id) ? null : "unlock in R&D";

  return (
    <div className="wiz">
      <nav className="wiz__steps">
        {STEPS.map((s, i) => (
          <button
            key={s}
            type="button"
            className={`wiz__step${i === step ? " wiz__step--on" : ""}`}
            onClick={() => setStep(i)}
          >
            {i + 1}. {s}
          </button>
        ))}
      </nav>

      <div className="wiz__body">
        {step === 0 && (
          <div className="choices">
            {SIZES.map((t: Tier) => {
              const sz = c.balance.apps[t];
              const locked = level < sz.level;
              return (
                <button
                  key={t}
                  type="button"
                  className={`choice${spec.size === t ? " choice--on" : ""}`}
                  {...blockable(
                    locked && `Opens at studio level ${sz.level}.`,
                    () => set({ size: t, features: spec.features.slice(0, sz.slots) }),
                    `${t[0].toUpperCase() + t.slice(1)} app`,
                    (sz.target_seconds ?? 0) > 0 &&
                      `Grows with your studio: at least ${realTime(sz.target_seconds!)} of your whole team's work, so a bigger team's app earns more. Bugs don't grow with it.`,
                  )}
                >
                  <span className="choice__name">{t[0].toUpperCase() + t.slice(1)}</span>
                  <span className="muted">
                    {locked
                      ? `Studio level ${sz.level}`
                      : `${sz.slots} features · earns for ${sz.lifespan_months[0]}-${sz.lifespan_months[1]} months`}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {step === 1 && (
          <div className="wiz__cols">
            <div>
              <h4 className="wiz__h">Genre</h4>
              <div className="choices choices--grid">
                {c.genres.map((g) => {
                  const note = lockedNote("genre", g);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      className={`choice${spec.genre === g.id ? " choice--on" : ""}`}
                      {...blockable(
                        note ? IN_RND : sequel && "A sequel keeps the original's genre.",
                        () =>
                          set({
                            genre: g.id,
                            platforms: spec.platforms.filter((p) => okPlatform(c, p, g.id)),
                          }),
                        g.name,
                        g.description,
                      )}
                    >
                      <span className="choice__name">
                        {g.name}
                        {hot.genres.includes(g.id) && " 🔥"}
                      </span>
                      <span className="muted">
                        {note ?? (isSaturated(c, save, g.id) ? "crowded" : "")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <h4 className="wiz__h">Topic</h4>
              <div className="choices choices--grid">
                {c.topics.map((t) => {
                  const note = lockedNote("topic", t);
                  const syn = synergyKnown(save, spec.genre, t.id)
                    ? SYNERGY_WORD(synergyOf(c, spec.genre, t.id))
                    : "?";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`choice${spec.topic === t.id ? " choice--on" : ""}`}
                      {...blockable(
                        note ? IN_RND : sequel && "A sequel keeps the original's topic.",
                        () => set({ topic: t.id }),
                      )}
                    >
                      <span className="choice__name">
                        {t.name}
                        {hot.topics.includes(t.id) && " 🔥"}
                      </span>
                      <span className={syn === "?" ? "muted" : synergyClass(syn)}>
                        {note ?? `fit: ${syn}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="choices choices--grid">
            {c.platforms
              .filter((p) => p.until === null || year < p.until)
              .map((p) => {
                const note =
                  lockedNote("platform", p) ??
                  (okPlatform(c, p.id, spec.genre) ? null : "not for this genre");
                const on = spec.platforms.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`choice${on ? " choice--on" : ""}`}
                    {...blockable(
                      note && (note === "not for this genre" ? "Not made for this genre." : IN_RND),
                      () => set({ platforms: toggle(spec.platforms, p.id) }),
                      p.name,
                      p.description || undefined,
                      `Each platform after the first adds +${Math.round(p.loc * 100)}% code and more bugs.`,
                    )}
                  >
                    <span className="choice__name">{p.name}</span>
                    <span className="muted">
                      {note ?? `reach ${platformReach(c, p.id, year, spec.genre).toFixed(2)}`}
                    </span>
                  </button>
                );
              })}
          </div>
        )}

        {step === 3 && (
          <>
            <p className="muted wiz__hint">
              {spec.features.length}/{slots} slots. Each feature adds code and bugs, and earns back
              more than the code it costs: +{Math.round(FEATURE_PAYBACK * 100)}% revenue for every
              +100% code, unless it's a Bad fit (then its code earns nothing). A feature that fits
              the genre adds sales on top.{" "}
              {genreKnown
                ? "The fit % is the extra sales in this genre."
                : "Publish this genre once (or research it) to see how well features fit."}
            </p>
            <div className="choices choices--grid">
              {c.features.map((f) => {
                const note = lockedNote("feature", f);
                const on = spec.features.includes(f.id);
                const fit = fitOf(c, f.id, spec.genre, spec.topic) ?? "neutral";
                const must = missing.some((m) => m.id === f.id);
                // The code's payback gives a Bad fit away, so it shows only once fits are known.
                const payback = genreKnown
                  ? `+${pct(featurePayback(c, f.id, spec.genre, spec.topic))}`
                  : `up to +${pct(FEATURE_PAYBACK * f.loc)}`;
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`choice${on ? " choice--on" : ""}`}
                    {...blockable(
                      note
                        ? IN_RND
                        : !on &&
                            spec.features.length >= slots &&
                            `All ${slots} feature slots are taken. A bigger app has more.`,
                      () => set({ features: toggle(spec.features, f.id, slots) }),
                      f.name,
                      f.description || undefined,
                      `+${Math.round(f.loc * 100)}% code, +${f.bugs} bugs, ${payback} revenue.`,
                    )}
                  >
                    <span className="choice__name">{f.name}</span>
                    <span className={genreKnown && !note ? FIT_CLASS[fit] : "muted"}>
                      {note ?? (genreKnown ? FIT_LABEL[fit] : "?")}
                    </span>
                    {!note && (
                      <span className="muted">
                        +{Math.round(f.loc * 100)}% code ·{" "}
                        <span className="money">{payback} revenue</span>
                      </span>
                    )}
                    {must && !note && <span className="bad">must-have</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div className="choices">
              {MODELS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`choice${spec.model === m ? " choice--on" : ""}`}
                  onClick={() => set({ model: m })}
                >
                  <span className="choice__name">
                    {m === "paid"
                      ? "Paid upfront"
                      : m === "subscription"
                        ? "Subscription"
                        : "Ad-supported"}
                  </span>
                  <span className="muted">
                    {MODEL_TEXT[m]}{" "}
                    {m === "paid" && modelLifetime(c, m) < 1
                      ? `Earns ${pct(1 - modelLifetime(c, m))} less over its life. `
                      : ""}
                    {genreKnown
                      ? `Fit here: ${MODEL_WORD(modelFit(c, { ...spec, model: m }, year))}.`
                      : ""}
                  </span>
                </button>
              ))}
            </div>
            <label className="wiz__name">
              Name
              <span className="wiz__name-row">
                <input
                  value={typed ?? suggested}
                  maxLength={40}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={suggested}
                />
                <button type="button" className="btn" onClick={reroll} title="Roll another name">
                  Reroll
                </button>
              </span>
            </label>
          </>
        )}
      </div>

      <aside className="wiz__sum">
        <p>
          <b>{name}</b>
          {sequel && <span className="chip">sequel</span>}
        </p>
        <p className="muted">
          {spec.size} · {nameOf(c.genres, spec.genre)} · {nameOf(c.topics, spec.topic)}
        </p>
        <dl className="facts">
          <dt>Code</dt>
          <dd className="loc">{loc(q.loc)}</dd>
          <dt>Time</dt>
          <dd>≈ {realTime(q.loc / Math.max(1, capacity))}</dd>
          <dt>Bugs</dt>
          <dd className="bad">
            {q.bugRange[0]}-{q.bugRange[1]}
          </dd>
          <dt>Lifespan</dt>
          <dd>
            {gameTime(c, q.lifespanDays[0])}-{gameTime(c, q.lifespanDays[1])}
          </dd>
          <dt>Reach</dt>
          <dd>{q.reach.toFixed(2)}</dd>
          <dt>Synergy</dt>
          <dd>
            {known ? (
              <span className={synergyClass(SYNERGY_WORD(q.breakdown.synergy))}>
                {SYNERGY_WORD(q.breakdown.synergy)}
              </span>
            ) : (
              "?"
            )}
          </dd>
          <dt>Trend</dt>
          <dd>
            <Mult value={q.breakdown.trend} />
          </dd>
          {q.breakdown.mobile < 1 && (
            <>
              <dt>Mobile</dt>
              <dd className="bad">needs a phone platform</dd>
            </>
          )}
          {q.breakdown.expected < 1 && (
            <>
              <dt>Expected</dt>
              <dd className="bad">
                missing {missing.map((f) => f.name).join(", ")} (
                <Mult value={q.breakdown.expected} />)
              </dd>
            </>
          )}
          {q.competition < 0.995 && (
            <>
              <dt>Competition</dt>
              <dd>
                <Mult value={q.competition} /> today
              </dd>
            </>
          )}
          {q.code > 1 && genreKnown && (
            <>
              <dt>Features</dt>
              <dd className="money" title="Revenue the features' code adds, before fit">
                +{pct(q.code - 1)} revenue
              </dd>
            </>
          )}
          <dt>Revenue</dt>
          <dd className="money">
            {known && genreKnown ? `≈ ${money(q.lifetime * q.competition)}` : "?"}
          </dd>
          <dt>As a contract</dt>
          <dd className="muted" title="What a contract with this much code would pay today">
            {money(contractPay)}
          </dd>
        </dl>
        {problem ? (
          <p className="bad wiz__problem">
            {problem}{" "}
            {problem.includes("own") && (
              <button type="button" className="linkish" onClick={props.onOpenRnd}>
                Open R&D
              </button>
            )}
          </p>
        ) : (
          <p className="muted">Fix every bug before you publish: bugs cost sales and reviews.</p>
        )}
      </aside>
      <div className="wiz__nav">
        <span className="wiz__mini">
          <span className="loc">{loc(q.loc)}</span>
          <span>≈ {realTime(q.loc / Math.max(1, capacity))}</span>
          <span className="bad">
            🐞 {q.bugRange[0]}-{q.bugRange[1]}
          </span>
          <span className="money">
            {known && genreKnown ? `≈ ${money(q.lifetime * q.competition)}` : "$ ?"}
          </span>
        </span>
        {step > 0 && (
          <button type="button" className="btn" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn" onClick={() => setStep(step + 1)}>
            Next
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--go"
            {...blockable(problem ?? (d.freeSlots === 0 && SLOTS_FULL), () => {
              if (props.onStart(spec, name)) {
                setStep(0);
                setTyped(null);
                setNameRoll(0);
                setSpec(emptySpec(c, save));
              }
            })}
          >
            Start building
          </button>
        )}
      </div>
    </div>
  );
}

function okPlatform(c: Content, platformId: string, genre: string) {
  const p = c.platforms.find((x) => x.id === platformId);
  return Boolean(p) && (p!.genres.length === 0 || p!.genres.includes(genre));
}

function synergyClass(word: string) {
  return word === "Great" || word === "Good" ? "good" : word === "OK" ? "muted" : "bad";
}

function sequelName(save: Save, id: string) {
  const orig = save.apps.find((a) => a.id === id)?.name ?? "App";
  const m = orig.match(/^(.*?)(\d+)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}` : `${orig} 2`;
}
