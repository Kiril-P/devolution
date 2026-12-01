import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TycoonApi } from "./api";
import { HttpTycoonApi } from "./http";
import type { Content, Save } from "./model";
import { RuleError, type Derived } from "./rules";
import { advance, derive } from "./tycoon";
import { track } from "../telemetry/client";

const TICK_MS = 100;
/** Longest real gap one tick may simulate: a backgrounded tab doesn't fast-forward. */
const MAX_TICK_S = 1;
const NOTICE_MS = 3500;
/**
 * Waits between tries to reach catalog after it didn't answer at start-up. Its container
 * scales to zero and a cold start can outlast a request's timeout, so keep trying (the
 * last wait repeats) instead of playing the whole session on cached definitions.
 */
export const CONTENT_RETRY_MS = [15_000, 30_000, 60_000];
/**
 * While catalog answers, how often to check it is still there (only while the tab is
 * visible), so an outage mid-session shows the offline note too, not only one at start-up.
 */
export const CONTENT_CHECK_MS = 60_000;

export type Status = "loading" | "ready" | "error";

export interface Tycoon {
  status: Status;
  content: Content | null;
  save: Save | null;
  derived: Derived | null;
  /** Definitions came from a cache because catalog was unreachable. */
  contentOffline: boolean;
  /** The initial catalog request missed while the service was waking from zero replicas. */
  contentWaking: boolean;
  /** The last save couldn't reach the server. */
  saveOffline: boolean;
  notice: string | null;
  /** Run an action from tycoon.ts. False (and a notice) when the rules refused it. */
  act(fn: (c: Content, s: Save) => Save): boolean;
  say(text: string): void;
  retry(): void;
  reset(): void;
}

export function useTycoon(api: TycoonApi): Tycoon {
  const [status, setStatus] = useState<Status>("loading");
  const [content, setContent] = useState<Content | null>(null);
  const [save, setSave] = useState<Save | null>(null);
  const [contentOffline, setContentOffline] = useState(false);
  const [contentWaking, setContentWaking] = useState(false);
  const [saveOffline, setSaveOffline] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const ref = useRef<Save | null>(null);
  const contentRef = useRef<Content | null>(null);
  const dirty = useRef(false);
  const noticeTimer = useRef<number | undefined>(undefined);

  const say = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  const commit = useCallback((s: Save) => {
    ref.current = s;
    dirty.current = true;
    setSave(s);
  }, []);

  // Load the definitions, then the save.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { content: c, offline } = await api.loadContent();
        let s: Save;
        try {
          s = await api.load(c);
        } catch (e) {
          const backup = api instanceof HttpTycoonApi ? api.backup(c) : null;
          if (!backup) throw e;
          s = backup;
          setSaveOffline(true);
        }
        if (cancelled) return;
        contentRef.current = c;
        ref.current = s;
        setContent(c);
        setContentOffline(offline);
        setContentWaking(offline);
        setSave(s);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, attempt]);

  // Catalog was asleep at start-up: try again in the background and swap the fresh
  // definitions in once it answers (the same swap as after a rejected save, below).
  useEffect(() => {
    if (status !== "ready" || !contentOffline) return;
    let stopped = false;
    let timer: number | undefined;
    const wait = (n: number) => {
      const ms = CONTENT_RETRY_MS[Math.min(n, CONTENT_RETRY_MS.length - 1)];
      timer = window.setTimeout(async () => {
        const { content: c, offline } = await api.loadContent().catch(() => ({
          content: null,
          offline: true,
        }));
        if (stopped) return;
        if (offline || !c) return wait(n + 1);
        contentRef.current = c;
        setContent(c);
        setContentOffline(false);
        setContentWaking(false);
      }, ms);
    };
    wait(0);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [status, contentOffline, api]);

  // Catalog answered: keep checking it, and hand over to the retry loop above when it
  // stops answering. The definitions in play stay the same either way.
  useEffect(() => {
    if (status !== "ready" || contentOffline) return;
    let stopped = false;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const { offline } = await api.loadContent().catch(() => ({ offline: true }));
      if (!stopped && offline) setContentOffline(true);
    }, CONTENT_CHECK_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [status, contentOffline, api]);

  // The clock: the calendar only moves while this tab is open and visible.
  useEffect(() => {
    if (status !== "ready") return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(MAX_TICK_S, (now - last) / 1000);
      last = now;
      const c = contentRef.current;
      const s = ref.current;
      if (!c || !s || document.hidden || s.paused) return;
      commit(advance(c, s, dt));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [status, commit]);

  // Persistence.
  useEffect(() => {
    if (status !== "ready") return;
    let busy = false;
    const flush = async () => {
      const s = ref.current;
      if (!s || !dirty.current || busy) return;
      busy = true;
      dirty.current = false;
      const result = await api.persist(s);
      busy = false;
      if (result.ok) setSaveOffline(false);
      else if (result.reason === "offline") {
        setSaveOffline(true);
        dirty.current = true;
      } else {
        ref.current = result.save;
        setSave(result.save);
        say(result.message);
        track("save_problem", { reason: result.reason });
        // A rejection can mean the definitions changed in catalog: pick up the new ones.
        if (result.reason === "rejected")
          void api.loadContent().then(({ content: c, offline }) => {
            if (offline) return setContentOffline(true);
            contentRef.current = c;
            setContent(c);
          });
      }
    };
    const id = window.setInterval(() => void flush(), api.persistEvery);
    const onHide = (e: Event) => {
      if (e.type === "visibilitychange" && document.visibilityState !== "hidden") return;
      if (ref.current && dirty.current) api.persistNow(ref.current);
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [status, api, say]);

  const act = useCallback(
    (fn: (c: Content, s: Save) => Save) => {
      const c = contentRef.current;
      const s = ref.current;
      if (!c || !s) return false;
      try {
        commit(fn(c, s));
        return true;
      } catch (e) {
        if (e instanceof RuleError) {
          say(e.message);
          return false;
        }
        throw e;
      }
    },
    [commit, say],
  );

  const derived = useMemo(() => (content && save ? derive(content, save) : null), [content, save]);

  return {
    status,
    content,
    save,
    derived,
    contentOffline,
    contentWaking,
    saveOffline,
    notice,
    act,
    say,
    retry: () => {
      setStatus("loading");
      setAttempt((n) => n + 1);
    },
    reset: () => {
      // Stop saving first, so the reload's pagehide can't write the old game back.
      api.reset();
      ref.current = null;
      dirty.current = false;
      window.location.reload();
    },
  };
}
