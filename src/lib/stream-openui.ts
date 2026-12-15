/**
 * Server helper: stream the model's OpenUI Lang to the browser as plain text.
 * A provider error is sent inside the stream after ERROR_MARKER, with the provider's own message.
 *
 * With tools (task "ask"), events are sent inline as [[IWW:KIND]]json[[/IWW]] and removed by the
 * browser before parsing: TOOL (a tool call and what it returned, for "How this screen was built"),
 * JOBS (the real jobs a search returned, kept in the browser so screens show real data) and
 * STEP (a new model step started: text written before a tool call is discarded).
 */
import { stepCountIs, streamText, type ToolSet } from "ai";

import type { getAI } from "@/lib/ai-provider";

export const ERROR_MARKER = "\n\n[[UJI_ERROR]]";
export const event = (kind: string, data: unknown) => `[[IWW:${kind}]]${JSON.stringify(data)}[[/IWW]]`;

export function streamOpenUI(ai: ReturnType<typeof getAI>, prompt: string, signal: AbortSignal, tools?: ToolSet): Response {
  const result = streamText({
    model: ai.model,
    system: ai.system,
    prompt,
    abortSignal: signal,
    // A refused request (quota, billing) does not get better by retrying; one retry covers a brief outage.
    maxRetries: 1,
    ...(tools ? { tools, stopWhen: stepCountIs(3) } : {}),
  });
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => controller.enqueue(encoder.encode(s));
      let steps = 0;
      try {
        for await (const part of result.stream) {
          if (part.type === "start-step" && steps++ > 0) send(event("STEP", {}));
          if (part.type === "text-delta") send(part.text);
          if (part.type === "tool-result") {
            const out = part.output as { jobs?: unknown[]; forBrowser?: unknown[] } | undefined;
            send(event("TOOL", { name: part.toolName, input: part.input, results: Array.isArray(out?.jobs) ? out.jobs.length : null }));
            if (Array.isArray(out?.forBrowser)) send(event("JOBS", out.forBrowser));
          }
          if (part.type === "tool-error") send(event("TOOL", { name: part.toolName, input: part.input, error: String(part.error) }));
          if (part.type === "error") send(ERROR_MARKER + errorMessage(part.error));
        }
      } catch (error) {
        if (!signal.aborted) send(ERROR_MARKER + errorMessage(error));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-AI-Provider": ai.provider,
      "X-AI-Model": ai.modelId,
    },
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
