/**
 * ONE place to choose which AI provider the app uses.
 *
 * Set AI_PROVIDER in .env.local:
 *   AI_PROVIDER=openui   (default) → OpenUI Gateway, free models, streaming error-correction
 *   AI_PROVIDER=nebius             → Nebius only (OpenAI-compatible API), using NEBIUS_API_KEY
 *
 * With both keys, AI_PRIMARY chooses which one is tried first (the other is the reserve):
 *   AI_PRIMARY=openui (default)    → free Gateway models first, Nebius only when all are refused
 *                                     (good for local work: costs nothing until the free quota is used)
 *   AI_PRIMARY=nebius              → Nebius first, free Gateway models as reserve
 *                                     (good for the online version: judges never meet the free quota)
 * NEBIUS_MODEL defaults to deepseek-ai/DeepSeek-V4.1-Flash-1017 (the buildathon cookbook's default,
 * chosen again by scripts/bench-nebius.ts).
 *
 * Server-only: never import this file from a "use client" component.
 */
import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";

import { DEFAULT_MODEL } from "@/lib/models";

export type ProviderName = "openui" | "nebius";

// The generated spec carries the library and its prompt options; generateSystemPrompt takes them separately.
const { promptOptions, ...library } = librarySpec as unknown as LibrarySpec & {
  promptOptions: PromptOptions;
};

export function getProviderName(): ProviderName {
  return process.env.AI_PROVIDER === "nebius" ? "nebius" : "openui";
}

function need(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} belum diisi di .env.local (dibutuhkan untuk AI_PROVIDER=${getProviderName()}).`);
  }
  return value;
}

/**
 * Free Gateway models, tried in this order when one hits its limit (or does not exist).
 * Override with OPENUI_FALLBACK_MODELS="a,b,c" in .env.local.
 */
export const FREE_MODELS = ["google/gemini-3.6-flash-free", "google/gemini-3.1-pro-free", "google/gemini-4-hydrogen-free", "google/gemini-4-neon-free", "google/gemini-4-carbon-free"];

export type AICandidate = { provider: ProviderName | "mock"; modelId: string; model: ReturnType<ReturnType<typeof createOpenAI>["chat"]> | null; system: string };

/**
 * Every model to try, in order: the chosen model, the other free Gateway models, then Nebius
 * as the last reserve when NEBIUS_API_KEY is set.
 */
export function getAICandidates(): AICandidate[] {
  if (getProviderName() === "nebius") return [getAI()];
  const first = process.env.OPENUI_MODEL || DEFAULT_MODEL;
  const list = (process.env.OPENUI_FALLBACK_MODELS?.split(",").map((s) => s.trim()).filter(Boolean) ?? FREE_MODELS).filter((m) => m !== first);
  const free: AICandidate[] = process.env.THESYS_API_KEY ? [first, ...list].map((m) => getAI(m)) : [];
  if (!process.env.NEBIUS_API_KEY) return free;
  return process.env.AI_PRIMARY === "nebius" ? [nebiusAI(), ...free] : [...free, nebiusAI()];
}

function nebiusAI(): AICandidate {
  const nebius = createOpenAI({
    apiKey: need("NEBIUS_API_KEY"),
    // From Nebius' docs (docs.tokenfactory.nebius.com) and the buildathon cookbook: an
    // OpenAI-compatible API at /v1. The global address also serves the regional models (GLM-5.4…).
    baseURL: process.env.NEBIUS_BASE_URL || "https://api.tokenfactory.nebius.com/v1",
    // As in the cookbook: answer directly, without hidden reasoning (faster, fewer tokens).
    fetch: async (url, init) => {
      if (typeof init?.body === "string" && process.env.NEBIUS_REASONING !== "default") {
        const body = JSON.parse(init.body);
        body.reasoning_effort ??= "none";
        init = { ...init, body: JSON.stringify(body) };
      }
      return fetch(url, init);
    },
  });
  const modelId = process.env.NEBIUS_MODEL || "deepseek-ai/DeepSeek-V4.1-Flash-1017";
  return {
    provider: "nebius",
    modelId,
    model: nebius.chat(modelId),
    // Direct provider: no Gateway correction, so send the FULL OpenUI Lang prompt.
    system: generateSystemPrompt({ library, promptOptions }),
  };
}

/**
 * Returns the model to pass to the AI SDK's streamText(), plus the matching system prompt.
 * `requestedModel` only applies to OpenUI Gateway (its model switcher); Nebius uses NEBIUS_MODEL.
 */
export function getAI(requestedModel?: string): AICandidate {
  if (getProviderName() === "nebius") return nebiusAI();

  const openui = createOpenAI({ apiKey: need("THESYS_API_KEY"), baseURL: "https://api.thesys.dev/v1" });
  const modelId = requestedModel || process.env.OPENUI_MODEL || DEFAULT_MODEL;
  return {
    provider: "openui",
    modelId,
    model: openui.chat(modelId),
    // Gateway adds the full language rules itself; `cloud: true` sends only the library config.
    system: generateSystemPrompt({ cloud: true, library, promptOptions }),
  };
}
