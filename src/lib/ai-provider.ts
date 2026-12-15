/**
 * ONE place to choose which AI provider the app uses.
 *
 * Set AI_PROVIDER in .env.local:
 *   AI_PROVIDER=openui   (default) → OpenUI Gateway, free models, streaming error-correction
 *   AI_PROVIDER=nebius             → Nebius (OpenAI-compatible API), using NEBIUS_API_KEY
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
  const out: AICandidate[] = [first, ...list].map((m) => getAI(m));
  if (process.env.NEBIUS_API_KEY) out.push(nebiusAI());
  return out;
}

function nebiusAI(): AICandidate {
  const nebius = createOpenAI({
    apiKey: need("NEBIUS_API_KEY"),
    // From Nebius' docs (docs.tokenfactory.nebius.com): an OpenAI-compatible API at /v1.
    baseURL: process.env.NEBIUS_BASE_URL || "https://api.tokenfactory.nebius.com/v1",
  });
  const modelId = process.env.NEBIUS_MODEL || "meta-llama/Meta-Llama-3.1-70B-Instruct";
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
