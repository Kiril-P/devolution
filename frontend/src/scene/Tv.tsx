import type { CSSProperties } from "react";
import type { GameState } from "../game/types";
import { faceUrl, grainUrl, propUrl, type PropArt } from "./props";
import { hash } from "./life";
import { largeFace, tvLayout } from "./model";
import { Anim, Prop, type Hover } from "./parts";

/**
 * The wall TV: one video tile per remote hire, "+N" when they don't fit. With only one
 * or two people on the call the faces are big. Huddles add a speaking ring that hops
 * between tiles; without Zoom the picture is grainy. Only the TV itself has a tooltip:
 * the tiles let the pointer through to it.
 */
export function Tv(props: {
  art: PropArt;
  x: number;
  y: number;
  state: GameState;
  isNew(key: string): boolean;
  speaking: number | null;
  crisp: boolean;
  orangeTab: boolean;
  hover?: Hover;
}) {
  const { art: a } = props;
  const tv = tvLayout(a, props.x, props.y, props.state);
  const box = (x: number, y: number): CSSProperties => ({
    left: x,
    top: y,
    width: tv.tile,
    height: tv.tile,
  });
  const idle = a.idle;
  const idleSrc = propUrl(idle?.file);
  const grain = grainUrl();

  return (
    <>
      <Prop art={a} id="tv" x={props.x} y={props.y} hover={props.hover} />
      {tv.tiles.length === 0 && idle && idleSrc && (
        <Anim
          className="scene__tv-idle"
          src={idleSrc}
          x={tv.screen.x}
          y={tv.screen.y}
          w={tv.screen.w}
          h={tv.screen.h}
          frames={idle.frames ?? 1}
          ms={idle.ms ?? 400}
        />
      )}
      {tv.tiles.map((p, n) => {
        const src = tv.big ? largeFace(p.tier) : faceUrl(p.tier);
        const talking = props.speaking !== null && props.speaking % tv.tiles.length === n;
        const cls = [
          "tile",
          props.crisp ? "" : "tile--grainy",
          talking ? "tile--talking" : "",
          props.orangeTab && p.tier === "junior-dev" ? "tile--tab" : "",
          props.isNew(`tile:${p.tier}:${p.i}`) ? "tile--new" : "",
        ].join(" ");
        return (
          <span key={`${p.tier}-${p.i}`} className={cls} style={box(p.x, p.y)}>
            {src ? <img src={src} alt="" draggable={false} /> : p.tier.slice(0, 2)}
            {!props.crisp && grain && (
              <span
                className="tile__grain"
                style={{
                  backgroundImage: `url(${grain})`,
                  left: hash(props.speaking ?? 0) > 0.5 ? -1 : 0,
                }}
              />
            )}
          </span>
        );
      })}
      {tv.more && (
        <span className="tile tile--more" style={box(tv.more.x, tv.more.y)}>
          +{tv.more.extra}
        </span>
      )}
    </>
  );
}
