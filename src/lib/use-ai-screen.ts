"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const ERROR_MARKER = "[[UJI_ERROR]]";

export type AiScreen = {
  /** OpenUI Lang received so far (personal data still as tokens). */
  program: string;
  streaming: boolean;
  error: string | null;
  run: (body: Record<string, unknown>) => Promise<string | null>;
  reset: () => void;
};

/** Calls /api/ai and streams the AI's screen. Resolves with the full program, or null on error. */
export function useAiScreen(initialProgram = ""): AiScreen {
  const [program, setProgram] = useState(initialProgram);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const run = useCallback(async (body: Record<string, unknown>) => {
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    setProgram("");
    setError(null);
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
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        const at = text.indexOf(ERROR_MARKER);
        setProgram(at >= 0 ? text.slice(0, at) : text);
        if (at >= 0) setError(text.slice(at + ERROR_MARKER.length).trim());
      }
      setStreaming(false);
      return text.includes(ERROR_MARKER) ? null : text;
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
    setStreaming(false);
  }, []);

  return { program, streaming, error, run, reset };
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
