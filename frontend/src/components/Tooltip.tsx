import { useSyncExternalStore, type ReactNode } from "react";

// One tooltip for the whole screen, drawn at a fixed position so scrolling card rows
// (which clip their overflow) can still show it above themselves.

interface Tip {
  title?: string;
  /** A portrait shown beside the text (hovering someone in the room). */
  img?: string;
  lines: string[];
  /** Why the action is blocked, shown first in the warning colour (see blockable). */
  why?: string;
  x: number; // centre, screen px
  y: number; // top of the anchor, screen px
  bottom: number; // bottom of the anchor, screen px
}

type Line = string | false | null | undefined;

let current: Tip | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(
  el: HTMLElement,
  title: string | undefined,
  lines: string[],
  img?: string,
  why?: string,
) {
  const r = el.getBoundingClientRect();
  current = { title, lines, img, why, x: r.left + r.width / 2, y: r.top, bottom: r.bottom };
  emit();
}

function hide() {
  if (!current) return;
  current = null;
  emit();
}

/** Hides the tooltip, e.g. before the element it points at is removed. */
export const hideTip = hide;

function hoverAndFocus(title: string | undefined, lines: Line[], why?: string) {
  const clean = lines.filter((l): l is string => Boolean(l));
  return {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) =>
      show(e.currentTarget, title, clean, undefined, why),
    onMouseLeave: hide,
    onFocus: (e: React.FocusEvent<HTMLElement>) =>
      show(e.currentTarget, title, clean, undefined, why),
    onBlur: hide,
  };
}

/** Props to spread on any element that should show a tooltip on hover and focus. */
export function tip(title: string | undefined, ...lines: Line[]) {
  return hoverAndFocus(title, lines);
}

/**
 * Props for an action button that may be blocked (office full, level too low, too
 * expensive). A blocked button is not `disabled`: disabled buttons fire no mouse events
 * in some browsers and can't take focus, so their tooltip would never show. Instead it is
 * aria-disabled (greyed by styles/controls.css), ignores clicks and leads its tooltip
 * with the reason, so the panel doesn't have to print it.
 */
export function blockable(block: Line, onClick: () => void, title?: string, ...lines: Line[]) {
  const why = block || undefined;
  const hasTip = Boolean(why || title || lines.some(Boolean));
  return {
    "aria-disabled": why ? true : undefined,
    onClick: why ? undefined : onClick,
    ...(hasTip ? hoverAndFocus(title, lines, why) : {}),
  };
}

/** Like tip(), with a portrait on the left. */
export function tipCard(
  img: string | undefined,
  title: string | undefined,
  ...lines: (string | false | null | undefined)[]
) {
  const clean = lines.filter((l): l is string => Boolean(l));
  return {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget, title, clean, img),
    onMouseLeave: hide,
  };
}

export function TooltipLayer(): ReactNode {
  const t = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  if (!t) return null;
  return (
    <div
      className="tooltip"
      role="tooltip"
      ref={(el) => {
        if (el) place(el, t);
      }}
    >
      {t.img && <img className="tooltip__img" src={t.img} alt="" />}
      <div className="tooltip__text">
        {t.title && <p className="tooltip__title">{t.title}</p>}
        {t.why && <p className="tooltip__line tooltip__why">{t.why}</p>}
        {t.lines.map((l) => (
          <p key={l} className="tooltip__line">
            {l}
          </p>
        ))}
      </div>
    </div>
  );
}

const EDGE = 4;

/** Centre the bubble over the anchor, but keep it inside the window on whole pixels; the
    tail keeps pointing at the anchor. It opens above, or below when there's no room
    above (the top bar, the top of the room). */
function place(el: HTMLElement, t: Tip) {
  const { x } = t;
  const w = el.offsetWidth;
  const gap = 5 * (parseFloat(getComputedStyle(el).getPropertyValue("--px")) || 2);
  const below = t.y - el.offsetHeight - gap < EDGE;
  el.classList.toggle("tooltip--below", below);
  el.style.top = `${Math.round(below ? t.bottom + gap : t.y - el.offsetHeight - gap)}px`;
  const left = Math.round(Math.min(Math.max(x - w / 2, EDGE), window.innerWidth - w - EDGE));
  el.style.left = `${left}px`;
  el.style.setProperty("--tail", `${Math.round(x - left)}px`);
}
