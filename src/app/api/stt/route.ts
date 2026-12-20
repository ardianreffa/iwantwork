/**
 * Voice dictation with ElevenLabs Scribe (speech-to-text). The browser records at most 60 seconds and
 * sends the audio here; this route forwards it to ElevenLabs with the key that never leaves the server,
 * and returns only the text. iwantwork keeps no audio and no text. Limits: per visitor (guard), per
 * interview session (recordings), and a daily total of seconds for the whole app.
 */
import { guard } from "@/lib/guard";
import { mockMode } from "@/lib/ai-mock";

export const runtime = "nodejs";
/** Vercel function time limit in seconds: a 60 s recording takes a few seconds to transcribe. */
export const maxDuration = 60;

const MAX_SECONDS = 60;
/** Recordings one interview session may make (the 10-minute session's AI budget). */
const PER_SESSION = Number(process.env.STT_SESSION_RECORDINGS) || 20;
const DAY_SECONDS = Number(process.env.STT_DAILY_SECONDS) || 3600;
const MODELS = (process.env.ELEVENLABS_STT_MODEL || "scribe_v2,scribe_v1").split(",").map((x) => x.trim()).filter(Boolean);

const used = { day: "", seconds: 0, sessions: new Map<string, number>() };
/** ElevenLabs refused the key (e.g. it lacks the speech_to_text permission): the option is hidden until the server restarts. */
let keyRefused = false;

export async function GET() {
  return Response.json({ available: (!!process.env.ELEVENLABS_API_KEY && !keyRefused) || !!mockMode(), maxSeconds: MAX_SECONDS, perSession: PER_SESSION });
}

export async function POST(req: Request) {
  const mock = mockMode();
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key && !mock) return Response.json({ error: { type: "not_configured", message: "Voice dictation with ElevenLabs is not set up." } }, { status: 404 });
  const g = await guard(req, "stt", "bytes");
  if ("refuse" in g) return g.refuse;
  const session = (req.headers.get("x-session") ?? "").slice(0, 40);
  const seconds = Math.max(1, Math.min(MAX_SECONDS, Math.round(Number(req.headers.get("x-seconds")) || MAX_SECONDS)));
  const type = (req.headers.get("content-type") ?? "audio/webm").split(";")[0].slice(0, 40);
  if (!session || g.body.byteLength < 200) return Response.json({ error: { type: "bad_request", message: "No recording was received." } }, { status: 400 });
  const day = new Date().toISOString().slice(0, 10);
  if (used.day !== day) Object.assign(used, { day, seconds: 0, sessions: new Map() });
  const n = used.sessions.get(session) ?? 0;
  if (n >= PER_SESSION) return Response.json({ error: { type: "limit_session", message: "This session has used all its voice dictations.", message_id: "Sesi ini sudah memakai semua jatah dikte suara." } }, { status: 429 });
  if (used.seconds + seconds > DAY_SECONDS) return Response.json({ error: { type: "limit_day", message: "Voice dictation has reached today's limit. Please type your answer.", message_id: "Dikte suara mencapai batas hari ini. Silakan ketik jawabanmu." } }, { status: 429 });
  used.sessions.set(session, n + 1);
  used.seconds += seconds;
  // no audio and no text in the log: only counts
  console.log(`[stt] ${seconds}s ${type} ${g.body.byteLength} bytes${mock ? " [MOCK]" : ""} — session ${n + 1}/${PER_SESSION}, today ${used.seconds}s`);

  if (mock) {
    await new Promise((r) => setTimeout(r, 300));
    return Response.json({ text: "At my internship I handled about forty customers a day and kept them informed while their cases were checked.", model: "mock/scribe" });
  }
  let last = "";
  for (const model of MODELS) {
    const form = new FormData();
    form.append("model_id", model);
    form.append("file", new Blob([g.body], { type }), `answer.${type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : "webm"}`);
    // no language code: answers often mix Indonesian and English, Scribe detects the language itself
    form.append("tag_audio_events", "false");
    const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": key! }, body: form, signal: AbortSignal.timeout(45_000) }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as unknown as Response);
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { text?: string; language_code?: string };
      return Response.json({ text: (data.text ?? "").trim(), language: data.language_code ?? null, model });
    }
    last = (await res.text().catch(() => "")).slice(0, 300);
    console.log(`[stt] ${model} refused (${res.status}): ${last.slice(0, 160)}`);
    if (res.status === 401 || res.status === 403) {
      keyRefused = true;
      break;
    }
    // only an unknown model is worth another try; anything else is the same for every model
    if (!/model/i.test(last)) break;
  }
  return Response.json({ error: { type: "stt_failed", message: "The voice could not be turned into text. Please try again or type your answer.", message_id: "Suara belum bisa diubah jadi teks. Coba lagi atau ketik jawabanmu." } }, { status: 502 });
}
