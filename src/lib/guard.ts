/**
 * Guard for the routes that spend money (AI, job search, voice). No database: the counters live
 * in the memory of the server instance. On Vercel one warm instance serves many requests, so this
 * stops a single visitor (or script) from burning credits; it resets when an instance restarts,
 * and two instances count separately. The daily caps per instance add a second, global ceiling.
 *
 * Checks, in order:
 * 1. Origin: the request must come from this app's own pages (the browser's Origin header, or
 *    Sec-Fetch-Site: same-origin). Scripts and other sites are refused.
 * 2. Size: the body may not be larger than the route allows.
 * 3. Rate: per visitor (IP address) per minute and per day, plus a daily cap for all visitors.
 */

export type GuardKind = "ai" | "jobs" | "tts" | "stt";

const n = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d);

/**
 * The limits. A judge trying the whole flow (story → edit → design → jobs → interview → Ask)
 * uses about 40 AI requests, 10 job searches and 2,500 voice characters.
 */
export const LIMITS = {
  ai: { perMinute: n(process.env.LIMIT_AI_MINUTE, 15), perDay: n(process.env.LIMIT_AI_DAY, 200), allDay: n(process.env.LIMIT_AI_ALL_DAY, 3000), maxBytes: 300_000 },
  jobs: { perMinute: n(process.env.LIMIT_JOBS_MINUTE, 10), perDay: n(process.env.LIMIT_JOBS_DAY, 60), allDay: n(process.env.LIMIT_JOBS_ALL_DAY, 600), maxBytes: 4_000 },
  tts: { perMinute: n(process.env.LIMIT_TTS_MINUTE, 30), perDay: n(process.env.LIMIT_TTS_DAY, 300), allDay: n(process.env.LIMIT_TTS_ALL_DAY, 4000), maxBytes: 4_000 },
  // speech-to-text (ElevenLabs Scribe): one recording of at most 60 s per request
  stt: { perMinute: n(process.env.LIMIT_STT_MINUTE, 6), perDay: n(process.env.LIMIT_STT_DAY, 60), allDay: n(process.env.LIMIT_STT_ALL_DAY, 600), maxBytes: 3_000_000 },
} as const;

type Count = { minute: number; minuteStart: number; day: number };
const state = { day: "", visitors: new Map<string, Count>(), all: { ai: 0, jobs: 0, tts: 0, stt: 0 } as Record<GuardKind, number> };

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** The visitor's IP address as Vercel (or another proxy) passes it on. */
export function visitorOf(req: Request) {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

/** True when the request comes from a page of this app. */
export function sameOrigin(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  // Some browsers leave out Origin on same-origin GETs; they still send Sec-Fetch-Site.
  return req.headers.get("sec-fetch-site") === "same-origin";
}

/** Friendly message in both app languages; the page shows the one that fits. */
export function limited(kind: GuardKind, scope: "minute" | "day" | "all") {
  const wait = scope === "minute" ? { en: "Please wait a minute and try again.", id: "Tunggu sebentar (sekitar satu menit) lalu coba lagi." } : { en: "Please come back tomorrow.", id: "Silakan kembali besok." };
  const what = { ai: { en: "AI screens", id: "layar AI" }, jobs: { en: "job searches", id: "pencarian lowongan" }, tts: { en: "interviewer voice", id: "suara pewawancara" }, stt: { en: "voice dictation", id: "dikte suara" } }[kind];
  const body = {
    error: {
      type: "rate_limited",
      scope,
      message: `You have reached the limit for ${what.en} for now. ${wait.en}`,
      message_id: `Batas ${what.id} untukmu sudah tercapai untuk sementara. ${wait.id}`,
    },
  };
  return Response.json(body, { status: 429, headers: scope === "minute" ? { "Retry-After": "60" } : {} });
}

/**
 * Checks the request and returns the body text, or the Response to send back instead.
 * Counts the request only when it passes the origin and size checks.
 */
export async function guard(req: Request, kind: GuardKind): Promise<{ body: string } | { refuse: Response }>;
export async function guard(req: Request, kind: GuardKind, as: "bytes"): Promise<{ body: ArrayBuffer } | { refuse: Response }>;
export async function guard(req: Request, kind: GuardKind, as: "text" | "bytes" = "text"): Promise<{ body: string | ArrayBuffer } | { refuse: Response }> {
  const limit = LIMITS[kind];
  if (!sameOrigin(req)) return { refuse: Response.json({ error: { type: "forbidden", message: "Requests must come from the iwantwork app." } }, { status: 403 }) };

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > limit.maxBytes) return { refuse: tooLarge() };
  const body: string | ArrayBuffer = as === "bytes" ? await req.arrayBuffer().catch(() => new ArrayBuffer(0)) : await req.text().catch(() => "");
  if ((typeof body === "string" ? body.length : body.byteLength) > limit.maxBytes) return { refuse: tooLarge() };

  const now = Date.now();
  const day = today();
  if (state.day !== day) Object.assign(state, { day, visitors: new Map(), all: { ai: 0, jobs: 0, tts: 0, stt: 0 } });
  const id = `${kind}:${visitorOf(req)}`;
  const c = state.visitors.get(id) ?? { minute: 0, minuteStart: now, day: 0 };
  if (now - c.minuteStart >= 60_000) Object.assign(c, { minute: 0, minuteStart: now });
  if (state.all[kind] >= limit.allDay) return { refuse: limited(kind, "all") };
  if (c.day >= limit.perDay) return { refuse: limited(kind, "day") };
  if (c.minute >= limit.perMinute) return { refuse: limited(kind, "minute") };
  c.minute++;
  c.day++;
  state.all[kind]++;
  state.visitors.set(id, c);
  return { body };
}

function tooLarge() {
  return Response.json({ error: { type: "too_large", message: "The request is too large." } }, { status: 413 });
}
