import { memo, useState, type CSSProperties } from "react";
import { audio } from "../audio";
import { tip, tipCard } from "../components/Tooltip";
import type { Catalog, GameState } from "../game/types";
import { Ambient } from "./Ambient";
import * as art from "./assets";
import { Bubble } from "./Bubble";
import type { Burst } from "./fx";
import {
  CAT,
  CHARACTER,
  FOUNDER_DESK,
  FOUNDER_OFFSET,
  MUG_STEAM,
  ZZZ,
  SCENE_H,
  SCENE_W,
  STATION,
  WINDOW_RAIN,
  contentBox,
} from "./layout";
import { LIFE_TICK, bubbleAt, hash, isIdle, useFirstSeen, useRoamingCat, useTicker } from "./life";
import { HUDDLE_LINES, QUIET_LINES, TIER_LINES, pick } from "./lines";
import { seating, stageLayout } from "./model";
import {
  Character,
  Dust,
  Item,
  Prop,
  Shadow,
  Sprite,
  Strip,
  particleUrl,
  rect,
  type Mood,
} from "./parts";
import {
  deskProps,
  purchaseRect,
  remoteStaff,
  roomProps,
  stationProps,
  tvProps,
  type Purchase,
} from "./props";
import { EVENT_SIZE, EventSprite } from "./EventSprite";
import { WalkingProfessor, type ProfessorTalk } from "./Professor";
import { RoamingCat } from "./RoamingCat";
import { Tv } from "./Tv";

interface Props {
  state: GameState;
  catalog: Catalog;
  stageName: string;
  scale: number;
  /** Where the scene's top-left sits inside its box, in screen pixels (camera). */
  offset: { x: number; y: number };
  /** A slow pan for rooms bigger than the view, in screen pixels (0, 0 = still). */
  pan?: { x: number; y: number };
  onWriteCode(): void;
  bursts: Burst[];
  /** The player clicked recently: the founder types; otherwise they sit and breathe. */
  typing: boolean;
  lastBought: Purchase | null;
  /** A commit message floating up from the CRT. */
  commit: { id: number; text: string } | null;
  /** Bumps on every milestone: the whole office hops. */
  cheer: number;
  /** Contracts mode: click a random event (pizza box, ringing phone) while it's there. */
  onClaimEvent?(id: string, part?: number): void;
  /** The Professor's visit, if he's in (app/professor.ts). */
  professor?: ProfessorTalk | null;
}

/**
 * The pixel scene (spec §9): 480×270 native pixels, scaled by a whole number. Memoised:
 * it re-renders when the game state, camera or effects change, not on the counter clock.
 */
