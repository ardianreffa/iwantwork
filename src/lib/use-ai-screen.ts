"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Job } from "./jobs";

const ERROR_MARKER = "[[UJI_ERROR]]";

export type ToolEvent = { name: string; input: unknown; results?: number | null; error?: string };

/** How a screen was made: shown in "How this screen was built". */
export type ScreenMeta = {
  /** What was asked (a question, or the name of a fixed task). Personal data as tokens. */
  question: string;
  model: string;
  startedAt: string;
  /** Milliseconds from request to last character; 0 while streaming. */
  ms: number;
  tools: ToolEvent[];
  /** Models that were refused before this one answered (limits), with their own messages. */
  tried?: { model: string; error: string }[];
  /** openui (Gateway) or nebius. */
  provider?: string;
  /** Shown again from this browser's cache: no AI call. */
  fromCache?: boolean;
  cachedAt?: string;
  /** The technical error, shown only inside "How this screen was built". */
  technical?: string;
};

/** error value when every AI model has reached its free limit (shown as a friendly card). */
export const QUOTA_ERROR = "AI_QUOTA";
/** The app's own request limit (src/lib/guard.ts) was reached: "AI_LIMIT:minute" or "AI_LIMIT:day". */
export const LIMIT_ERROR = "AI_LIMIT";

/* ------------------------------- cache in this browser ------------------------------- */

const CACHE_KEY = "iwantwork-ai-cache";
const CACHE_MAX = 80;
/** Tasks whose answer must be new each time (a new interview question). */
const NO_CACHE = new Set(["interview-turn"]);
/** The library version the saved screens were made for (see next.config.ts); older copies are dropped. */
export const CACHE_VERSION = process.env.NEXT_PUBLIC_AI_CACHE_VERSION ?? "dev";
type CacheEntry = { program: string; meta: ScreenMeta; at: string; v?: string };

function hash(text: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Same task + same data → same key. */
export const cacheKeyOf = (body: Record<string, unknown>) => {
  // Ask: the same question about the same data is the same request, whatever was shown before it.
  // (and not the date inside the data: a new day alone does not change the answer)
  const data = body.data && typeof body.data === "object" ? { ...(body.data as Record<string, unknown>), today: undefined } : body.data;
  const keyed = body.task === "ask" ? { ...body, history: undefined, data } : body;
  return `${String(body.task)}:${hash(JSON.stringify(keyed))}`;
};

function readCache(): Record<string, CacheEntry> {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") as Record<string, CacheEntry>;
    // copies from another library version (or from before versions existed) are thrown away
    const keep = Object.fromEntries(Object.entries(all).filter(([, e]) => e && e.v === CACHE_VERSION && typeof e.program === "string"));
    if (Object.keys(keep).length !== Object.keys(all).length) localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
    return keep;
  } catch {
    try {
      localStorage.removeItem(CACHE_KEY); // unreadable: start again
    } catch {
      /* nothing to do */
    }
    return {};
  }
}

/** Forgets every saved copy of this exact program (it could not be shown). */
export function purgeCachedProgram(program: string) {
  try {
    const all = readCache();
    const keep = Object.fromEntries(Object.entries(all).filter(([, e]) => e.program !== program));
    localStorage.setItem(CACHE_KEY, JSON.stringify(keep));
  } catch {
    /* nothing to do */
  }
}

/** Window event: a screen showed nothing. detail = its program; force = the user asked to build it again. */
export const BROKEN_EVENT = "iww-ai-broken";

export function cachedScreen(body: Record<string, unknown>): CacheEntry | null {
  if (typeof localStorage === "undefined") return null;
  return readCache()[cacheKeyOf(body)] ?? null;
}

function writeCache(key: string, entry: CacheEntry) {
  const all = readCache();
  all[key] = { ...entry, v: CACHE_VERSION };
  const keys = Object.keys(all).sort((x, y) => all[y].at.localeCompare(all[x].at));
  for (const k of keys.slice(CACHE_MAX)) delete all[k];
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    // storage full: keep the newest half
    for (const k of keys.slice(CACHE_MAX / 2)) delete all[k];
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    } catch {
      /* give up on caching */
    }
  }
}

export type AiScreen = {
  /** OpenUI Lang received so far (personal data still as tokens). */
  program: string;
  streaming: boolean;
  error: string | null;
  meta: ScreenMeta | null;
  /** fresh: skip the cache (e.g. "Analyse again"). */
  run: (body: Record<string, unknown>, question?: string, opts?: { fresh?: boolean }) => Promise<{ program: string; meta: ScreenMeta } | null>;
  reset: () => void;
};

const EVENT_RE = /\[\[IWW:([A-Z]+)\]\]([\s\S]*?)\[\[\/IWW\]\]/g;

/**
 * Splits the raw stream into the program and the events (see stream-openui.ts). Text written
 * before the last STEP event belongs to an earlier model step and is dropped. An event that has
 * not fully arrived yet is cut off.
 */
export function splitStream(raw: string) {
  const events: { kind: string; data: unknown }[] = [];
  let program = "";
  let last = 0;
  for (const m of raw.matchAll(EVENT_RE)) {
    program += raw.slice(last, m.index);
    last = m.index + m[0].length;
    let data: unknown = null;
    try {
      data = JSON.parse(m[2]);
    } catch {
      /* ignore */
    }
    events.push({ kind: m[1], data });
    if (m[1] === "STEP") program = "";
  }
  let rest = raw.slice(last);
  const open = rest.indexOf("[[IWW:");
  if (open >= 0) rest = rest.slice(0, open);
  return { program: program + rest, events };
}

