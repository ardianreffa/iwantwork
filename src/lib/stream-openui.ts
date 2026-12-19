/**
 * Server helper: stream the model's OpenUI Lang to the browser as plain text.
 *
 * Models are tried in order (see getAICandidates): when one is refused before it has written
 * anything (free-model limit, plan limit, unknown model, provider outage), the next one is tried.
 * The browser learns which model answered from a MODEL event. When every model is refused, the
 * stream ends with ERROR_MARKER + QUOTA_MARKER + JSON (the browser shows a friendly card and puts
 * the provider's own messages in "How this screen was built").
 *
 * With tools (task "ask"), events are sent inline as [[IWW:KIND]]json[[/IWW]] and removed by the
 * browser before parsing: TOOL (a tool call and what it returned), JOBS (the real jobs a search
 * returned), STEP (a new model step started: earlier text is discarded) and MODEL.
 */
import { stepCountIs, streamText, type ToolSet } from "ai";

import type { AICandidate } from "@/lib/ai-provider";

export const ERROR_MARKER = "\n\n[[UJI_ERROR]]";
export const QUOTA_MARKER = "[[QUOTA]]";
export const event = (kind: string, data: unknown) => `[[IWW:${kind}]]${JSON.stringify(data)}[[/IWW]]`;

/** Refusals that another model may not have: limits, credits, unknown model, outages. Not a bad key. */
function canTryNext(message: string) {
  if (/invalid_api_key|authentication_error|permission_error/i.test(message)) return false;
  return /promotion_blocked|limit_exceeded|insufficient_balance|org_blocked|free-model|rate.?limit|429|not.?found|404|does not exist|unknown model|model_not_found|unsupported model|\b5\d\d\b|overloaded|unavailable|internal_server_error|api_error|byok_/i.test(message);
}

/** Test mode only (AI_MOCK set when the server starts): canned screens instead of real models. */
export type MockPlan = { fail?: string; program?: string };

export function streamOpenUI(candidates: AICandidate[], prompt: string, signal: AbortSignal, tools?: ToolSet, mock?: (c: AICandidate) => MockPlan, maxTokens?: number): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => controller.enqueue(encoder.encode(s));
      const tried: { model: string; error: string }[] = [];
      for (const c of candidates) {
        let started = false;
        const begin = () => {
          if (started) return;
          started = true;
          send(event("MODEL", { model: c.modelId, provider: c.provider, tried }));
        };
        try {
          if (mock) {
            const plan = mock(c);
            if (plan.fail) throw new Error(plan.fail);
            begin();
            for (const piece of (plan.program ?? "").match(/[\s\S]{1,40}/g) ?? []) {
              if (signal.aborted) break;
              send(piece);
              await new Promise((r) => setTimeout(r, 15));
            }
            controller.close();
            return;
          }
          const result = streamText({
            model: c.model!,
            system: c.system,
            prompt,
            abortSignal: signal,
            // Refusals are handled by trying the next model, not by waiting and retrying.
            maxRetries: 0,
            ...(maxTokens ? { maxOutputTokens: maxTokens } : {}),
            ...(tools ? { tools, stopWhen: stepCountIs(3) } : {}),
          });
          let steps = 0;
          for await (const part of result.stream) {
            if (part.type === "error") throw part.error;
            if (part.type === "start-step" && steps++ > 0) send(event("STEP", {}));
            if (part.type === "text-delta") {
              begin();
              send(part.text);
            }
            if (part.type === "tool-result") {
              begin();
              const out = part.output as { jobs?: unknown[]; forBrowser?: unknown[] } | undefined;
              send(event("TOOL", { name: part.toolName, input: part.input, results: Array.isArray(out?.jobs) ? out.jobs.length : null }));
              if (Array.isArray(out?.forBrowser)) send(event("JOBS", out.forBrowser));
            }
            if (part.type === "finish") {
              const u = part.totalUsage;
              // token counts only (no content), for cost estimates in the server log
              console.log(`[ai] ${c.modelId} tokens in=${u.inputTokens ?? "?"} cached=${u.inputTokenDetails?.cacheReadTokens ?? 0} out=${u.outputTokens ?? "?"}`);
            }
            if (part.type === "tool-error") send(event("TOOL", { name: part.toolName, input: part.input, error: String(part.error) }));
          }
          controller.close();
          return;
        } catch (error) {
          if (signal.aborted) {
            controller.close();
            return;
          }
          const message = errorMessage(error);
          console.log(`[ai] ${c.modelId} refused: ${message.slice(0, 160)}`);
          tried.push({ model: c.modelId, error: message.slice(0, 600) });
          // Once text has been sent, another model cannot continue it.
          if (started) {
            send(ERROR_MARKER + message);
            controller.close();
            return;
          }
          if (!canTryNext(message)) {
            send(ERROR_MARKER + JSON.stringify({ tried }));
            controller.close();
            return;
          }
        }
      }
      send(ERROR_MARKER + QUOTA_MARKER + JSON.stringify({ tried }));
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-AI-Provider": candidates[0]?.provider ?? "",
      "X-AI-Model": candidates[0]?.modelId ?? "",
    },
  });
}

// The provider's own message (it says which limit was hit and where to fix it).
function errorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { message?: string; responseBody?: string };
    if (e.responseBody) return e.responseBody;
    if (e.message) return e.message;
  }
  return String(error);
}