export const Scene = memo(function Scene(props: Props) {
  const { state, catalog, stageName, scale, offset, onWriteCode, bursts, typing } = props;
  const layout = stageLayout(state);
  const quiet = state.quiet_quitting;
  const light = art.asset(`stages/${state.stage}-light.png`);
  const fg = art.asset(`stages/${state.stage}-fg.png`);
  const desk = layout.founder;
  const rainSpot = WINDOW_RAIN[state.stage];
  const owned = new Set(state.upgrades);
  const rooms = roomProps(state);
  const remote = remoteStaff(state);
  const tvSpot = rooms.find((r) => r.id === "tv");
  const t = useTicker(LIFE_TICK);
  const huddle = owned.has("slack-huddles");

  // Lights go off row by row when payroll bounces, and come back on when it recovers.
  const [wasQuiet, setWasQuiet] = useState(quiet);
  const [recovered, setRecovered] = useState(false);
  if (wasQuiet !== quiet) {
    setWasQuiet(quiet);
    setRecovered(!quiet);
  }

  // Everything on screen has a key; anything that was not there when the scene first
  // rendered was just bought, so it drops in with a sparkle.
  const { seats, overflow } = seating(state, layout);
  const keys = [
    ...rooms.map((r) => `room:${r.id}`),
    ...state.upgrades.map((id) => `up:${id}`),
    ...seats.map((m) => `st:${m.tier}:${m.i}`),
    ...remote.flatMap((s) =>
      Array.from({ length: s.quantity }, (_, i) => `tile:${s.tier_id}:${i}`),
    ),
  ];
  const isNew = useFirstSeen(keys);

  // Who is talking right now: a person at a desk, or someone on the huddle TV.
  const b = bubbleAt(t);
  const speakers = [
    ...seats.map((m) => ({
      x: m.x + 18,
      y: m.y - 9,
      lines: quiet && m.paid ? QUIET_LINES : (TIER_LINES[m.tier] ?? QUIET_LINES),
    })),
    ...(huddle && tvSpot && remote.length > 0
      ? [{ x: tvSpot.x + 28, y: tvSpot.y - 2, lines: HUDDLE_LINES }]
      : []),
  ];
  const speaker = speakers.length ? speakers[Math.floor(b.speaker * speakers.length)] : null;
  const bubble = b.visible && speaker ? { ...speaker, text: pick(speaker.lines, b.seed) } : null;

  // Where the last purchase is, for the cat.
  const bought = purchaseRect(props.lastBought, state);
  const target = bought
    ? { x: Math.round(bought.x + bought.w / 2 - CAT.w / 2), y: bought.y - CAT.h + 2 }
    : null;
  const box = contentBox(state.stage);
  const cat = useRoamingCat(
    { x: desk.x + CAT.x, y: desk.y + CAT.y },
    desk.y + FOUNDER_DESK.h - CAT.h,
    target,
    props.lastBought?.n ?? 0,
    [box.x0 + 8, box.x1 - 32],
  );

  const petCat = () => {
    if (cat.pet()) audio.play("meow");
  };
  const catSpot = cat.away ? { x: cat.x, y: cat.y } : { x: desk.x + CAT.x, y: desk.y + CAT.y };

  const tierInfo = (id: string) => catalog.tiers.find((x) => x.id === id);
  const upgradeInfo = (id: string) => catalog.upgrades.find((x) => x.id === id);
  const propTip = (id: string) => {
    if (id === "tv")
      return tip(
        "Video call",
        "Staff without a desk yet work from home and dial in here.",
        remote.length
          ? `${remote.reduce((n, s) => n + s.quantity, 0)} on the call, at ${Math.round(state.remote_efficiency * 100)}% effort. Build the next stage to give them desks.`
          : "Nobody's on. The screensaver is.",
      );
    const u = upgradeInfo(id);
    return u ? tip(u.name, u.description) : {};
  };

  const canvasCls = [
    "scene__canvas",
    quiet ? "scene__canvas--quiet" : recovered ? "scene__canvas--recover" : "",
    props.cheer ? `scene__canvas--cheer-${props.cheer % 2}` : "",
    props.pan && (props.pan.x || props.pan.y) ? "scene__canvas--pan" : "",
  ].join(" ");

  return (
    <div
      className={canvasCls}
      style={
        {
          width: SCENE_W,
          height: SCENE_H,
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          "--pan-x": `${props.pan?.x ?? 0}px`,
          "--pan-y": `${props.pan?.y ?? 0}px`,
        } as CSSProperties
      }
    >
      <Sprite
        className="scene__bg"
        src={art.stageBackground(state.stage)}
        w={SCENE_W}
        h={SCENE_H}
        label={`${stageName} background`}
      />
      <Ambient stage={state.stage} layer="back" />

      {rainSpot && (
        <Strip
          className="scene__rain"
          src={art.asset(`stages/${state.stage}-window-rain.png`)}
          x={rainSpot.x}
          y={rainSpot.y}
          w={rainSpot.w}
          h={rainSpot.h}
        />
      )}
      {light && <img className="sprite scene__light" src={light} alt="" draggable={false} />}

      <div className={`scene__actors scene__actors--${state.stage}`}>
        {rooms.map((r) =>
          r.id === "tv" ? null : (
            <Item key={r.id} fresh={isNew(`room:${r.id}`)} x={r.x} y={r.y} w={r.art.w} h={r.art.h}>
              <Prop art={r.art} id={r.id} x={r.x} y={r.y} hover={propTip(r.id)} />
            </Item>
          ),
        )}

        {tvSpot && (
          <Item
            fresh={isNew("room:tv")}
            x={tvSpot.x}
            y={tvSpot.y}
            w={tvSpot.art.w}
            h={tvSpot.art.h}
          >
            <Tv
              art={tvSpot.art}
              x={tvSpot.x}
              y={tvSpot.y}
              state={state}
              isNew={isNew}
              speaking={huddle ? t : null}
              crisp={owned.has("zoom-license")}
              orangeTab={owned.has("stack-overflow")}
              hover={propTip("tv")}
            />
            {tvProps(state).map((p) => (
              <Item
                key={p.id}
                fresh={isNew(`up:${p.id}`)}
                x={tvSpot.x + (p.art.x ?? 0)}
                y={tvSpot.y + (p.art.y ?? 0)}
                w={p.art.w}
                h={p.art.h}
              >
                <Prop
                  art={p.art}
                  id={p.id}
                  x={tvSpot.x + (p.art.x ?? 0)}
                  y={tvSpot.y + (p.art.y ?? 0)}
                  hover={propTip(p.id)}
                />
              </Item>
            ))}
          </Item>
        )}

        {/* Back rows first, so people nearer the front are drawn over them. */}
        {[...seats]
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((m) => {
            const info = tierInfo(m.tier);
            const count = state.staff.find((s) => s.tier_id === m.tier)?.quantity ?? 0;
            const slacking = quiet && m.paid;
            const mood: Mood = slacking ? "slack" : isIdle(m.n, t) ? "idle" : "work";
            return (
              <Item
                // Keyed without the stage, so a move doesn't remount (and re-sparkle) everyone.
                key={`${m.tier}-${m.i}`}
                fresh={isNew(`st:${m.tier}:${m.i}`)}
                x={m.x}
                y={m.cy}
                w={STATION.w}
                h={CHARACTER.h}
                className="scene__staff"
                style={{ "--i": m.n } as CSSProperties}
              >
                <Shadow x={m.x - 4} y={m.y + STATION.h - 4} />
                <Sprite
                  src={art.station(m.tier)}
                  x={m.x}
                  y={m.y}
                  w={STATION.w}
                  h={STATION.h}
                  label={m.name}
                />
                {stationProps(state, m.tier).map((o) => (
                  <Prop
                    key={o.id}
                    art={o.art}
                    id={o.id}
                    x={m.x + (o.art.x ?? 0)}
                    y={m.y + (o.art.y ?? 0)}
                  />
                ))}
                <span
                  className="scene__hit"
                  style={{ left: m.x, top: m.cy, width: STATION.w, height: CHARACTER.h }}
                  {...tipCard(
                    art.portrait(m.tier),
                    info?.name ?? m.name,
                    info?.description,
                    `${count} hired · ${slacking ? "quietly quitting" : "at a desk"}`,
                  )}
                />
                <span className="scene__body">
                  <Character
                    src={art.sheet(m.tier)}
                    x={m.cx}
                    y={m.cy}
                    mood={mood}
                    delay={m.i * 0.23 + m.tier.length * 0.07}
                  />
                </span>
              </Item>
            );
          })}
        {overflow.map((o) => (
          <span key={`${o.tier}-more`} className="scene__more" style={{ left: o.x, top: o.y }}>
            +{o.extra}
          </span>
        ))}

        <Shadow x={desk.x + 14} y={desk.y + FOUNDER_DESK.h - 4} />
        <button
          type="button"
          className="scene__founder"
          style={{ left: desk.x, top: desk.y, width: FOUNDER_DESK.w, height: FOUNDER_DESK.h }}
          onClick={onWriteCode}
          aria-label="Write code at the founder's desk"
          title="Write code"
        >
          <Sprite
            src={art.founderDesk()}
            w={FOUNDER_DESK.w}
            h={FOUNDER_DESK.h}
            label="Founder's desk"
          />
          {deskProps(state, "under").map((p) => (
            <Item key={p.id} fresh={isNew(`up:${p.id}`)} {...rect(p.art)}>
              <Prop art={p.art} id={p.id} x={p.art.x ?? 0} y={p.art.y ?? 0} />
            </Item>
          ))}
          <Character
            src={art.founderSheet()}
            x={FOUNDER_OFFSET.x}
            y={FOUNDER_OFFSET.y}
            mood={quiet ? "slack" : typing ? "work" : "idle"}
            delay={0}
          />
          {deskProps(state, "over").map((p) => (
            <Item key={p.id} fresh={isNew(`up:${p.id}`)} {...rect(p.art)}>
              <Prop art={p.art} id={p.id} x={p.art.x ?? 0} y={p.art.y ?? 0} />
            </Item>
          ))}
          {!cat.away && (
            <>
              <Strip
                className="scene__cat"
                src={art.asset("founder/cat.png")}
                x={CAT.x}
                y={CAT.y}
                w={CAT.w}
                h={CAT.h}
              />
              <Strip
                className="scene__zzz"
                src={art.asset("fx/zzz.png")}
                x={ZZZ.x}
                y={ZZZ.y}
                w={ZZZ.w}
                h={ZZZ.h}
              />
            </>
          )}
          <Strip
            className="scene__steam"
            src={art.asset("fx/steam.png")}
            x={MUG_STEAM.x}
            y={MUG_STEAM.y}
            w={MUG_STEAM.w}
            h={MUG_STEAM.h}
          />
        </button>

        {!cat.away && cat.pettable && (
          <button
            type="button"
            className="scene__pet"
            style={{ left: desk.x + CAT.x, top: desk.y + CAT.y, width: CAT.w, height: CAT.h }}
            onClick={petCat}
            aria-label="Pet the cat"
          />
        )}
        {cat.away && <RoamingCat pose={cat} onPet={cat.pettable ? petCat : undefined} />}
      </div>

      {light && (
        <img
          className="sprite scene__light scene__light--over"
          src={light}
          alt=""
          draggable={false}
        />
      )}
      <Dust />
      {fg && <img className="sprite scene__fg" src={fg} alt="" draggable={false} />}
      <Ambient stage={state.stage} layer="front" />

      {props.professor && (
        <WalkingProfessor
          talk={props.professor}
          // Left of the founder's desk, feet level with its bottom edge.
          x={desk.x - 36}
          y={desk.y + FOUNDER_DESK.h - 48}
          bounds={[box.x0 - 40, box.x1 - 4]}
        />
      )}

      {bursts.map((b) => (
        <div key={b.id} className="burst" style={{ left: b.x, top: b.y }}>
          <span className="burst__text">{b.text}</span>
          {b.particles.map((p, i) => (
            <span
              key={i}
              className="burst__p"
              style={
                {
                  "--dx": `${p.dx}px`,
                  "--dy": `${p.dy}px`,
                  backgroundImage: particleUrl ? `url(${particleUrl})` : undefined,
                  backgroundPositionX: `${-p.frame * 8}px`,
                  animationDelay: `${p.delay}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ))}

      {props.commit && (
        <Bubble
          key={props.commit.id}
          className="scene__commit"
          x={desk.x + 46}
          y={desk.y + 6}
          text={props.commit.text}
        />
      )}
      {cat.meowing && (
        <Bubble
          className="scene__meow"
          x={catSpot.x + CAT.w / 2}
          y={catSpot.y - 2}
          text="Meow!"
          bounds={[box.x0 + 4, box.x1 - 4]}
        />
      )}
      {bubble && !cat.meowing && (
        <Bubble
          key={`b-${b.seed}`}
          x={bubble.x}
          y={bubble.y}
          text={bubble.text}
          bounds={[box.x0 + 4, box.x1 - 4]}
        />
      )}

      {state.studio?.event &&
        props.onClaimEvent &&
        (() => {
          const ev = state.studio.event;
          const size = EVENT_SIZE[ev.kind];
          const claim = props.onClaimEvent;
          const span = Math.max(0, box.x1 - box.x0 - 16 - size.w);
          // On the floor in front of the desks, but inside what the camera keeps in view.
          const floor = Math.min(desk.y + FOUNDER_DESK.h + 2, box.y1 - size.h);
          if (ev.kind === "outage")
            return (ev.crawling ?? []).map((i) => (
              <EventSprite
                key={`${ev.id}-${i}`}
                kind="outage"
                x={Math.round(box.x0 + 8 + hash(ev.spot * 977 + i * 31.7) * span)}
                y={Math.round(floor - 6 - hash(i * 7.3 + ev.spot) * 40)}
                crawl={Math.round((hash(i * 3.1 + ev.spot) - 0.5) * 48)}
                expiresIn={ev.expires_in}
                onClaim={() => claim(ev.id, i)}
              />
            ));
          const coffee = ev.kind === "coffee";
          return (
            <EventSprite
              key={ev.id}
              kind={ev.kind}
              x={
                coffee
                  ? Math.max(box.x0 + 4, desk.x - size.w - 4)
                  : Math.round(box.x0 + 8 + ev.spot * span)
              }
              y={coffee ? desk.y + FOUNDER_DESK.h - size.h : floor}
              count={coffee ? ev.taps : undefined}
              expiresIn={ev.expires_in}
              onClaim={() => claim(ev.id)}
            />
          );
        })()}
      {state.studio?.pizza_in != null && (
        <span
          className="scene__pizza-glow"
          style={{
            left: desk.x - 8,
            top: desk.y - 8,
            width: FOUNDER_DESK.w + 16,
            height: FOUNDER_DESK.h + 12,
          }}
          aria-hidden="true"
        />
      )}

      {quiet && <div className="scene__dim" aria-hidden="true" />}
    </div>
  );
});
