"use client";

/**
 * Voice for the mock interview.
 * - Speaking: the browser's built-in voices (free, on this laptop). ElevenLabs only when the
 *   server has a key (see /api/tts), with a character limit per session.
 * - Listening: Chrome's Web Speech API. Chrome sends the audio to Google to turn it into text,
 *   so typing is always offered too.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { abortRecognizer, trackRecognizer, untrackRecognizer } from "./media";

const MALE = /\b(male|daniel|alex|fred|aaron|arthur|gordon|rishi|thomas|guy|david|mark|george|ryan|eric|andrew|brian|christopher|roger|reed|rocko|eddy|ardi|andika|bahasa indonesia male)\b/i;
const FEMALE = /\b(female|samantha|karen|moira|tessa|victoria|zira|susan|serena|martha|kate|fiona|damayanti|gadis|aria|jenny|sonia|libby|natasha|flo|shelley|sandy|google bahasa indonesia|google us english|google uk english female)\b/i;

const hasSynth = () => typeof speechSynthesis !== "undefined";

/**
 * A browser voice for the language AND the gender of the interviewer, or null. A voice of the
 * other gender is never used: on a Mac with Chrome there is often only a female Indonesian voice,
 * and Agus must not sound like a woman (the caller then offers ElevenLabs or text only).
 */
export function pickVoice(lang: "en" | "id", gender: "male" | "female") {
  const all = hasSynth() ? speechSynthesis.getVoices() : [];
  const local = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
  const want = gender === "male" ? MALE : FEMALE;
  const avoid = gender === "male" ? FEMALE : MALE;
  return local.find((v) => want.test(v.name) && !avoid.test(v.name)) ?? null;
}

/** The voice list loads late in Chrome: wait for it (at most a moment) before judging. */
function voicesReady(): Promise<void> {
  if (!hasSynth() || speechSynthesis.getVoices().length) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      speechSynthesis.removeEventListener("voiceschanged", done);
      resolve();
    };
    speechSynthesis.addEventListener("voiceschanged", done);
    setTimeout(done, 1500);
  });
}

export type SpeakOpts = {
  lang: "en" | "id";
  gender: "male" | "female";
  voice?: string;
  eleven: { session: string } | null;
  /** No browser voice fits the language and gender (and ElevenLabs is off or failed): nothing is said. */
  onNoVoice?: () => void;
};

/* ---- one playing sound at a time, in order; stopSpeaking() cancels everything queued ---- */
let audio: HTMLAudioElement | null = null;
let epoch = 0;
let tail: Promise<unknown> = Promise.resolve();
let release: (() => void) | null = null;

export function stopSpeaking() {
  epoch++;
  if (hasSynth()) speechSynthesis.cancel();
  if (audio) {
    audio.pause();
    audio = null;
  }
  release?.();
  release = null;
}

/* ---- ElevenLabs audio: kept in memory and in the browser's Cache Storage, so the same sentence is
 * never paid for twice; prefetch() starts a download before the sentence is needed ---- */
const memory = new Map<string, Promise<{ blob: Blob; chars: number } | null>>();

