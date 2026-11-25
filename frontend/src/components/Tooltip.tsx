import { useSyncExternalStore, type ReactNode } from "react";

// One tooltip for the whole screen, drawn at a fixed position so scrolling card rows
// (which clip their overflow) can still show it above themselves.

interface Tip {
  title?: string;
  /** A portrait shown beside the text (hovering someone in the room). */
  img?: string;
  lines: string[];
  x: number; // centre, screen px
  y: number; // top of the anchor, screen px
  bottom: number; // bottom of the anchor, screen px
}

let current: Tip | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(el: HTMLElement, title: string | undefined, lines: string[], img?: string) {
  const r = el.getBoundingClientRect();
  current = { title, lines, img, x: r.left + r.width / 2, y: r.top, bottom: r.bottom };
  emit();
}

function hide() {
  current = null;
  emit();
}

/** Props to spread on any element that should show a tooltip on hover and focus. */
export function tip(title: string | undefined, ...lines: (string | false | null | undefined)[]) {
  const clean = lines.filter((l): l is string => Boolean(l));
  return {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget, title, clean),
    onMouseLeave: hide,
    onFocus: (e: React.FocusEvent<HTMLElement>) => show(e.currentTarget, title, clean),
    onBlur: hide,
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
