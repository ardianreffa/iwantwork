"use client";

/**
 * Voice dictation with ElevenLabs Scribe, in every browser: records the microphone with
 * MediaRecorder (at most 60 s), sends the audio to our own /api/stt (the key stays on the server),
 * and hands back the text to check before sending. iwantwork keeps neither the audio nor the text.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export const SCRIBE_MAX_SECONDS = 60;

export type ScribeError = { kind: "mic" | "limit" | "failed" | "unsupported"; message: string };

/** The recording format this browser can make (Chrome/Firefox: webm/opus, Safari: mp4/aac). */
function pickType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]) if (MediaRecorder.isTypeSupported?.(t)) return t;
  return "";
}

export function scribeSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && pickType() !== null;
}

export function useScribe(session: string, lang: "en" | "id", onText: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<ScribeError | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const t0 = useRef(0);
  const dropped = useRef(false);
  const textRef = useRef(onText);
  useEffect(() => {
    textRef.current = onText;
  });
  const L = (en: string, id: string) => (lang === "en" ? en : id);

  const release = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  const upload = useCallback(
    async (blob: Blob, seconds: number) => {
      setBusy(true);
      try {
        const res = await fetch("/api/stt", { method: "POST", headers: { "Content-Type": blob.type || "audio/webm", "X-Session": session, "X-Seconds": String(seconds) }, body: blob });
        const data = (await res.json().catch(() => ({}))) as { text?: string; error?: { type?: string; message?: string; message_id?: string } };
        if (!res.ok || data.error) {
          const msg = (lang === "id" && data.error?.message_id) || data.error?.message || L("The voice could not be turned into text. Please try again or type your answer.", "Suara belum bisa diubah jadi teks. Coba lagi atau ketik jawabanmu.");
          setError({ kind: res.status === 429 ? "limit" : "failed", message: msg });
          return;
        }
        if (data.text) textRef.current(data.text);
        else setError({ kind: "failed", message: L("No speech was heard in the recording. Try again closer to the microphone.", "Tidak ada suara terdengar di rekaman. Coba lagi lebih dekat ke mikrofon.") });
      } catch {
        setError({ kind: "failed", message: L("The voice could not be sent. Check your connection and try again.", "Suara belum bisa dikirim. Cek koneksi lalu coba lagi.") });
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- L only depends on lang
    [session, lang],
  );

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (recording || busy) return;
    setError(null);
    const type = pickType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) {
      setError({ kind: "unsupported", message: L("This browser cannot record audio. Please type your answer.", "Browser ini tidak bisa merekam suara. Silakan ketik jawabanmu.") });
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError({ kind: "mic", message: L("The microphone is blocked. Allow it in your browser (the lock icon in the address bar), or type your answer.", "Mikrofon diblokir. Izinkan di browsermu (ikon gembok di address bar), atau ketik jawabanmu.") });
      return;
    }
    const r = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    chunks.current = [];
    dropped.current = false;
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      release();
      setRecording(false);
      const seconds = Math.max(1, Math.round((Date.now() - t0.current) / 1000));
      if (dropped.current) return;
      void upload(new Blob(chunks.current, { type: r.mimeType || type || "audio/webm" }), Math.min(SCRIBE_MAX_SECONDS, seconds));
    };
    rec.current = r;
    t0.current = Date.now();
    setSecs(0);
    r.start(1000);
    setRecording(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- L only depends on lang
  }, [recording, busy, upload, lang]);

  /** Stop without sending (leaving the page, ending the interview, starting over). */
  const cancel = useCallback(() => {
    dropped.current = true;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    release();
    setRecording(false);
  }, []);

  // the counter, and the 60-second limit
  useEffect(() => {
    if (!recording) return;
    const tick = setInterval(() => {
      const s = Math.floor((Date.now() - t0.current) / 1000);
      setSecs(s);
      if (s >= SCRIBE_MAX_SECONDS) stop();
    }, 250);
    return () => clearInterval(tick);
  }, [recording, stop]);
  useEffect(() => () => cancel(), [cancel]);

  return { recording, busy, secs, left: Math.max(0, SCRIBE_MAX_SECONDS - secs), error, start, stop, cancel };
}
