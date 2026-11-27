import { useState } from "react";
import type { Content, Save, UpgradeCategory } from "../game/model";
import {
  levelOf,
  monthLabel,
  nextOffice,
  officeBlock,
  officeOf,
  rndPrice,
  unlockBlock,
  upgradeBlock,
  upgradePrice,
  yearAt,
  type UnlockKind,
} from "../game/rules";
import { UPGRADE_TABS, researchPrice } from "../game/tycoon";
import { tip } from "./Tooltip";
import { Section, money } from "./ui";

interface Props {
  content: Content;
  save: Save;
  tab?: UpgradeCategory;
  onBuy(id: string): void;
  onUnlock(kind: UnlockKind, id: string): void;
  onResearch(genre: string): void;
  onMove(): void;
}

/** Everything bought with money (design §7): R&D, training, DevOps, office and hardware. */
export function UpgradesTab(props: Props) {
  const [tab, setTab] = useState<UpgradeCategory>(props.tab ?? "rnd");
  return (
    <div className="upg">
      <div className="tabs" role="tablist">
        {UPGRADE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`tabs__tab${tab === t.id ? " tabs__tab--on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "rnd" && <Rnd {...props} />}
      {tab === "training" && <UpgradeList {...props} category="training" />}
      {tab === "devops" && <UpgradeList {...props} category="devops" />}
      {tab === "office" && (
        <>
          <OfficeCard {...props} />
          <UpgradeList {...props} category="office" />
        </>
      )}
    </div>
  );
}

function Rnd(props: Props) {
  const { content: c, save } = props;
  const level = levelOf(c, save.xp);
  const year = yearAt(c, save.day);
  const kinds: [
    UnlockKind,
    string,
    { id: string; name: string; description: string; cost: number; year: number; start: boolean }[],
  ][] = [
    ["genre", "Genres", c.genres],
    ["topic", "Topics", c.topics],
    ["platform", "Platforms", c.platforms],
    ["feature", "Features", c.features],
  ];
  return (
    <>
      <UpgradeList {...props} category="rnd" />
      {kinds.map(([kind, title, items]) => {
        const rows = items
          .filter((i) => !i.start && !save.unlocked.includes(`${kind}:${i.id}`))
          .filter((i) => i.year <= year + 2)
          .sort((a, b) => a.year - b.year || a.cost - b.cost);
        if (rows.length === 0) return null;
        return (
          <Section key={kind} title={title}>
            <ul className="rows rows--tight">
              {rows.map((i) => {
                const block = unlockBlock(c, save, kind, i.id);
                const price = rndPrice(c, i.cost, level);
                return (
                  <li key={i.id} className="buyrow">
                    <span className="buyrow__name" {...tip(i.name, i.description || undefined)}>
                      {i.name}
                    </span>
                    <span className="muted buyrow__note">{block ?? ""}</span>
                    <button
                      type="button"
                      className="btn"
                      disabled={Boolean(block) || save.cash < price}
                      onClick={() => props.onUnlock(kind, i.id)}
                    >
                      {money(price)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
      <Section title="Market research" note="Reveals every topic's fit for a genre">
        {level < 4 ? (
          <p className="muted">From studio level 4.</p>
        ) : (
          <ul className="rows rows--tight">
            {c.genres
              .filter((g) => !save.researched.includes(g.id) && g.year <= year)
              .map((g) => (
                <li key={g.id} className="buyrow">
                  <span className="buyrow__name">{g.name}</span>
                  <span />
                  <button
                    type="button"
                    className="btn"
                    disabled={save.cash < researchPrice(c, save)}
                    onClick={() => props.onResearch(g.id)}
                  >
                    {money(researchPrice(c, save))}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function UpgradeList(props: Props & { category: UpgradeCategory }) {
  const { content: c, save } = props;
  const year = yearAt(c, save.day);
  const items = c.upgrades
    .filter((u) => u.category === props.category && !save.upgrades.includes(u.id))
    .filter((u) => u.year <= year + 2)
    .filter((u) => props.category !== "training" || (save.staff[u.target ?? ""] ?? 0) > 0)
    // Training: only the next milestone per role.
    .filter(
      (u, i, all) =>
        props.category !== "training" || all.findIndex((x) => x.target === u.target) === i,
    )
    .sort((a, b) => a.order - b.order);
  const owned = c.upgrades.filter(
    (u) => u.category === props.category && save.upgrades.includes(u.id),
  );
  return (
    <Section
      title={UPGRADE_TABS.find((t) => t.id === props.category)!.label}
      note={owned.length ? `${owned.length} owned` : undefined}
    >
      {items.length === 0 && (
        <p className="muted">
          {props.category === "training"
            ? "Hire people to unlock their training."
            : "Nothing new to buy right now."}
        </p>
      )}
      <ul className="rows rows--tight">
        {items.map((u) => {
          const block = upgradeBlock(c, save, u);
          const price = upgradePrice(c, save, u);
          return (
            <li key={u.id} className="buyrow">
              <span className="buyrow__name" {...tip(u.name, u.description)}>
                {u.name}
              </span>
              <span className="muted buyrow__note">{block ?? u.description}</span>
              <button
                type="button"
                className="btn"
                disabled={Boolean(block) || save.cash < price}
                onClick={() => props.onBuy(u.id)}
              >
                {money(price)}
              </button>
            </li>
          );
        })}
      </ul>
      {owned.length > 0 && (
        <p className="muted owned">Owned: {owned.map((u) => u.name).join(", ")}</p>
      )}
    </Section>
  );
}

function OfficeCard(props: Props) {
  const { content: c, save } = props;
  const here = officeOf(c, save);
  const next = nextOffice(c, save);
  const block = officeBlock(c, save);
  return (
    <Section title="Office" note={here.name}>
      <p className="muted">{here.description}</p>
      {next ? (
        <div className="buyrow buyrow--office" data-tour-target="build">
          <span className="buyrow__name">
            Move to {next.name}
            <span className="muted">
              {" "}
              · {next.desks} desks · {next.remote >= 100000 ? "unlimited" : next.remote} remote ·{" "}
              {next.slots} project slots
            </span>
          </span>
          <span className="muted buyrow__note">
            {block ??
              (next.year > c.balance.start_year ? `open since ${monthLabel(c, next.year)}` : "")}
          </span>
          <button
            type="button"
            className="btn"
            disabled={Boolean(block) || save.cash < next.cost}
            onClick={props.onMove}
          >
            {money(next.cost)}
          </button>
        </div>
      ) : (
        <p className="muted">This is as far as it goes.</p>
      )}
    </Section>
  );
}
