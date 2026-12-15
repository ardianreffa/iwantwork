/**
 * Optional ElevenLabs voice for the interviewer. Used only when ELEVENLABS_API_KEY is set in
 * .env.local; otherwise the browser's own (free) voice is used. Character limits per session and
 * per day keep the credits from running out. The key never leaves the server.
 */
import { guard } from "@/lib/guard";

export const runtime = "nodejs";
/** Vercel function time limit in seconds. One spoken sentence takes a few seconds. */
export const maxDuration = 60;

const PER_REQUEST = 400;
const PER_SESSION = Number(process.env.ELEVENLABS_SESSION_CHARS) || 2500;
const PER_DAY = Number(process.env.ELEVENLABS_DAILY_CHARS) || 20000;
/** Newest multilingual model (90+ languages, Indonesian included; 0.5 credit per character). */
const MODEL = process.env.ELEVENLABS_MODEL || "eleven_v4_turbo";

/** One voice per interviewer (src/lib/interview-store.ts); each interviewer is named after their voice. */
const VOICES: Record<string, string> = {
  "en-male": "sEvGe9OwdHzYMnAxOHZM", // Mike Mills - Natural Conversations
  "en-female": "RaFzMbMIfqBcIurH6XF9", // Eryn - Informative, Neutral and Measured
  "id-male": "EmWzygjpSfsuwlUodV1v", // Gus Agus - Friendly Indonesian
  "id-female": "o5s6XRBkPSTD4syv6mZg", // Arunika - National TV Voice Over
};

const used = { day: "", total: 0, sessions: new Map<string, number>() };

function count(session: string, chars: number) {
  const day = new Date().toISOString().slice(0, 10);
  if (used.day !== day) Object.assign(used, { day, total: 0, sessions: new Map() });
  const s = used.sessions.get(session) ?? 0;
  if (s + chars > PER_SESSION) return "session";
  if (used.total + chars > PER_DAY) return "day";
  used.sessions.set(session, s + chars);
  used.total += chars;
  return null;
}

export async function GET() {
  return Response.json({ elevenlabs: !!process.env.ELEVENLABS_API_KEY, perSession: PER_SESSION });
}

export async function POST(req: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ error: "not_configured" }, { status: 404 });
  const g = await guard(req, "tts");
  if ("refuse" in g) return g.refuse;
  let body: { text?: unknown; voice?: unknown; session?: unknown; lang?: unknown } = {};
  try {
    body = JSON.parse(g.body) as typeof body;
  } catch {
    /* refused below */
  }
  const text = typeof body.text === "string" ? body.text.trim().slice(0, PER_REQUEST) : "";
  const session = typeof body.session === "string" ? body.session.slice(0, 40) : "";
  if (!text || !session) return Response.json({ error: "bad_request" }, { status: 400 });
  const limit = count(session, text.length);
  if (limit) return Response.json({ error: `limit_${limit}` }, { status: 429 });
  const lang = body.lang === "id" ? "id" : "en";
  // an interviewer id, or (older pages) just male/female for the session's language
  const voice = VOICES[String(body.voice)] ?? VOICES[`${lang}-${body.voice === "male" ? "male" : "female"}`];
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    // language_code makes the multilingual model read the text as the session's language.
    body: JSON.stringify({ text, model_id: MODEL, language_code: lang }),
  });
  console.log(`[tts] elevenlabs ${res.status} model=${MODEL} voice=${String(body.voice).slice(0, 12)} lang=${lang} chars=${text.length} session=${used.sessions.get(session)} day=${used.total}`);
  if (!res.ok || !res.body) return Response.json({ error: "provider", status: res.status }, { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
