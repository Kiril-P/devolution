// Which headlines pop up above the taskbar, and how they read there. Every headline still
// goes to the News log (tray) with its date; only the ones about the player's own work pop
// up, briefly, at most one every POPUP_GAP_MS, in a short plain line.

import { useEffect, useRef, useState } from "react";
import { audio } from "../audio";
import type { News } from "../game/model";

/** How long a popup stays on screen (it fades out at the end, styles/tycoon.css). */
export const POPUP_MS = 5000;
/** At most one popup this often (real time); less urgent ones in between are skipped. */
export const POPUP_GAP_MS = 20_000;

export type HeadlineKind = "pay" | "launch" | "strike" | "recovered" | "other";

const PAY = /^(.+) paid (\S+) for "(.+)"\.$/;
const LAUNCH = /^(.+) launched\. Reviews: ([\d.]+)\/10\.(?: Launch week: (\S+)\.)?$/;

/** What a headline is about, from its text (news has no kind field; see game/tycoon.ts). */
export function headlineKind(n: News): HeadlineKind {
  if (PAY.test(n.text)) return "pay";
  if (LAUNCH.test(n.text)) return "launch";
  if (n.tone === "bad" && n.text.startsWith("Payroll bounced")) return "strike";
  if (n.text.startsWith("Payroll cleared")) return "recovered";
  return "other";
}

/** 0: News log only. Higher wins when several arrive at once; URGENT skips the gap. */
const RANK: Record<HeadlineKind, number> = {
  strike: 3,
  pay: 2,
  launch: 2,
  recovered: 1,
  other: 0,
};
const URGENT = 3;

export const popupRank = (n: News) => RANK[headlineKind(n)];

/** The popup's line, without the date: "+$780 · Midtown Insurance paid for \"Fix the payroll\"". */
export function shortHeadline(n: News): string {
  const pay = PAY.exec(n.text);
  if (pay) return `+${pay[2]} · ${pay[1]} paid for "${pay[3]}"`;
  const launch = LAUNCH.exec(n.text);
  if (launch) {
    const [, name, review, lump] = launch;
    return `${lump ? `+${lump} · ` : ""}${name} is out · reviews ${review}/10`;
  }
  switch (headlineKind(n)) {
    case "strike":
      return "Payroll bounced · the team works at 25% until you're above $0";
    case "recovered":
      return "Payroll cleared · the strike is over";
    default:
      return n.text;
  }
}

/** The headline to pop up out of the ones that just arrived (newest first), or null. */
export function pickPopup(fresh: News[], now: number, lastShownAt: number): News | null {
  let best: News | null = null;
  for (const n of fresh) if (popupRank(n) > (best ? popupRank(best) : 0)) best = n;
  if (!best) return null;
  if (now - lastShownAt < POPUP_GAP_MS && popupRank(best) < URGENT) return null;
  return best;
}

const newsKey = (n: News) => `${n.day}:${n.text}`;

/** The headline popup to show now, if any, with a sound when one appears. */
export function useHeadlinePopup(news: News[] | undefined): { item: News; id: number } | null {
  const seen = useRef<string | null>(null);
  const lastAt = useRef(-Infinity);
  const [popup, setPopup] = useState<{ item: News; id: number } | null>(null);
  const top = news?.[0] ? newsKey(news[0]) : "";

  useEffect(() => {
    if (!news || !top) return;
    const before = seen.current;
    seen.current = top;
    // The first save we see is old news; a new game (nothing in common) is too.
    if (before === null) return;
    const idx = news.findIndex((n) => newsKey(n) === before);
    if (idx <= 0) return;
    const now = Date.now();
    const item = pickPopup(news.slice(0, idx), now, lastAt.current);
    if (!item) return;
    lastAt.current = now;
    setPopup({ item, id: now });
    audio.play(item.tone === "bad" ? "bounce" : item.tone === "great" ? "milestone" : "tick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);

  useEffect(() => {
    if (!popup) return;
    const id = window.setTimeout(() => setPopup(null), POPUP_MS);
    return () => window.clearTimeout(id);
  }, [popup]);

  return popup;
}