async function keyOf(text: string, o: SpeakOpts) {
  const raw = `${o.voice ?? o.gender}|${o.lang}|${text}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return `/__tts/${[...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function audioFor(text: string, o: SpeakOpts): Promise<{ blob: Blob; chars: number } | null> {
  const id = `${o.voice ?? o.gender}|${o.lang}|${text}`;
  const known = memory.get(id);
  if (known) return known;
  const p = (async () => {
    try {
      const key = await keyOf(text, o);
      const cache = typeof caches !== "undefined" ? await caches.open("iwantwork-tts-v1").catch(() => null) : null;
      const hit = cache ? await cache.match(key) : undefined;
      if (hit) return { blob: await hit.blob(), chars: 0 };
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: o.voice ?? o.gender, session: o.eleven?.session, lang: o.lang }),
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      await cache?.put(key, new Response(blob, { headers: { "Content-Type": "audio/mpeg" } })).catch(() => {});
      return { blob, chars: Math.min(text.length, 400) };
    } catch {
      return null;
    }
  })();
  memory.set(id, p);
  void p.then((r) => {
    if (!r) memory.delete(id);
  });
  return p;
}

/** Starts fetching the audio of a sentence now (ElevenLabs only), so it plays at once later. */
export function prefetchSpeech(text: string, o: SpeakOpts) {
  if (o.eleven && text.trim()) void audioFor(text.trim(), o);
}

async function play(text: string, o: SpeakOpts, mine: number): Promise<number> {
  let chars = 0;
  if (o.eleven) {
    const got = await audioFor(text, o);
    if (mine !== epoch) return 0;
    if (got) {
      chars = got.chars;
      const url = URL.createObjectURL(got.blob);
      const a = new Audio(url);
      audio = a;
      await new Promise<void>((resolve) => {
        release = resolve;
        a.onended = a.onerror = () => resolve();
        a.play().catch(() => resolve());
      });
      URL.revokeObjectURL(url);
      return chars;
    }
    // ElevenLabs failed (limit, network): the browser voice, only if it fits
  }
  if (!hasSynth()) return 0;
  await voicesReady();
  if (mine !== epoch) return 0;
  const v = pickVoice(o.lang, o.gender);
  if (!v) {
    o.onNoVoice?.();
    return 0;
  }
  await new Promise<void>((resolve) => {
    release = resolve;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v;
    u.lang = v.lang;
    u.rate = 1;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
    setTimeout(resolve, 60000);
  });
  return 0;
}

/** Queues a sentence after the ones already playing. Resolves with the characters sent to ElevenLabs. */
export function say(text: string, o: SpeakOpts): Promise<number> {
  const mine = epoch;
  const t = text.trim();
  if (!t) return Promise.resolve(0);
  const p = tail.then(() => (mine === epoch ? play(t, o, mine) : 0));
  tail = p.catch(() => 0);
  return p;
}

/** Stops what is playing, then reads text aloud; resolves when done (characters sent to ElevenLabs). */
export function speak(text: string, o: SpeakOpts): Promise<number> {
  stopSpeaking();
  return say(text, o);
}

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

/** Dictation with the Web Speech API. Final text is handed to onFinal; interim text is shown live. */
/**
 * Can this browser really dictate? Speech recognition needs Google's speech service, so only Chrome and
 * Microsoft Edge work. Brave has the API but blocks the service ("network" error), Firefox has no API,
 * Safari's is unreliable. `why` says which case it is, for an honest message.
 */
export function dictationSupport(): { ok: boolean; why: "api" | "brave" | "browser" | null } {
  if (typeof window === "undefined") return { ok: false, why: null };
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  if (!(w.SpeechRecognition || w.webkitSpeechRecognition)) return { ok: false, why: "api" };
  if ((navigator as unknown as { brave?: unknown }).brave) return { ok: false, why: "brave" };
  const ua = navigator.userAgent;
  // Chrome and Edge both say "Chrome/"; Opera, Samsung Internet and the like are not promised
  if (!/Chrome\//.test(ua) || /OPR\/|SamsungBrowser|Vivaldi|YaBrowser/.test(ua)) return { ok: false, why: "browser" };
  return { ok: true, why: null };
}

/** Dictation stopped on its own because nobody spoke. */
export const DICTATION_SILENT = (L: (en: string, id: string) => string) => L("Dictation stopped because no speech was heard. Click Start speaking again to continue.", "Dikte berhenti karena tidak ada suara. Klik Mulai bicara lagi untuk melanjutkan.");

/** What a dictation error means for a person (never the raw code). */
export function dictationErrorText(code: string, L: (en: string, id: string) => string) {
  if (code === "network") return L("Voice dictation could not reach the speech service (this browser may block it). Use Google Chrome or Microsoft Edge, or type your answer.", "Dikte suara tidak bisa tersambung ke layanan suara (browser ini mungkin memblokirnya). Pakai Google Chrome atau Microsoft Edge, atau ketik jawabanmu.");
  if (code === "not-allowed" || code === "service-not-allowed") return L("The microphone is blocked. Allow it in your browser (the lock icon in the address bar), or type your answer. Dictation works best in Chrome or Edge.", "Mikrofon diblokir. Izinkan di browsermu (ikon gembok di address bar), atau ketik jawabanmu. Dikte paling andal di Chrome atau Edge.");
  if (code === "audio-capture") return L("No microphone was found. Connect one, or type your answer.", "Mikrofon tidak ditemukan. Sambungkan satu, atau ketik jawabanmu.");
  if (code === "no-speech") return DICTATION_SILENT(L);
  return L("Dictation stopped. You can try again in Chrome or Edge, or type your answer.", "Dikte berhenti. Kamu bisa coba lagi di Chrome atau Edge, atau mengetik jawabanmu.");
}

export function useDictation(lang: "en" | "id", onFinal: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  // the browser ended the dictation by itself (nobody was speaking), not the person pressing stop
  const [silent, setSilent] = useState(false);
  const userStop = useRef(false);
  const rec = useRef<Recognition | null>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  });
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    void w;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature check after mount
    setSupported(dictationSupport().ok);
    // leaving the page: the microphone goes off at once
    return () => abortRecognizer(rec.current);
  }, []);

  const start = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang === "en" ? "en-US" : "id-ID";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec.current !== r) return;
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalRef.current(res[0].transcript.trim());
        else live += res[0].transcript;
      }
      setInterim(live);
    };
    // only the current recognizer may change the state (an older one can still end after a new start)
    r.onend = () => {
      untrackRecognizer(r);
      if (rec.current !== r) return;
      if (!userStop.current) setSilent(true);
      setListening(false);
      setInterim("");
    };
    r.onerror = (e) => {
      if (rec.current === r) setError(e.error);
    };
    abortRecognizer(rec.current);
    rec.current = r;
    trackRecognizer(r);
    userStop.current = false;
    setSilent(false);
    setError(null);
    r.start();
    setListening(true);
  }, [lang]);

  const stop = useCallback(() => {
    userStop.current = true;
    rec.current?.stop();
  }, []);
  /** Stop now, without waiting for the last words (end of the interview, leaving the page). */
  const cancel = useCallback(() => {
    userStop.current = true;
    abortRecognizer(rec.current);
    setListening(false);
    setInterim("");
  }, []);
  return { supported, listening, interim, error, silent, start, stop, cancel };
}
