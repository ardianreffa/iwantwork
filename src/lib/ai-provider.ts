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
 * Returns the model to pass to the AI SDK's streamText(), plus the matching system prompt.
 * `requestedModel` only applies to OpenUI Gateway (its model switcher); Nebius uses NEBIUS_MODEL.
 */
export function getAI(requestedModel?: string) {
  if (getProviderName() === "nebius") {
    const nebius = createOpenAI({
      apiKey: need("NEBIUS_API_KEY"),
      // Nebius serves an OpenAI-compatible API. Override if their docs show a different URL.
      baseURL: process.env.NEBIUS_BASE_URL || "https://api.tokenfactory.nebius.com/v1",
    });
    return {
      provider: "nebius" as const,
      modelId: need("NEBIUS_MODEL"),
      model: nebius.chat(need("NEBIUS_MODEL")),
      // Direct provider: no Gateway correction, so send the FULL OpenUI Lang prompt.
      system: generateSystemPrompt({ library, promptOptions }),
    };
  }

  const openui = createOpenAI({ apiKey: need("THESYS_API_KEY"), baseURL: "https://api.thesys.dev/v1" });
  const modelId = requestedModel || process.env.OPENUI_MODEL || DEFAULT_MODEL;
  return {
    provider: "openui" as const,
    modelId,
    model: openui.chat(modelId),
    // Gateway adds the full language rules itself; `cloud: true` sends only the library config.
    system: generateSystemPrompt({ cloud: true, library, promptOptions }),
  };
}
