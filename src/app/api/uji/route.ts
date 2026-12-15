/**
 * Test route for the /uji page: one question in, OpenUI Lang streamed out as plain text.
 * No conversation storage — this is only for checking the custom components.
 */
import { getAI } from "@/lib/ai-provider";
import { resolveRequestedModel } from "@/lib/models";
import { streamOpenUI } from "@/lib/stream-openui";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { prompt, model: requestedModel } = (await req.json().catch(() => ({}))) as {
    prompt?: unknown;
    model?: unknown;
  };
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return Response.json({ error: { message: "prompt harus berupa teks (maks 4000 karakter)" } }, { status: 400 });
  }

  // Optional model override (for benchmarks), limited to the list in src/lib/models.tsx.
  // Absent → OPENUI_MODEL from .env.local, else the built-in default.
  let model: string | undefined;
  if (requestedModel !== undefined) {
    const resolved = resolveRequestedModel(requestedModel);
    if (!resolved) return Response.json({ error: { message: "model tidak ada di daftar" } }, { status: 400 });
    model = resolved;
  }

  try {
    return streamOpenUI([getAI(model)], prompt, req.signal);
  } catch (error) {
    return Response.json({ error: { message: (error as Error).message } }, { status: 500 });
  }
}
