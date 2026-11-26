import { PIZZA_MS, PIZZA_MULT, type EventKind } from "../game/studio";

// Random events in the room: a pizza box (Pizza Friday) or a ringing desk phone (Rush job).
// Drawn here from character grids, one scene pixel per character, in the Night Shift palette.

const COLORS: Record<string, string> = {
  o: "#050a22", // outline (night-0)
  b: "#c77a3a", // cardboard (amber-2)
  l: "#f0a94a", // cardboard light (amber-3)
  d: "#8a4a2a", // cardboard dark (amber-1)
  r: "#e0564a", // print (red)
  w: "#f3ead8", // ivory
  p: "#202b44", // phone body (night-3)
  q: "#33426e", // phone light (night-4)
  c: "#7fe8e0", // lit button (cyan-3)
  y: "#ffd98a", // ring (amber-4)
  g: "#99928b", // smoke, legs (beige-1)
  R: "#e0564a", // bug body (red)
  D: "#8a2f3c", // bug shade (wine-2)
  k: "#5a2e1e", // coffee (amber-0)
};

// prettier-ignore
const PIZZA = [
  "..oooooooooooooo..",
  ".ollllllllllllllo.",
  "olllllrrrrlllllllo",
  "ollllrwwwwrllllllo",
  "ollllrwrrwrllllllo",
  "ollllrwwwwrllllllo",
  "olllllrrrrlllllllo",
  "obbbbbbbbbbbbbbbbo",
  "obddddddddddddddbo",
  ".oooooooooooooooo.",
];

// prettier-ignore
const PHONE = [
  "y..............y",
  ".y..oooooooo..y.",
  "...oqqqqqqqqo...",
  "y.oqoooooooqqo.y",
  "..oqo......oqo..",
  "..oooppppppooo..",
  "..oppcpcpcppppo.",
  ".oppppppppppppo.",
  ".oppcpcpcppppo..",
  ".oppppppppppppo.",
  ".oooooooooooooo.",
];

// prettier-ignore
const COFFEE = [
  "...g...g......",
  "....g...g.....",
  "...g...g......",
  "..oooooooooo..",
  "..oqqqqqqqqo..",
  "..oqpppppqqo..",
  "..oqpRRRpqqo..",
  "..oqpppppqqo..",
  "..oqqqqqqcqo..",
  "..oooqqqqooo..",
  "....oqqqqo....",
  "....o.gg.o....",
  "...owwwwwwo...",
  "...owkkkkwo...",
  ".oooooooooooo.",
  ".oqqqqqqqqqqo.",
  ".oooooooooooo.",
];

// prettier-ignore
const BUG = [
  "g..oo..g",
  ".goRRog.",
  "goRDDRog",
  ".oRRRRo.",
  "goRDDRog",
  ".goRRog.",
  "g..oo..g",
];

const SPRITES: Record<EventKind, string[]> = {
  pizza: PIZZA,
  rush: PHONE,
  coffee: COFFEE,
  outage: BUG,
};

export const EVENT_SIZE: Record<EventKind, { w: number; h: number }> = {
  pizza: { w: PIZZA[0].length, h: PIZZA.length },
  rush: { w: PHONE[0].length, h: PHONE.length },
  coffee: { w: COFFEE[0].length, h: COFFEE.length },
  outage: { w: BUG[0].length, h: BUG.length },
};

function Pixels({ rows }: { rows: string[] }) {
  return (
    <svg
      width={rows[0].length}
      height={rows.length}
      viewBox={`0 0 ${rows[0].length} ${rows.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rows.flatMap((row, y) =>
        [...row].map((ch, x) =>
          COLORS[ch] ? (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={COLORS[ch]} />
          ) : null,
        ),
      )}
    </svg>
  );
}

const LABELS: Record<EventKind, string> = {
  pizza: `Pizza Friday! Click for ${PIZZA_MULT}× code for ${PIZZA_MS / 1000} s`,
  rush: "The phone is ringing: a rush job",
  coffee: "The coffee machine broke: everyone is at half speed. Click it to fix it",
  outage: "A bug in prod! Squash it",
};

/** A clickable event in the room. It bobs (bugs crawl), and blinks in its last seconds. */
export function EventSprite(props: {
  kind: EventKind;
  x: number;
  y: number;
  /** Seconds it stays; drives the "hurry" blink. */
  expiresIn: number;
  onClaim(): void;
  /** Coffee: taps still needed. */
  count?: number;
  /** Outage bugs: which way and how far it wanders (scene px). */
  crawl?: number;
}) {
  const label = LABELS[props.kind];
  return (
    <button
      type="button"
      className={`scene__event scene__event--${props.kind}`}
      style={
        {
          left: props.x,
          top: props.y,
          "--hurry": `${Math.max(0, props.expiresIn - 4)}s`,
          "--crawl": `${props.crawl ?? 0}px`,
        } as React.CSSProperties
      }
      onClick={props.onClaim}
      aria-label={props.count ? `${label} (${props.count} more)` : label}
      title={label}
    >
      <Pixels rows={SPRITES[props.kind]} />
      {props.count !== undefined && <span className="scene__event-count">{props.count}</span>}
    </button>
  );
}
