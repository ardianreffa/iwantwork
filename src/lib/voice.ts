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

const MALE = /\b(male|daniel|alex|fred|aaron|arthur|gordon|rishi|thomas|guy|david|mark|george|ryan|eric|andrew|brian|christopher|roger|reed|rocko|eddy|ardi)\b/i;
const FEMALE = /\b(female|samantha|karen|moira|tessa|victoria|zira|susan|serena|martha|kate|fiona|damayanti|gadis|aria|jenny|sonia|libby|natasha|flo|shelley|sandy|google bahasa indonesia)\b/i;

function pickVoice(lang: "en" | "id", gender: "male" | "female") {
  const all = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [];
  const local = all.filter((v) => v.lang.toLowerCase().startsWith(lang));
  const want = gender === "male" ? MALE : FEMALE;
  const avoid = gender === "male" ? FEMALE : MALE;
  return local.find((v) => want.test(v.name)) ?? local.find((v) => !avoid.test(v.name)) ?? local[0] ?? null;
}

let audio: HTMLAudioElement | null = null;

export function stopSpeaking() {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  if (audio) {
    audio.pause();
    audio = null;
  }
}

/** Reads text aloud; resolves when done. Returns how many characters went to ElevenLabs (0 if none). */
export async function speak(text: string, opts: { lang: "en" | "id"; gender: "male" | "female"; voice?: string; eleven: { session: string } | null }): Promise<number> {
  stopSpeaking();
  if (!text.trim()) return 0;
  if (opts.eleven) {
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice: opts.voice ?? opts.gender, session: opts.eleven.session, lang: opts.lang }),
      });
      if (res.ok) {
        const url = URL.createObjectURL(await res.blob());
        const a = new Audio(url);
        audio = a;
        await new Promise<void>((resolve) => {
          a.onended = a.onerror = () => resolve();
          a.play().catch(() => resolve());
        });
        URL.revokeObjectURL(url);
        return text.slice(0, 400).length;
      }
    } catch {
      // fall back to the browser voice
    }
  }
  if (typeof speechSynthesis === "undefined") return 0;
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(opts.lang, opts.gender);
    if (v) u.voice = v;
    u.lang = v?.lang ?? (opts.lang === "en" ? "en-US" : "id-ID");
    // No matching voice for the gender: a small pitch change keeps the two interviewers apart.
    u.pitch = v && (opts.gender === "male" ? MALE : FEMALE).test(v.name) ? 1 : opts.gender === "male" ? 0.8 : 1.15;
    u.rate = 1;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
    setTimeout(resolve, 60000);
  });
  return 0;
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
export function useDictation(lang: "en" | "id", onFinal: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  });
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature check after mount
    setSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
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
      setListening(false);
      setInterim("");
    };
    r.onerror = (e) => {
      if (rec.current === r) setError(e.error);
    };
    abortRecognizer(rec.current);
    rec.current = r;
    trackRecognizer(r);
    setError(null);
    r.start();
    setListening(true);
  }, [lang]);

  const stop = useCallback(() => rec.current?.stop(), []);
  /** Stop now, without waiting for the last words (end of the interview, leaving the page). */
  const cancel = useCallback(() => {
    abortRecognizer(rec.current);
    setListening(false);
    setInterim("");
  }, []);
  return { supported, listening, interim, error, start, stop, cancel };
}
