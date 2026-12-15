/**
 * TEST MODE ONLY. When the server is started with AI_MOCK=ok|fallback|quota, no real model is
 * called: canned screens from scripts/fixtures/ai-mock.json are streamed instead, so the app
 * can be tested without using AI quota. The model name shown is "mock/…".
 *   ok       → the first model answers
 *   fallback → the first model hits the free-model limit, the second does not exist, the third answers
 *   quota    → every model is refused
 */
import fs from "node:fs";
import path from "node:path";

import type { AICandidate } from "@/lib/ai-provider";
import type { TaskInput } from "@/lib/ai-tasks";
import type { MockPlan } from "@/lib/stream-openui";

export const mockMode = () => (["ok", "fallback", "quota"].includes(process.env.AI_MOCK ?? "") ? (process.env.AI_MOCK as "ok" | "fallback" | "quota") : null);

const LIMIT = JSON.stringify({ message: "You've used today's free-model requests. They reset at 00:00 UTC; see console.thesys.dev/limits.", type: "promotion_blocked", code: "429" });
const MISSING = JSON.stringify({ message: "Model not found", type: "invalid_request_error", code: "404" });

function fixtures(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/ai-mock.json"), "utf8"));
  } catch {
    return {};
  }
}

export function mockFor(input: TaskInput): (c: AICandidate) => MockPlan {
  const mode = mockMode()!;
  const f = fixtures();
  const key = input.task === "ask" ? `ask:${input.page}` : input.task;
  const program = f[key] ?? f[input.task] ?? `root = Col([HonestNote("ai", "Mock screen for ${key}.")])`;
  let i = 0;
  return () => {
    const n = i++;
    if (mode === "quota") return { fail: LIMIT };
    if (mode === "fallback" && n === 0) return { fail: LIMIT };
    if (mode === "fallback" && n === 1) return { fail: MISSING };
    return { program };
  };
}
