/**
 * The app's AI endpoint. Stateless: nothing is stored on the server.
 * The browser sends anonymised text; the prompt for each task is fixed in src/lib/ai-tasks.ts.
 */
import { getAI } from "@/lib/ai-provider";
import { buildPrompt, parseTaskInput } from "@/lib/ai-tasks";
import { streamOpenUI } from "@/lib/stream-openui";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const input = parseTaskInput(await req.json().catch(() => null));
  if (typeof input === "string") return Response.json({ error: { message: input } }, { status: 400 });

  try {
    return streamOpenUI(getAI(), buildPrompt(input), req.signal);
  } catch (error) {
    return Response.json({ error: { message: (error as Error).message } }, { status: 500 });
  }
}