/**
 * Calls /api/ai and streams the AI's screen. Resolves with the full program and its meta, or
 * null on error. `onJobs` receives real jobs found by the AI's search tool.
 */
export function useAiScreen(initialProgram = "", initialMeta: ScreenMeta | null = null, onJobs?: (jobs: Job[]) => void): AiScreen {
  const [program, setProgram] = useState(initialProgram);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<ScreenMeta | null>(initialMeta);
  const abortRef = useRef<AbortController | null>(null);
  const lastRun = useRef<{ body: Record<string, unknown>; question?: string } | null>(null);
  const programRef = useRef(initialProgram);
  const rebuilt = useRef(new Set<string>());
  const jobsRef = useRef(onJobs);
  useEffect(() => {
    jobsRef.current = onJobs;
  });

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    programRef.current = program;
  }, [program]);

  // A screen showed nothing (an old copy no longer fits the component library): the copy is already
  // forgotten, so build this screen again, once. A person pressing "build again" is always obeyed.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ program: string; force?: boolean }>).detail;
      if (!d || d.program !== programRef.current || !lastRun.current) return;
      // once per request, so a screen that stays unreadable can never loop into AI calls
      const k = cacheKeyOf(lastRun.current.body);
      if (!d.force && rebuilt.current.has(k)) return;
      rebuilt.current.add(k);
      void runRef.current?.(lastRun.current.body, lastRun.current.question, { fresh: true });
    };
    window.addEventListener(BROKEN_EVENT, on);
    return () => window.removeEventListener(BROKEN_EVENT, on);
  }, []);

  const run = useCallback(async (body: Record<string, unknown>, question?: string, opts?: { fresh?: boolean }) => {
    abortRef.current?.abort();
    lastRun.current = { body, question };
    const key = cacheKeyOf(body);
    const useCache = !NO_CACHE.has(String(body.task));
    const hit = useCache && !opts?.fresh ? readCache()[key] : undefined;
    if (hit) {
      const cm: ScreenMeta = { ...hit.meta, fromCache: true, cachedAt: hit.at };
      setProgram(hit.program);
      setError(null);
      setMeta(cm);
      setStreaming(false);
      return { program: hit.program, meta: cm };
    }
    const abort = new AbortController();
    abortRef.current = abort;
    const started = Date.now();
    const m: ScreenMeta = { question: question ?? String(body.task ?? ""), model: "", startedAt: new Date(started).toISOString(), ms: 0, tools: [] };
    setProgram("");
    setError(null);
    setMeta(m);
    setStreaming(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        if (data?.error?.type === "rate_limited") {
          m.technical = data.error.message;
          setMeta({ ...m });
          setError(`${LIMIT_ERROR}:${data.error.scope === "minute" ? "minute" : "day"}`);
          setStreaming(false);
          return null;
        }
        throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
      }
      m.model = res.headers.get("X-AI-Model") ?? "";
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      let seenEvents = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        const at = text.indexOf(ERROR_MARKER);
        const { program: p, events } = splitStream(at >= 0 ? text.slice(0, at) : text);
        for (const e of events.slice(seenEvents)) {
          if (e.kind === "TOOL") m.tools = [...m.tools, e.data as ToolEvent];
          if (e.kind === "MODEL") {
            const d = e.data as { model?: string; provider?: string; tried?: ScreenMeta["tried"] };
            m.model = d.model ?? m.model;
            m.provider = d.provider;
            if (d.tried?.length) m.tried = d.tried;
          }
          if (e.kind === "JOBS" && Array.isArray(e.data)) jobsRef.current?.(e.data as Job[]);
        }
        seenEvents = events.length;
        setProgram(p);
        setMeta({ ...m });
        if (at >= 0) {
          const detail = text.slice(at + ERROR_MARKER.length).trim();
          m.technical = detail;
          try {
            // {"tried":[{model, error}]}: one line per refused model, in their own words
            const parsed = JSON.parse(detail.replace("[[QUOTA]]", "")) as { tried?: ScreenMeta["tried"] };
            if (parsed.tried) {
              m.tried = parsed.tried;
              m.model = "none (every model was refused)";
              m.technical = detail.startsWith("[[QUOTA]]") ? "All AI models reached their limit." : "The AI request was refused.";
            }
          } catch {
            /* a plain message */
          }
          setError(detail.startsWith("[[QUOTA]]") ? QUOTA_ERROR : detail);
        }
      }
      m.ms = Date.now() - started;
      setMeta({ ...m });
      setStreaming(false);
      if (text.includes(ERROR_MARKER)) {
        setMeta({ ...m });
        return null;
      }
      const done = { program: splitStream(text).program, meta: { ...m } };
      if (useCache && /root\s*=/.test(done.program)) writeCache(key, { program: done.program, meta: done.meta, at: new Date().toISOString() });
      return done;
    } catch (e) {
      if (abort.signal.aborted) return null;
      m.technical = (e as Error).message;
      setMeta({ ...m });
      setError((e as Error).message);
      setStreaming(false);
      return null;
    }
  }, []);

  const runRef = useRef<AiScreen["run"] | null>(null);
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setProgram("");
    setError(null);
    setMeta(null);
    setStreaming(false);
  }, []);

  return { program, streaming, error, meta, run, reset };
}

/** True once the AI has written the first line of the screen (until then show the waiting animation). */
export const hasRoot = (program: string) => /^\s*root\s*=/m.test(program);

/** Gateway errors arrive as JSON; show their message, which says what to do. */
export function readableError(error: string): string {
  try {
    const parsed = JSON.parse(error);
    return parsed?.error?.message ?? error;
  } catch {
    return error;
  }
}
