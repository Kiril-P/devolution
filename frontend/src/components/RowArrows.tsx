import { useEffect, useRef, useState } from "react";
import { audio } from "../audio";

/**
 * Left/right arrows for the dock's card row, in place of a scrollbar. They show only when
 * there are more cards that way. `watch` changes whenever the cards might have changed.
 */
export function RowArrows({ watch }: { watch: unknown }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [can, setCan] = useState({ left: false, right: false });

  useEffect(() => {
    const row = ref.current?.parentElement?.querySelector<HTMLElement>(".cards");
    if (!row) return;
    const check = () =>
      setCan({
        left: row.scrollLeft > 1,
        right: row.scrollLeft + row.clientWidth < row.scrollWidth - 1,
      });
    check();
    row.addEventListener("scroll", check, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    ro?.observe(row);
    return () => {
      row.removeEventListener("scroll", check);
      ro?.disconnect();
    };
  }, [watch]);

  const go = (dir: 1 | -1) => {
    const row = ref.current?.parentElement?.querySelector<HTMLElement>(".cards");
    if (!row) return;
    audio.play("tick");
    row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <span ref={ref} className="row-arrows">
      {can.left && (
        <button
          type="button"
          className="row-arrow row-arrow--left"
          onClick={() => go(-1)}
          aria-label="Earlier cards"
        >
          ‹
        </button>
      )}
      {can.right && (
        <button
          type="button"
          className="row-arrow row-arrow--right"
          onClick={() => go(1)}
          aria-label="More cards"
        >
          ›
        </button>
      )}
    </span>
  );
}
