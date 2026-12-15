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
};

export type AiScreen = {
  /** OpenUI Lang received so far (personal data still as tokens). */
  program: string;
  streaming: boolean;
  error: string | null;
  meta: ScreenMeta | null;
  run: (body: Record<string, unknown>, question?: string) => Promise<{ program: string; meta: ScreenMeta } | null>;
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
  const jobsRef = useRef(onJobs);
  useEffect(() => {
    jobsRef.current = onJobs;
  });

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(async (body: Record<string, unknown>, question?: string) => {
    abortRef.current?.abort();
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
          if (e.kind === "JOBS" && Array.isArray(e.data)) jobsRef.current?.(e.data as Job[]);
        }
        seenEvents = events.length;
        setProgram(p);
        setMeta({ ...m });
        if (at >= 0) setError(text.slice(at + ERROR_MARKER.length).trim());
      }
      m.ms = Date.now() - started;
      setMeta({ ...m });
      setStreaming(false);
      if (text.includes(ERROR_MARKER)) return null;
      return { program: splitStream(text).program, meta: { ...m } };
    } catch (e) {
      if (abort.signal.aborted) return null;
      setError((e as Error).message);
      setStreaming(false);
      return null;
    }
  }, []);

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
