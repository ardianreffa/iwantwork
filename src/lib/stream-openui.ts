/**
 * Server helper: stream the model's OpenUI Lang to the browser as plain text.
 * A provider error is sent inside the stream after ERROR_MARKER, with the provider's own message.
 */
import { streamText } from "ai";

import type { getAI } from "@/lib/ai-provider";

export const ERROR_MARKER = "\n\n[[UJI_ERROR]]";

export function streamOpenUI(ai: ReturnType<typeof getAI>, prompt: string, signal: AbortSignal): Response {
  const result = streamText({ model: ai.model, system: ai.system, prompt, abortSignal: signal });
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const part of result.stream) {
          if (part.type === "text-delta") controller.enqueue(encoder.encode(part.text));
          if (part.type === "error") controller.enqueue(encoder.encode(ERROR_MARKER + errorMessage(part.error)));
        }
      } catch (error) {
        if (!signal.aborted) controller.enqueue(encoder.encode(ERROR_MARKER + errorMessage(error)));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-AI-Provider": ai.provider },
  });
}

// Show the provider's own message (it says which limit was hit and where to fix it).
function errorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: string; responseBody?: string };
    if (e.responseBody) return e.responseBody;
    if (e.message) return e.message;
  }
  return String(error);
}
