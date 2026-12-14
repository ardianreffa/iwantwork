/**
 * Test route for the /uji page: one question in, OpenUI Lang streamed out as plain text.
 * No conversation storage — this is only for checking the custom components.
 */
import { streamText } from "ai";

import { getAI } from "@/lib/ai-provider";

export const runtime = "nodejs";

// Marker the /uji page looks for to show an error instead of a broken render.
const ERROR_MARKER = "\n\n[[UJI_ERROR]]";

export async function POST(req: Request) {
  const { prompt } = (await req.json().catch(() => ({}))) as { prompt?: unknown };
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return Response.json({ error: { message: "prompt harus berupa teks (maks 4000 karakter)" } }, { status: 400 });
  }

  let ai;
  try {
    ai = getAI();
  } catch (error) {
    return Response.json({ error: { message: (error as Error).message } }, { status: 500 });
  }

  const result = streamText({
    model: ai.model,
    system: ai.system,
    prompt,
    abortSignal: req.signal,
  });

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const part of result.stream) {
          if (part.type === "text-delta") controller.enqueue(encoder.encode(part.text));
          if (part.type === "error") controller.enqueue(encoder.encode(ERROR_MARKER + errorMessage(part.error)));
        }
      } catch (error) {
        controller.enqueue(encoder.encode(ERROR_MARKER + errorMessage(error)));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-AI-Provider": ai.provider },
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
