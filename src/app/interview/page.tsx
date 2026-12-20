"use client";

import type { ActionEvent } from "@openuidev/react-lang";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell } from "@/components/app-shell";
import { InterviewerAvatar } from "@/components/interviewer-avatar";
import { ProactivePanel } from "@/components/proactive-panel";
import { useAsk } from "@/lib/ask-store";
import { cvToPlainText, newId } from "@/lib/cv";
import { allScored, type Gender, greetingOf, INTERVIEWERS, interviewerFor, interviewerOf, type InterviewSettings, reportCards, scoresOf, sessionScores, type Turn, useInterviews, useLiveInterview, weakestAnswer } from "@/lib/interview-store";
import { useJobs, useTailor } from "@/lib/job-store";
import { redact, restore } from "@/lib/pii";
import { useApp } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";
import { DictationContext } from "@/components/genui/dictation-review";
import { applyFixes } from "@/lib/dictation";
import { closeMedia, openMedia, stopAllMedia, stopMediaOnPageExit } from "@/lib/media";
import { answerProblem, answerProblemText, fixInterviewerNameInProgram, isReminder, MAX_ANSWER, MAX_REMINDERS, reminderText, sessionCallLimit } from "@/lib/interview-guard";
import { scribeSupported, useScribe, SCRIBE_MAX_SECONDS } from "@/lib/scribe";
import { DICTATION_SILENT, dictationErrorText, dictationSupport, prefetchSpeech, say, type SpeakOpts, stopSpeaking, useDictation } from "@/lib/voice";

export default function InterviewPage() {
  return (
    <AppShell>
      <Suspense>
        <Interview />
      </Suspense>
    </AppShell>
  );
}

function useL() {
  const lang = useApp((s) => s.lang);
  return (en: string, id: string) => (lang === "en" ? en : id);
}

type Phase = { kind: "setup" } | { kind: "live"; id: string } | { kind: "summary"; id: string } | { kind: "view"; id: string };

function Interview() {
  const L = useL();
  const params = useSearchParams();
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  // leaving the page (also while the camera is still opening) or closing the tab:
  // camera, microphone and dictation all off
  useEffect(() => stopMediaOnPageExit(), []);
  const reset = params.get("new");
  // A NextStep "practice another interview" links here again with a new ?new= value.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the link is followed again
    if (reset) setPhase({ kind: "setup" });
  }, [reset]);
  const hasCv = useApp((s) => !!s.cv);
  if (!hasCv)
    return (
      <main className="page" style={{ maxWidth: 820 }}>
        <h1 className="h1">{L("Interview practice", "Latihan wawancara")}</h1>
        <p className="muted">{L("Write your CV first: the interviewer asks about it.", "Tulis CV-mu dulu: pewawancara akan bertanya tentang isinya.")}</p>
        <Link href="/story" className="btn btn-primary">
          {L("Tell my story", "Ceritakan pengalamanku")}
        </Link>
      </main>
    );
  /** Starts a new session with the same settings (job, CV, language, length, interviewer, voice). `discard`: the running session is not kept. */
  function restart(oldId: string, discard: boolean) {
    const st = useInterviews.getState();
    const old = st.sessions.find((x) => x.id === oldId);
    if (!old) return setPhase({ kind: "setup" });
    stopSpeaking();
    const id = newId();
    st.add({ ...old, id, startedAt: new Date().toISOString(), endedAt: null, turns: [], summary: null, summaryMeta: null, scores: null, ttsChars: 0 });
    if (discard) st.remove(oldId);
    try {
      // the greeting's audio is made now, as in the setup, so it plays at once
      const o = JSON.parse(sessionStorage.getItem("iwantwork-interview-options") || "{}") as { readAloud?: boolean; useEleven?: boolean };
      if (o.readAloud && o.useEleven) prefetchSpeech(greetingOf(interviewerOf(old).id, old.lang, old.minutes), { lang: old.lang, gender: interviewerOf(old).gender, voice: interviewerOf(old).id, eleven: { session: id } });
    } catch {
      /* no voice options saved: nothing to prepare */
    }
    setPhase({ kind: "live", id });
  }
  if (phase.kind === "setup") return <Setup jobParam={params.get("job")} onStart={(id) => setPhase({ kind: "live", id })} onOpen={(id) => setPhase({ kind: "view", id })} />;
  return <Room key={phase.id} id={phase.id} viewOnly={phase.kind === "view"} startInSummary={phase.kind === "summary"} onExit={() => setPhase({ kind: "setup" })} onRestart={(discard) => restart(phase.id, discard)} />;
}

/* ----------------------------------- W1: setup ----------------------------------- */

function Setup({ jobParam, onStart, onOpen }: { jobParam: string | null; onStart: (id: string) => void; onOpen: (id: string) => void }) {
  const L = useL();
  const appLang = useApp((s) => s.lang);
  const tailored = useApp((s) => s.tailored);
  const saved = useJobs((s) => s.saved);
  const find = useJobs((s) => s.find);
  const sessions = useInterviews((s) => s.sessions);
  const remove = useInterviews((s) => s.remove);
  const add = useInterviews((s) => s.add);
  const paramJob = jobParam ? find(jobParam) : undefined;
  const jobs = paramJob && !saved.some((j) => j.id === paramJob.id) ? [paramJob, ...saved] : saved;
  const [jobId, setJobId] = useState<string>(paramJob?.id ?? "");
  const job = jobs.find((j) => j.id === jobId);
  const forJob = tailored.find((t) => job && t.jobTitle === job.title && t.company === job.company);
  const [cvId, setCvId] = useState<string>(forJob?.id ?? "base");
  const [lang, setLang] = useState<"en" | "id">(appLang);
  const [minutes, setMinutes] = useState<5 | 10>(5);
  // The interviewers depend on the session language (EN: Mike / Eryn, ID: Agus / Arunika).
  const [gender, setGender] = useState<Gender>("female");
  const [input, setInput] = useState<"voice" | "type">("type");
  // dictation only where it really works (Chrome, Edge); checked after mount, Type is chosen otherwise
  const [dictOk, setDictOk] = useState(true);
  // ElevenLabs dictation (Scribe): any browser that can record, when the server has it
  const [sttOk, setSttOk] = useState(false);
  const [engine, setEngine] = useState<"browser" | "eleven">("browser");
  useEffect(() => {
    const ok = dictationSupport().ok;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser check after mount
    setDictOk(ok);
    if (!ok) setEngine("eleven");
    fetch("/api/stt")
      .then((r) => r.json())
      .then((d: { available?: boolean }) => {
        const can = !!d.available && scribeSupported();
        setSttOk(can);
        if (!ok && !can) setInput("type");
      })
      .catch(() => !ok && setInput("type"));
  }, []);
  const voiceOk = dictOk || sttOk;
  const [readAloud, setReadAloud] = useState(true);
  const [eleven, setEleven] = useState<{ available: boolean; perSession: number }>({ available: false, perSession: 0 });
  const [useEleven, setUseEleven] = useState(false);
  // the session id is chosen now so the greeting can be voiced (and paid for once) before the room opens
  const sidRef = useRef(newId());
  const [camera, setCamera] = useState<"off" | "asking" | "on" | "denied">("off");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // A5: an AI prep brief for the chosen job (likely topics from the post + CV), built once per job.
  const baseCv = useApp((s) => s.cv);
  const profile = useApp((s) => s.profile);
  const chosenCv = cvId === "base" ? baseCv : (tailored.find((t) => t.id === cvId)?.cv ?? baseCv);
  const prepBody = useMemo(
    () =>
      job && chosenCv
        ? { task: "interview-prep", lang, data: { job: { title: job.title, company: job.company || null, post: job.description.slice(0, 2500) }, cv: redact(cvToPlainText(chosenCv), profile).slice(0, 3000) } }
        : null,
    [job, chosenCv, lang, profile],
  );

  useEffect(() => {
    fetch("/api/tts")
      .then((r) => r.json())
      .then((d) => {
        setEleven({ available: !!d.elevenlabs, perSession: d.perSession ?? 0 });
        // the realistic voice is the default whenever the server has it
        setUseEleven(!!d.elevenlabs);
      })
      .catch(() => {});
    return () => closeMedia(streamRef.current);
  }, []);

  /** The greeting's audio is made while the user sets up (camera permission, Start), so it plays at once. */
  function warmGreeting() {
    if (!(useEleven && eleven.available && readAloud)) return;
    const id = interviewerFor(lang, gender);
    prefetchSpeech(greetingOf(id, lang, minutes), { lang, gender: INTERVIEWERS[id].gender, voice: id, eleven: { session: sidRef.current } });
  }

  async function askDevices() {
    warmGreeting();
    setCamera("asking");
    // Microphone permission is asked now too, so dictation does not interrupt later.
    const s = await openMedia({ video: true, audio: input === "voice" });
    if (!s) return setCamera("denied");
    s.getAudioTracks().forEach((t) => t.stop());
    closeMedia(streamRef.current);
    streamRef.current = s;
    if (videoRef.current) videoRef.current.srcObject = s;
    setCamera("on");
  }

  function start() {
    const settings: InterviewSettings = {
      jobId: job?.id ?? null,
      jobTitle: job?.title ?? "",
      company: job?.company ?? "",
      cvId,
      cvLabel: cvId === "base" ? L("Main CV", "CV utama") : `${tailored.find((t) => t.id === cvId)?.jobTitle ?? ""}`,
      lang,
      minutes,
      interviewer: interviewerFor(lang, gender),
      interviewerName: INTERVIEWERS[interviewerFor(lang, gender)].name,
    };
    const id = sidRef.current;
    warmGreeting();
    add({ ...settings, id, startedAt: new Date().toISOString(), endedAt: null, turns: [], summary: null, summaryMeta: null, scores: null, ttsChars: 0 });
    closeMedia(streamRef.current);
    streamRef.current = null;
    sessionStorage.setItem("iwantwork-interview-options", JSON.stringify({ input, engine: engine === "eleven" && sttOk ? "eleven" : "browser", readAloud, useEleven: useEleven && eleven.available, elevenAvailable: eleven.available, camera: camera === "on" }));
    onStart(id);
  }

  const seg = (on: boolean) => `chip ${on ? "on" : ""}`;
  return (
    <main className="page interview-page" style={{ maxWidth: 1100 }} data-testid="interview-setup">
      <div className="mono-label">{L("step 5", "langkah 5")}</div>
      <h1 className="h1" style={{ fontSize: 40, margin: "10px 0 4px" }}>
        {L("Interview practice", "Latihan wawancara")}
      </h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        {L(
          "A fictional AI interviewer asks about the job and your CV. Every turn is a screen the AI builds from your answer.",
          "Pewawancara AI fiktif bertanya tentang lowongan dan CV-mu. Setiap giliran adalah layar yang disusun AI dari jawabanmu.",
        )}
      </p>
      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) 360px" }}>
        <div className="stack gap-16">
          <section className="card stack gap-12">
            <h2 className="h3">{L("Job", "Lowongan")}</h2>
            <select className="input" value={jobId} onChange={(e) => setJobId(e.target.value)} data-testid="iv-job">
              <option value="">{L("No specific job (general interview)", "Tanpa lowongan (wawancara umum)")}</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} · {j.company || L("company not stated", "perusahaan tidak disebut")}
                </option>
              ))}
            </select>
            {!jobs.length && <p className="small muted">{L("Save jobs on the Jobs page to practise for them.", "Simpan lowongan di halaman Lowongan untuk berlatih khusus.")}</p>}
            <h2 className="h3">{L("CV to use", "CV yang dipakai")}</h2>
            <div className="row gap-8 wrap">
              <button type="button" className={seg(cvId === "base")} onClick={() => setCvId("base")}>
                {L("Main CV", "CV utama")}
              </button>
              {tailored.map((t) => (
                <button key={t.id} type="button" className={seg(cvId === t.id)} onClick={() => setCvId(t.id)}>
                  {L("Tailored", "Khusus")}: {t.jobTitle}
                </button>
              ))}
            </div>
            <div className="row gap-24 wrap">
              <div className="stack gap-8">
                <h2 className="h3">{L("Language", "Bahasa")}</h2>
                <div className="row gap-8">
                  <button type="button" className={seg(lang === "en")} onClick={() => setLang("en")} data-testid="iv-lang-en">
                    English
                  </button>
                  <button type="button" className={seg(lang === "id")} onClick={() => setLang("id")} data-testid="iv-lang-id">
                    Bahasa Indonesia
                  </button>
                </div>
              </div>
              <div className="stack gap-8">
                <h2 className="h3">{L("Length", "Durasi")}</h2>
                <div className="row gap-8">
                  {([5, 10] as const).map((m) => (
                    <button key={m} type="button" className={seg(minutes === m)} onClick={() => setMinutes(m)}>
                      {m} {L("minutes", "menit")}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
          <ProactivePanel
            id="interview-prep"
            followData
            body={prepBody}
            title={["Prep brief", "Bekal wawancara"]}
            question={L("What will they likely ask for this job?", "Apa yang kemungkinan ditanyakan untuk lowongan ini?")}
            actions={{ startInterview: start }}
          />

          <section className="card stack gap-12">
            <h2 className="h3">{L("Interviewer", "Pewawancara")}</h2>
            <div className="row gap-12">
              {(["male", "female"] as const).map((g) => {
                const id = interviewerFor(lang, g);
                return (
                <button key={id} type="button" className={`iv-person ${gender === g ? "on" : ""}`} onClick={() => setGender(g)} data-interviewer={g} data-interviewer-id={id}>
                  <InterviewerAvatar id={id} size={72} />
                  <span className="stack" style={{ textAlign: "left" }}>
                    <strong>{INTERVIEWERS[id].name}</strong>
                    <span className="small muted">{INTERVIEWERS[id].role[appLang]}</span>
                    <span className="iv-fictional">{L("AI interviewer (fictional)", "Pewawancara AI (fiktif)")}</span>
                  </span>
                </button>
                );
              })}
            </div>
          </section>

          <section className="card stack gap-12">
            <h2 className="h3">{L("How you answer", "Cara menjawab")}</h2>
            <div className="row gap-8">
              <button type="button" className={seg(input === "type")} onClick={() => setInput("type")} data-testid="iv-type">
                {L("Type", "Ketik")}
              </button>
              <button type="button" className={seg(input === "voice")} onClick={() => setInput("voice")} disabled={!voiceOk} title={voiceOk ? undefined : L("Voice dictation needs Google Chrome or Microsoft Edge.", "Dikte suara butuh Google Chrome atau Microsoft Edge.")} data-testid="iv-voice">
                {L("Speak (dictation)", "Bicara (dikte)")}
              </button>
              {!sttOk && (
                <span className="small muted" style={{ alignSelf: "center" }} data-testid="iv-voice-browser">
                  {L("Needs Google Chrome or Microsoft Edge.", "Butuh Google Chrome atau Microsoft Edge.")}
                </span>
              )}
            </div>
            {!voiceOk && (
              <p className="notice small" data-testid="iv-voice-unsupported">
                {L("Voice dictation needs Google Chrome or Microsoft Edge. In this browser, use Type.", "Dikte suara butuh Google Chrome atau Microsoft Edge. Di browser ini, pakai Ketik.")}
              </p>
            )}
            {input === "voice" && (
              <div className="stack gap-8" role="radiogroup" aria-label={L("Dictation", "Dikte")} data-testid="iv-engine">
                <label className={`row gap-8 small ${dictOk ? "" : "muted"}`} style={{ alignItems: "flex-start" }} title={dictOk ? undefined : L("Needs Google Chrome or Microsoft Edge.", "Butuh Google Chrome atau Microsoft Edge.")}>
                  <input type="radio" name="engine" checked={engine === "browser"} disabled={!dictOk} onChange={() => setEngine("browser")} data-testid="iv-engine-browser" />
                  <span>
                    <strong>{L("Chrome/Edge dictation (free)", "Dikte Chrome/Edge (gratis)")}</strong>
                    <span className="muted" style={{ display: "block" }}>
                      {dictOk
                        ? L("Uses Chrome's speech recognition, which sends your audio to Google to turn it into text.", "Memakai pengenalan suara Chrome, yang mengirim suaramu ke Google untuk diubah menjadi teks.")
                        : L("Needs Google Chrome or Microsoft Edge.", "Butuh Google Chrome atau Microsoft Edge.")}
                    </span>
                  </span>
                </label>
                {sttOk && (
                  <label className="row gap-8 small" style={{ alignItems: "flex-start" }}>
                    <input type="radio" name="engine" checked={engine === "eleven"} onChange={() => setEngine("eleven")} data-testid="iv-engine-eleven" />
                    <span>
                      <strong>{L("ElevenLabs dictation", "Dikte ElevenLabs")}</strong>
                      <span className="muted" style={{ display: "block" }} data-testid="iv-eleven-privacy">
                        {L("Works in every browser, up to 60 seconds per recording. Your voice is sent to ElevenLabs to turn it into text; it is not stored by iwantwork.", "Jalan di semua browser, maks 60 detik per rekaman. Suaramu dikirim ke ElevenLabs untuk diubah jadi teks, tidak disimpan oleh iwantwork.")}
                      </span>
                    </span>
                  </label>
                )}
                <p className="small muted" style={{ margin: 0 }}>
                  {L("You can correct the text before sending, or switch to typing at any time.", "Teksnya bisa kamu koreksi sebelum dikirim, atau ganti ke mengetik kapan saja.")}
                </p>
              </div>
            )}
            <label className="row gap-8 small">
              <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} data-testid="iv-read-aloud" />
              {L("Read the questions aloud", "Bacakan pertanyaan")}
            </label>
            {eleven.available && readAloud && (
              <label className="row gap-8 small">
                <input type="checkbox" checked={useEleven} onChange={(e) => setUseEleven(e.target.checked)} />
                {L("Realistic voice (ElevenLabs), recommended. Untick for the browser's built-in voice.", "Suara realistis (ElevenLabs), disarankan. Hilangkan centang untuk suara bawaan browser.")}
              </label>
            )}
          </section>
        </div>

        <aside className="stack gap-16">
          <section className="card stack gap-12">
            <h2 className="h3">{L("Camera mirror (optional)", "Cermin kamera (opsional)")}</h2>
            <p className="small muted">
              {L(
                "See yourself while you answer, like in a video interview. Your camera stays on your laptop and is not uploaded or recorded.",
                "Lihat dirimu saat menjawab, seperti wawancara video. Kameramu tetap di laptopmu dan tidak diunggah atau direkam.",
              )}
            </p>
            <video ref={videoRef} autoPlay muted playsInline className="iv-mirror" style={{ display: camera === "on" ? "block" : "none" }} />
            {camera !== "on" && (
              <button type="button" className="btn btn-ghost" onClick={askDevices} disabled={camera === "asking"} data-testid="iv-camera">
                {input === "voice" ? L("Allow camera & microphone", "Izinkan kamera & mikrofon") : L("Allow camera", "Izinkan kamera")}
              </button>
            )}
            {camera === "denied" && <p className="small notice-danger">{L("No access. You can practise without the camera.", "Tidak ada akses. Kamu tetap bisa berlatih tanpa kamera.")}</p>}
          </section>
          <button type="button" className="btn btn-primary" onClick={start} data-testid="iv-start">
            {L("Start interview", "Mulai wawancara")} →
          </button>
          <p className="small muted">{L("Laptop only. Practice history stays in this browser.", "Hanya untuk laptop. Riwayat latihan tersimpan di browser ini.")}</p>
        </aside>
      </div>

      {sessions.length > 0 && (
        <section className="stack gap-8" style={{ marginTop: 32 }} data-testid="iv-history">
          <h2 className="h3">{L("Past practice", "Riwayat latihan")}</h2>
          {sessions.map((s) => (
            <div key={s.id} className="card row gap-12" style={{ padding: "12px 16px", alignItems: "center" }} data-session={s.id}>
              <InterviewerAvatar id={interviewerOf(s).id} name={interviewerOf(s).name} size={36} />
              <div className="grow">
                <div>{s.jobTitle || L("General interview", "Wawancara umum")}</div>
                <div className="small muted">
                  {new Date(s.startedAt).toLocaleString(appLang === "en" ? "en-GB" : "id-ID", { dateStyle: "medium", timeStyle: "short" })} · {s.turns.filter((t) => t.answer).length} {L("answers", "jawaban")} · {s.lang.toUpperCase()} · {interviewerOf(s).name}
                </div>
              </div>
              {s.scores && (
                <span className="mono" title={L("AI practice feedback", "Umpan balik latihan AI")}>
                  {s.scores.overall}/100
                </span>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(s.id)} data-open-session>
                {L("Open", "Buka")}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (confirm(L("Delete this practice session?", "Hapus sesi latihan ini?"))) remove(s.id);
                }}
                data-delete-session
              >
                {L("Delete", "Hapus")}
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}

/* ------------------------------ W2 + W3: the interview room ------------------------------ */

const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.floor(s) % 60)).padStart(2, "0")}`;
const unquote = (s: string) => {
  try {
    return JSON.parse(s) as string;
  } catch {
    return s.slice(1, -1);
  }
};

function Room({ id, viewOnly, startInSummary, onExit, onRestart }: { id: string; viewOnly: boolean; startInSummary: boolean; onExit: () => void; onRestart: (discard: boolean) => void }) {
  const L = useL();
  const router = useRouter();
  const session = useInterviews((s) => s.sessions.find((x) => x.id === id));
  const update = useInterviews((s) => s.update);
  const profile = useApp((s) => s.profile);
  const baseCv = useApp((s) => s.cv);
  const tailored = useApp((s) => s.tailored);
  const setCv = useApp((s) => s.setCv);
  const addUserText = useApp((s) => s.addUserText);
  const find = useJobs((s) => s.find);
  const live = useLiveInterview();
  const tailor = useTailor();
  const turnAi = useAiScreen();
  const summaryAi = useAiScreen(session?.summary ?? "", session?.summaryMeta ?? null);
  const cvAi = useAiScreen();
  const options = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("iwantwork-interview-options") || "{}") as { engine?: "browser" | "eleven"; input?: "voice" | "type"; readAloud?: boolean; useEleven?: boolean; elevenAvailable?: boolean; camera?: boolean };
    } catch {
      return {};
    }
  }, []);
  const [stage, setStage] = useState<"interview" | "summary" | "retry">(viewOnly || startInSummary || session?.summary ? "summary" : "interview");
  const [answer, setAnswer] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [askedAt, setAskedAt] = useState(() => Date.now());
  const [speaking, setSpeaking] = useState(false);
  // How the questions are read: the realistic ElevenLabs voice, the browser's voice, or not at all (text only).
  const [voiceMode, setVoiceMode] = useState<"eleven" | "browser" | "off">(!options.readAloud ? "off" : options.useEleven ? "eleven" : "browser");
  const voiceRef = useRef(voiceMode);
  useEffect(() => {
    voiceRef.current = voiceMode;
  }, [voiceMode]);
  // no browser voice fits the interviewer's language and gender
  const [noVoice, setNoVoice] = useState(false);
  const pendingSpeech = useRef(0);
  const lastSaid = useRef("");
  const spokenTransitions = useRef(new Set<string>());
  const [mode, setMode] = useState<"voice" | "type">(options.input ?? "type");
  // seconds of the current recording (so it is clear the microphone is on)
  const [recSecs, setRecSecs] = useState(0);
  const [retryProgram, setRetryProgram] = useState<string | null>(null);
  const [viewTurn, setViewTurn] = useState<number | null>(null);
  const endsAt = useMemo(() => (session ? new Date(session.startedAt).getTime() + session.minutes * 60000 : 0), [session?.startedAt, session?.minutes]); // eslint-disable-line react-hooks/exhaustive-deps
  const videoRef = useRef<HTMLVideoElement>(null);
  const started = useRef(false);
  const finishing = useRef(false);
  const lang = session?.lang ?? "en";
  const who = useMemo(() => (session ? interviewerOf(session) : { ...INTERVIEWERS["en-female"], id: "en-female" as const }), [session]);
  /** Reads a sentence aloud after the ones already queued (nothing when the voice is off). */
  const talk = useCallback(
    (text: string): Promise<number> => {
      if (!session || voiceRef.current === "off" || !text.trim()) return Promise.resolve(0);
      lastSaid.current = text;
      const o: SpeakOpts = { lang, gender: who.gender, voice: who.id, eleven: voiceRef.current === "eleven" ? { session: session.id } : null, onNoVoice: () => setNoVoice(true) };
      pendingSpeech.current++;
      setSpeaking(true);
      return say(text, o)
        .then((chars) => {
          if (chars) update(session.id, (s) => ({ ...s, ttsChars: s.ttsChars + chars }));
          return chars;
        })
        .finally(() => {
          pendingSpeech.current = Math.max(0, pendingSpeech.current - 1);
          if (!pendingSpeech.current) setSpeaking(false);
        });
    },
    [session, lang, who, update],
  );
  const greeting = useMemo(() => (session ? greetingOf(who.id, lang, session.minutes) : ""), [session, who, lang]);
  /** The AI sometimes calls the candidate by the interviewer's own name: the code puts {nama} there. */
  const fixIv = useCallback((program: string) => fixInterviewerNameInProgram(program, who.name), [who.name]);
  // off-topic answers: the reminder on screen, how many in a row, and why the session ended
  const [reminder, setReminder] = useState("");
  const nudges = useRef(0);
  const [endedWhy, setEndedWhy] = useState<"offtopic" | "limit" | null>(null);
  // a note under the answer box ("answer in full sentences"), nothing was sent
  const [answerNote, setAnswerNote] = useState("");

  // dictated: this answer holds dictated text (reset when it is sent)
  const dictated = useRef(false);
  const dictation = useDictation(lang, (t) => {
    dictated.current = true;
    setAnswer((a) => `${a}${a && !a.endsWith(" ") ? " " : ""}${t}`.slice(0, MAX_ANSWER));
  });
  // ElevenLabs dictation (chosen in the setup, or where the browser's own dictation cannot work)
  const engine: "browser" | "eleven" = options.engine === "eleven" ? "eleven" : "browser";
  const scribe = useScribe(session?.id ?? "none", lang, (t) => {
    dictated.current = true;
    setAnswer((a) => `${a}${a && !a.endsWith(" ") ? " " : ""}${t}`.slice(0, MAX_ANSWER));
  });
  // every recording counts in the session's AI budget
  const scribeLeft = session ? sessionCallLimit(session.minutes) - (session.aiCalls ?? 0) : 0;
  const startScribe = () => {
    if (!session || scribeLeft <= 0) return;
    update(session.id, (x) => ({ ...x, aiCalls: (x.aiCalls ?? 0) + 1 }));
    void scribe.start();
  };
  useEffect(() => {
    if (!dictation.listening) return;
    const t0 = Date.now();
    const zero = setTimeout(() => setRecSecs(0), 0);
    const tick = setInterval(() => setRecSecs(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => {
      clearTimeout(zero);
      clearInterval(tick);
    };
  }, [dictation.listening]);
  const fixAi = useAiScreen();

  const cvId = session?.cvId ?? "base";
  const cv = useMemo(() => (cvId !== "base" ? (tailored.find((t) => t.id === cvId)?.cv ?? baseCv) : baseCv), [cvId, tailored, baseCv]);
  const job = session?.jobId ? find(session.jobId) : undefined;

  const baseBody = useCallback(
    (turns: Turn[]) => ({
      lang,
      job: job ? { title: job.title, company: job.company, description: redact(job.description.slice(0, 3000), profile) } : null,
      cv: cv ? redact(cvToPlainText(cv), profile) : "",
      interviewer: { name: who.name, role: who.role.en },
      history: turns.filter((t) => t.question).map((t) => ({ question: redact(t.question, profile), kind: t.kind, answer: redact(t.answer, profile), dictated: !!t.dictated })),
    }),
    [lang, job, cv, who, profile],
  );

  // The honesty check accepts the user's own words: their CV and what they said in this interview.
  const answersKey = session?.turns.map((t) => t.answer).join("\u0001") ?? "";
  useEffect(() => {
    if (!session) return;
    useTailor.getState().setExtra([cv ? cvToPlainText(cv) : "", ...session.turns.map((t) => t.answer)].filter(Boolean));
    return () => useTailor.getState().setExtra([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the answers change
  }, [answersKey, cv]);

  // live clock
  useEffect(() => {
    if (stage === "summary") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage, viewOnly]);

  // camera mirror (local only); off as soon as the interview ends
  const ended = stage === "summary";
  useEffect(() => {
    if (!options.camera || viewOnly || ended) return;
    let stream: MediaStream | null = null;
    let gone = false;
    const video = videoRef.current;
    void openMedia({ video: true }).then((s) => {
      // the interview ended or the page was left while the camera was opening
      if (gone) return closeMedia(s);
      stream = s;
      if (video && s) video.srcObject = s;
    });
    return () => {
      gone = true;
      closeMedia(stream);
      if (video) video.srcObject = null;
    };
  }, [options.camera, viewOnly, ended]);


  // The AI question cards say what is being asked; Practice again uses the summary button.
  useEffect(() => {
    live.setActive(!viewOnly);
    live.setCurrent(null);
    return () => {
      live.setActive(false);
      live.setCurrent(null);
      live.setPracticeAgain(null);
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per room
  }, []);

  const finishRef = useRef<((reason: "time" | "ended", closingSaid?: boolean) => Promise<void>) | null>(null);
  const runTurn = useCallback(
    async (turns: Turn[], mode: "next" | "retry") => {
      if (!session) return;
      const remainingSec = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      spokenTransitions.current.clear();
      update(session.id, (x) => ({ ...x, aiCalls: (x.aiCalls ?? 0) + 1 }));
      const res = await turnAi.run(
        { task: "interview-turn", mode, remainingSec, ...baseBody(turns) },
        turns.length ? L("Feedback and next question", "Masukan dan pertanyaan berikutnya") : L("Start the interview", "Mulai wawancara"),
      );
      if (!res) return;
      // an off-topic answer: a short reminder, no score and no new question; the same question stays open
      if (mode === "next" && turns.length && isReminder(res.program)) {
        nudges.current++;
        const text = fixIv(reminderText(res.program));
        setReminder(text);
        update(session.id, (x) => ({ ...x, turns: turns.map((t, i) => (i === turns.length - 1 ? { ...t, answer: "", dictated: false } : t)) }));
        void talk(restore(text, profile));
        // three in a row: the session ends politely, with the report of what was answered
        if (nudges.current >= MAX_REMINDERS) {
          setEndedWhy("offtopic");
          void finishRef.current?.("ended");
        }
        return;
      }
      nudges.current = 0;
      setReminder("");
      // the question card may already have said what it asks
      const c = useLiveInterview.getState().current;
      const q = c && !c.closing ? c : null;
      update(session.id, (s) => ({ ...s, turns: [...turns, { program: fixIv(res.program), meta: res.meta, question: q?.question ?? "", kind: q?.kind ?? "behavioral", answer: "", retry: mode === "retry" }] }));
    },
    [session, endsAt, turnAi, baseBody, update, L, fixIv, talk, profile],
  );

  const finish = useCallback(
    async (reason: "time" | "ended", closingSaid = false) => {
      if (!session || finishing.current) return;
      finishing.current = true;
      dictation.cancel();
      scribe.cancel();
      stopAllMedia();
      stopSpeaking();
      // keep an answer that was typed but not sent yet
      let turns = session.turns;
      const last = turns[turns.length - 1];
      if (answer.trim() && last && last.question && !last.answer) {
        turns = [...turns.slice(0, -1), { ...last, answer: answer.trim(), dictated: dictated.current }];
        setAnswer("");
      }
      turns = turns.filter((t) => t.question && t.answer.trim());
      const wasDictated = dictated.current;
      update(session.id, (s) => ({ ...s, turns: s.turns.map((t, i) => (i === s.turns.length - 1 && t.question && !t.answer && answer.trim() ? { ...t, answer: answer.trim(), dictated: wasDictated } : t)), endedAt: new Date().toISOString() }));
      setStage("summary");
      if (!turns.length) return;
      // every answer needs a score: the last one has no feedback card yet unless the time-up turn made one
      const stored = useInterviews.getState().sessions.find((x) => x.id === session.id)?.turns ?? turns;
      const lastUnscored = !allScored(stored);
      const ask = () => summaryAi.run({ task: "interview-summary", reason, lastUnscored, ...baseBody(turns) }, L("Interview summary", "Ringkasan wawancara"));
      let res = await ask();
      // the AI left the last answer's card out: ask once more
      if (res && lastUnscored && !reportCards(res.program).length) res = (await ask()) ?? res;
      if (res) res = { ...res, program: fixIv(res.program) };
      if (res) {
        // the overall scores are the mean of the per-answer scores, so they agree with the weakest answer
        const fresh = useInterviews.getState().sessions.find((x) => x.id === session.id)?.turns ?? turns;
        update(session.id, (s) => ({ ...s, summary: res.program, summaryMeta: res.meta, scores: sessionScores(fresh, res.program) ?? scoresOf(res.program) }));
        // only the goodbye that is on the screen is said (what was playing or queued was stopped above)
        const bye = res.program.match(/InterviewTransition\(\s*("(?:[^"\\]|\\.)*")\s*,\s*true\s*\)/);
        if (bye && !closingSaid) void talk(restore(unquote(bye[1]), profile));
      }
    },
    [session, answer, dictation, scribe, update, summaryAi, baseBody, L, talk, profile, fixIv],
  );
  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  // first question
  useEffect(() => {
    if (viewOnly || started.current || !session || session.turns.length || stage !== "interview") return;
    // A timer so React's dev double-mount cancels the first one; the flag is set when it runs.
    const t = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      void runTurn([], "next");
    }, 0);
    return () => clearTimeout(t);
  }, [viewOnly, session, stage, runTurn]);

  // when a question card has rendered: remember it, read it aloud, start the answer timer
  const current = live.current;
  useEffect(() => {
    if (!current || !session || (viewOnly && stage !== "retry")) return;
    // the interview is over (End pressed or time up): nothing more is asked or read aloud
    if (stage === "summary" || (finishing.current && stage === "interview")) return;
    const lastTurn = useInterviews.getState().sessions.find((x) => x.id === session.id)?.turns.at(-1);
    if (stage === "interview" && lastTurn && !lastTurn.question && !lastTurn.answer && !turnAi.streaming && !current.closing) {
      update(session.id, (s) => ({ ...s, turns: s.turns.map((t, i) => (i === s.turns.length - 1 ? { ...t, question: current.question, kind: current.kind } : t)) }));
    }
    setAskedAt(Date.now());
    const program = stage === "retry" ? (retryProgram ?? "") : (lastTurn?.program ?? "");
    // the sentences before the question: those already voiced while the screen streamed are skipped
    const said = [...program.matchAll(/InterviewTransition\(\s*("(?:[^"\\]|\\.)*")/g)].map((m) => restore(unquote(m[1]), profile)).filter((t) => !spokenTransitions.current.has(t));
    if (current.closing && stage === "interview") {
      // the AI closed the interview (time up): read the goodbye, then the summary
      void (async () => {
        await talk(said.join(" "));
        void finish("time", true);
      })();
      return;
    }
    if (voiceRef.current === "off") return;
    void talk([...said, restore(current.question, profile)].filter(Boolean).join(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per question
  }, [current]);

  // The greeting is fixed text, so its audio was made while the user set up: it plays the moment the
  // room opens, while the AI is still writing the first question.
  const greeted = useRef(false);
  useEffect(() => {
    if (viewOnly || greeted.current || !session || session.turns.length > 1 || stage !== "interview") return;
    const t = setTimeout(() => {
      if (greeted.current) return;
      greeted.current = true;
      void talk(greeting);
    }, 0);
    return () => clearTimeout(t);
  }, [viewOnly, session, stage, talk, greeting]);

  // While the screen streams, a finished sentence before the question is voiced at once (the audio
  // is fetched in parallel); the question follows when its card is complete.
  useEffect(() => {
    if (stage !== "interview" || viewOnly || !turnAi.streaming || voiceRef.current === "off") return;
    for (const m of fixIv(turnAi.program).matchAll(/InterviewTransition\(\s*("(?:[^"\\]|\\.)*")\s*(?:,\s*(true|false)\s*)?\)/g)) {
      if (m[2] === "true") continue;
      const text = restore(unquote(m[1]), profile);
      if (spokenTransitions.current.has(text)) continue;
      spokenTransitions.current.add(text);
      void talk(text);
    }
  }, [turnAi.program, turnAi.streaming, stage, viewOnly, talk, profile, fixIv]);

  // The weakest answer is chosen by code (lowest average of its three scores), not by the AI.
  const summaryProgram = summaryAi.program || session?.summary || "";
  const turnsKey = session?.turns.map((t) => `${t.answer}\u0001${t.program.length}`).join("\u0002") + `\u0003${summaryProgram.length}`;
  useEffect(() => {
    live.setWeakest(session ? weakestAnswer(session.turns, summaryProgram) : null, session ? sessionScores(session.turns, summaryProgram) : null);
    return () => live.setWeakest(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the turns change
  }, [turnsKey]);

  // The browser has no voice for this interviewer: choose the realistic voice or text.
  function useRealisticVoice() {
    voiceRef.current = "eleven";
    setVoiceMode("eleven");
    setNoVoice(false);
    void talk(lastSaid.current);
  }
  function continueWithoutVoice() {
    stopSpeaking();
    voiceRef.current = "off";
    setVoiceMode("off");
    setNoVoice(false);
  }

  const remaining = Math.round((endsAt - now) / 1000);
  // time is up: close politely (after the AI finishes what it is writing)
  useEffect(() => {
    if (!(stage === "interview" && !viewOnly && remaining <= 0 && !turnAi.streaming && session?.turns.length)) return;
    const t = setTimeout(() => void finish("time"), 0);
    return () => clearTimeout(t);
  }, [remaining, stage, viewOnly, turnAi.streaming, session?.turns.length, finish]);

  async function send() {
    if (!session || !answer.trim() || turnAi.streaming) return;
    // checked here, without the AI: a real answer of a few words, not random keys
    const problem = answerProblem(answer);
    if (problem !== "ok") {
      setAnswerNote(answerProblemText(problem, L));
      return;
    }
    setAnswerNote("");
    setReminder("");
    // the session's AI budget: at the limit the interview ends with the report of what was answered
    if (stage !== "retry" && (session.aiCalls ?? 0) >= sessionCallLimit(session.minutes)) {
      setEndedWhy("limit");
      await finish("ended");
      return;
    }
    dictation.stop();
    scribe.cancel();
    stopSpeaking();
    const text = answer.trim();
    const wasDictated = dictated.current;
    dictated.current = false;
    fixAi.reset();
    setAnswer("");
    if (stage === "retry") {
      const q = live.current?.question ?? "";
      const earlier = session.turns.filter((t) => t.question === q);
      const turns: Turn[] = [...earlier, { program: retryProgram ?? "", meta: null, question: q, kind: live.current?.kind ?? "behavioral", answer: text, retry: true, dictated: wasDictated }];
      live.setCurrent(null);
      update(session.id, (x) => ({ ...x, aiCalls: (x.aiCalls ?? 0) + 1 }));
      const res = await turnAi.run({ task: "interview-turn", mode: "retry", remainingSec: 600, ...baseBody(turns) }, L("Feedback on my new answer", "Masukan untuk jawaban baruku"));
      if (res) update(session.id, (s) => ({ ...s, turns: [...s.turns, { program: fixIv(res.program), meta: res.meta, question: q, kind: "behavioral", answer: text, retry: true, dictated: wasDictated }] }));
      return;
    }
    const turns = session.turns.map((t, i) => (i === session.turns.length - 1 ? { ...t, answer: text, dictated: wasDictated } : t));
    update(session.id, (s) => ({ ...s, turns }));
    live.setCurrent(null);
    await runTurn(turns, "next");
  }

  // Practice again (from the summary): ask the weakest question again, without an AI call.
  useEffect(() => {
    if (viewOnly && !session?.summary) return;
    live.setPracticeAgain((question: string) => {
      live.setActive(true);
      live.setCurrent(null);
      setRetryProgram(`root = Col([InterviewQuestionCard(${JSON.stringify(question)}, "behavioral", 90, "", ${JSON.stringify(L("Practice again — your weakest answer", "Latih lagi — jawaban terlemahmu"))})])`);
      turnAi.reset();
      setStage("retry");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set once
  }, [session?.summary]);

  // Buttons in the summary screen
  async function onSummaryAction(e: ActionEvent) {
    if (e.type === "open_url") {
      const url = String((e.params as { url?: string })?.url ?? "");
      if (/^https?:\/\//.test(url)) window.open(url, "_blank", "noopener");
      return;
    }
    const msg = String((e.params as { context?: string })?.context ?? e.humanFriendlyMessage ?? "");
    if (/ADD_EXAMPLE_TO_CV/.test(msg) || /add this example|contoh ini ke cv/i.test(msg)) {
      if (!session || !baseCv) return;
      const answered = session.turns.filter((t) => t.answer.trim());
      tailor.start(`interview:${session.id}`, baseCv);
      await cvAi.run(
        {
          task: "interview-cv",
          ...baseBody(answered),
          experiences: baseCv.experiences.map((x) => redact([x.role, x.organization].filter(Boolean).join(" — "), profile)),
          activities: baseCv.extras.filter((x) => x.kind !== "other").flatMap((x) => x.items).map((i) => redact(i, profile)),
        },
        L("Add an example from my interview to my CV", "Tambahkan contoh dari wawancaraku ke CV"),
      );
      return;
    }
    if (msg) useAsk.getState().show(msg);
  }

  function saveToCv() {
    if (!tailor.cv || !session) return;
    setCv(tailor.cv);
    // the answers are the user's own words: they become sources for the honesty check
    for (const t of session.turns) if (t.answer.trim()) addUserText(t.answer.trim());
    tailor.start(`interview:${session.id}:saved:${Date.now()}`, tailor.cv);
  }

  // Fix A: when the user stops speaking, the AI looks for misheard words (one call per dictation).
  // The answer only changes when the user applies the fixes they ticked.
  const wasListening = useRef(false);
  useEffect(() => {
    const stopped = wasListening.current && !dictation.listening;
    wasListening.current = dictation.listening;
    if (!stopped || !dictated.current || !session || !live.current || live.current.closing || turnAi.streaming || answer.trim().split(/\s+/).length < 3) return;
    // the check is one more AI call: not past the session's budget
    if ((session.aiCalls ?? 0) >= sessionCallLimit(session.minutes)) return;
    update(session.id, (x) => ({ ...x, aiCalls: (x.aiCalls ?? 0) + 1 }));
    void fixAi.run(
      {
        task: "dictation-fix",
        lang,
        answer: redact(answer.trim(), profile),
        question: redact(live.current?.question ?? "", profile),
        cv: cv ? redact(cvToPlainText(cv), profile) : "",
        job: job ? redact(`${job.title}\n${job.description.slice(0, 2500)}`, profile) : "",
      },
      L("Check my dictated answer", "Periksa jawaban dikteku"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when dictation stops
  }, [dictation.listening]);
  const fixSources = useMemo(() => [cv ? cvToPlainText(cv) : "", job ? `${job.title}\n${job.description}` : "", live.current?.question ?? ""], [cv, job, live]);

  if (!session)
    return (
      <main className="page">
        <p>{L("This session was deleted.", "Sesi ini sudah dihapus.")}</p>
        <button type="button" className="btn btn-ghost" onClick={onExit}>
          ← {L("Back", "Kembali")}
        </button>
      </main>
    );

  const lastTurn = session.turns[session.turns.length - 1];
  const shownTurn = viewTurn !== null ? session.turns[viewTurn] : lastTurn;
  const answerSecs = Math.round((now - askedAt) / 1000);
  const canAnswer = !!live.current && !live.current.closing && !turnAi.streaming && (stage === "retry" || (stage === "interview" && !!lastTurn?.question && !lastTurn.answer));

  const answered = session.turns.filter((t) => t.answer.trim());

  return (
    <main className="page interview-room" style={{ maxWidth: 1280 }} data-testid="interview-room" data-stage={stage}>
      <div className="iv-grid">
        <aside className="iv-side stack gap-12">
          <div className="iv-person on" style={{ cursor: "default" }}>
            <InterviewerAvatar id={who.id} name={who.name} size={88} speaking={speaking} />
            <span className="stack">
              <strong>{who.name}</strong>
              <span className="small muted">{who.role[lang]}</span>
              <span className="iv-fictional">{L("AI interviewer (fictional)", "Pewawancara AI (fiktif)")}</span>
            </span>
          </div>
          <div className="small muted">
            {session.jobTitle ? `${session.jobTitle}${session.company ? " · " + session.company : ""}` : L("General interview", "Wawancara umum")}
            <br />
            CV: {session.cvLabel} · {session.lang.toUpperCase()} · {session.minutes} {L("min", "mnt")}
          </div>
          {stage !== "summary" && !viewOnly && (
            <div className="iv-timers">
              <div data-testid="iv-total">
                <span className="small muted">{L("Interview time left", "Sisa waktu wawancara")}</span>
                <strong className={remaining < 60 ? "warn" : ""}>{stage === "retry" ? "—" : mmss(remaining)}</strong>
              </div>
              <div data-testid="iv-answer-timer">
                <span className="small muted">{L("This answer", "Jawaban ini")}</span>
                <strong className={live.current && answerSecs > live.current.seconds ? "warn" : ""}>
                  {live.current ? `${mmss(answerSecs)} / ${mmss(live.current.seconds)}` : "—"}
                </strong>
              </div>
            </div>
          )}
          {options.camera && !viewOnly && stage !== "summary" && <video ref={videoRef} autoPlay muted playsInline className="iv-mirror" />}
          {options.camera && !viewOnly && stage !== "summary" && <p className="small muted">{L("Mirror only: not uploaded or recorded.", "Hanya cermin: tidak diunggah atau direkam.")}</p>}
          {stage === "interview" && !viewOnly && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void finish("ended")} disabled={!answered.length && !answer.trim()} data-testid="iv-end">
              {L("End interview and get my report", "Akhiri wawancara dan lihat rapor")}
            </button>
          )}
          {(stage === "interview" || stage === "retry") && !viewOnly && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (!window.confirm(L("Start over? The answers of this session are not saved.", "Mulai ulang? Jawaban sesi ini tidak disimpan."))) return;
                // sound and the microphone stop first
                stopSpeaking();
                dictation.cancel();
                scribe.cancel();
                onRestart(true);
              }}
              data-testid="iv-restart"
            >
              ↻ {L("Start over", "Ulangi dari awal")}
            </button>
          )}
          {stage === "retry" && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStage("summary")} data-testid="iv-back-summary">
              ← {L("Back to the summary", "Kembali ke ringkasan")}
            </button>
          )}
          <button type="button" className="link-btn small" onClick={onExit} style={{ textAlign: "left" }}>
            ← {L("All practice sessions", "Semua sesi latihan")}
          </button>
        </aside>

        <section className="stack gap-16">
          {noVoice && voiceMode !== "off" && (
            <div className="card notice stack gap-8" data-testid="iv-novoice">
              <strong>{L(`The browser voice for ${who.name} is not available on this device.`, `Suara browser untuk ${who.name} tidak tersedia di perangkat ini.`)}</strong>
              <span className="small">
                {L(
                  `Your browser has no ${lang === "en" ? "English" : "Indonesian"} ${who.gender === "male" ? "male" : "female"} voice, and another voice would not fit ${who.name}.`,
                  `Browsermu tidak punya suara bahasa ${lang === "en" ? "Inggris" : "Indonesia"} ${who.gender === "male" ? "laki-laki" : "perempuan"}, dan suara lain tidak cocok untuk ${who.name}.`,
                )}
              </span>
              <div className="row gap-8 wrap">
                {options.elevenAvailable && voiceMode === "browser" && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={useRealisticVoice} data-testid="iv-use-eleven">
                    {L("Use the realistic voice (ElevenLabs)", "Pakai suara realistis (ElevenLabs)")}
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={continueWithoutVoice} data-testid="iv-no-voice">
                  {L("Continue without voice (text)", "Lanjut tanpa suara (teks)")}
                </button>
              </div>
            </div>
          )}
          {stage === "interview" && !viewOnly && session.turns.length <= 1 && greeting && (
            <div className="small" style={{ background: "#f4f5f7", borderRadius: 12, padding: "10px 14px" }} data-testid="iv-greeting">
              <strong>{who.name}:</strong> {greeting}
            </div>
          )}
          {stage === "interview" && !viewOnly && !live.current && (
            <div className="small muted row gap-8" style={{ alignItems: "center" }} role="status" data-testid="iv-preparing">
              {L(`${who.name} is getting ready…`, `${who.name} bersiap…`)}
              <span aria-hidden className="iv-dots">
                <i />
                <i />
                <i />
              </span>
            </div>
          )}
          {stage === "interview" && (
            <>
              {session.turns.length > 1 && (
                <div className="row gap-8 small muted wrap">
                  {L("Turns", "Giliran")}:
                  {session.turns.map((t, i) => (
                    <button key={i} type="button" className={`chip ${(viewTurn ?? session.turns.length - 1) === i ? "on" : ""}`} onClick={() => setViewTurn(i === session.turns.length - 1 ? null : i)}>
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
              <AiScreenView
                program={fixIv(viewTurn !== null ? (shownTurn?.program ?? "") : turnAi.streaming || !lastTurn ? turnAi.program : lastTurn.program)}
                streaming={viewTurn === null && turnAi.streaming}
                error={turnAi.error}
                meta={viewTurn !== null ? (shownTurn?.meta ?? null) : turnAi.streaming || !lastTurn ? turnAi.meta : lastTurn.meta}
                testid="iv-screen"
              />
            </>
          )}
          {stage === "retry" && (
            <>
              <AiScreenView program={fixIv(turnAi.streaming || turnAi.program ? turnAi.program : (retryProgram ?? ""))} streaming={turnAi.streaming} error={turnAi.error} meta={turnAi.program ? turnAi.meta : null} testid="iv-screen" />
              {turnAi.program && !turnAi.streaming && <AiScreenView program={retryProgram ?? ""} streaming={false} meta={null} />}
            </>
          )}

          {(stage === "retry" || (stage === "interview" && !viewOnly)) && viewTurn === null && (
            <div className="card stack gap-8 iv-answer" data-testid="iv-answer-box">
              <div className="row gap-8" style={{ alignItems: "center" }}>
                <strong className="grow">{L("Your answer", "Jawabanmu")}</strong>
                <button type="button" className={`chip ${mode === "type" ? "on" : ""}`} onClick={() => (dictation.stop(), scribe.cancel(), setMode("type"))}>
                  {L("Type", "Ketik")}
                </button>
                {(dictation.supported || engine === "eleven") && (
                  <button type="button" className={`chip ${mode === "voice" ? "on" : ""}`} onClick={() => setMode("voice")}>
                    {L("Speak", "Bicara")}
                  </button>
                )}
              </div>
              {mode === "voice" && engine === "eleven" && (
                <div className="stack gap-8" data-testid="iv-scribe">
                  <p className="small muted" style={{ margin: 0 }} data-testid="iv-dictation-steps">
                    {L(`1. Click Start speaking. 2. Speak (up to ${SCRIBE_MAX_SECONDS} seconds). 3. Click Done speaking. The text appears in the box: check it, then click Send answer.`, `1. Klik Mulai bicara. 2. Bicaralah (maks ${SCRIBE_MAX_SECONDS} detik). 3. Klik Selesai bicara. Teksnya muncul di kotak: cek, lalu klik Kirim jawaban.`)}
                  </p>
                  <div className="row gap-8 small" style={{ alignItems: "center" }}>
                    <button type="button" className={`btn btn-sm ${scribe.recording ? "btn-rec" : "btn-ghost"}`} onClick={() => (scribe.recording ? scribe.stop() : startScribe())} disabled={!canAnswer || scribe.busy || (!scribe.recording && scribeLeft <= 0)} data-testid="iv-mic" data-listening={scribe.recording ? "1" : "0"}>
                      {scribe.recording ? L("■ Done speaking", "■ Selesai bicara") : L("🎙 Start speaking", "🎙 Mulai bicara")}
                    </button>
                    {scribe.recording && (
                      <span className="rec-indicator" role="status" data-testid="iv-recording">
                        <span className="rec-dot" aria-hidden />
                        {L("Recording", "Merekam")} <span className="mono" data-testid="iv-rec-secs">{mmss(scribe.secs)}</span> · {L("left", "sisa")} <span className="mono" data-testid="iv-rec-left">{mmss(scribe.left)}</span>
                      </span>
                    )}
                    {scribe.busy && (
                      <span className="muted" role="status" data-testid="iv-scribe-busy">
                        {L("Turning your voice into text…", "Mengubah suaramu jadi teks…")}
                      </span>
                    )}
                    {!scribe.recording && !scribe.busy && <span className="muted">{L("Your voice is sent to ElevenLabs to turn it into text; it is not stored by iwantwork.", "Suaramu dikirim ke ElevenLabs untuk diubah jadi teks, tidak disimpan oleh iwantwork.")}</span>}
                  </div>
                  {scribeLeft <= 0 && !scribe.recording && (
                    <p className="small notice" data-testid="iv-scribe-limit">
                      {L("This session has used its AI budget, so voice dictation is off now. Please type your answer.", "Sesi ini sudah memakai jatah AI-nya, jadi dikte suara mati sekarang. Silakan ketik jawabanmu.")}
                    </p>
                  )}
                  {scribe.error && <p className="small notice-danger" data-testid="iv-scribe-error">{scribe.error.message}</p>}
                </div>
              )}
              {mode === "voice" && engine === "browser" && (
                <div className="stack gap-8">
                  <p className="small muted" style={{ margin: 0 }} data-testid="iv-dictation-steps">
                    {L("1. Click Start speaking. 2. Speak. 3. Click Done speaking when your answer is finished. Then check the text and click Send answer.", "1. Klik Mulai bicara. 2. Bicaralah. 3. Klik Selesai bicara saat jawabanmu selesai. Lalu cek teksnya dan klik Kirim jawaban.")}
                  </p>
                  <div className="row gap-8 small" style={{ alignItems: "center" }}>
                    <button type="button" className={`btn btn-sm ${dictation.listening ? "btn-rec" : "btn-ghost"}`} onClick={() => (dictation.listening ? dictation.stop() : dictation.start())} disabled={!canAnswer} data-testid="iv-mic" data-listening={dictation.listening ? "1" : "0"}>
                      {dictation.listening ? L("■ Done speaking", "■ Selesai bicara") : L("🎙 Start speaking", "🎙 Mulai bicara")}
                    </button>
                    {dictation.listening && (
                      <span className="rec-indicator" role="status" data-testid="iv-recording">
                        <span className="rec-dot" aria-hidden />
                        {L("Recording", "Merekam")} <span className="mono" data-testid="iv-rec-secs">{mmss(recSecs)}</span>
                      </span>
                    )}
                    <span className="muted">{L("Audio goes to Google for speech-to-text. Correct the text below before sending.", "Suara dikirim ke Google untuk diubah jadi teks. Koreksi teks di bawah sebelum dikirim.")}</span>
                  </div>
                </div>
              )}
              {dictation.silent && !dictation.listening && !dictation.error && mode === "voice" && <p className="small notice" data-testid="iv-dictation-silent">{DICTATION_SILENT(L)}</p>}
              {dictation.error && <p className="small notice-danger" data-testid="iv-dictation-error">{dictationErrorText(dictation.error, L)}</p>}
              <textarea
                className="input"
                rows={5}
                value={answer + (dictation.interim ? (answer ? " " : "") + dictation.interim : "")}
                onChange={(e) => (setAnswer(e.target.value.slice(0, MAX_ANSWER)), setAnswerNote(""))}
                placeholder={canAnswer ? L("Answer as you would in the real interview…", "Jawab seperti di wawancara sungguhan…") : L("Wait for the question…", "Tunggu pertanyaannya…")}
                disabled={!canAnswer}
                data-testid="iv-answer"
                maxLength={MAX_ANSWER}
              />
              <div className="row gap-8 small" style={{ justifyContent: "space-between" }}>
                <span className={answerNote ? "notice-danger" : "muted"} role="status" data-testid="iv-answer-note">
                  {answerNote}
                </span>
                <span className={answer.length >= MAX_ANSWER - 100 ? "mono warn" : "mono muted"} data-testid="iv-count">
                  {answer.length}/{MAX_ANSWER}
                </span>
              </div>
              {reminder && (
                <div className="notice notice-warn small" data-testid="iv-reminder">
                  {restore(reminder, profile)}
                </div>
              )}
              {(fixAi.program || fixAi.streaming) && !dictation.listening && (
                <DictationContext.Provider value={{ answer, sources: fixSources, apply: (fixes) => (setAnswer((a) => applyFixes(a, fixes)), fixAi.reset()), dismiss: () => fixAi.reset() }}>
                  <AiScreenView program={fixAi.program} streaming={fixAi.streaming} error={fixAi.error} meta={fixAi.meta} testid="iv-dictation-review" />
                </DictationContext.Provider>
              )}
              <div className="row gap-8" style={{ alignItems: "center" }}>
                <span className="small muted grow">{L("Tip: situation → what you did → result.", "Tips: situasi → yang kamu lakukan → hasilnya.")}</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void send()} disabled={!canAnswer || !answer.trim()} data-testid="iv-send">
                  {L("Send answer", "Kirim jawaban")}
                </button>
              </div>
            </div>
          )}

          {stage === "summary" && (
            <div className="iv-report-in stack gap-16" data-testid="iv-report">
              {endedWhy && (
                <div className="notice notice-warn small" data-testid="iv-ended-why" data-why={endedWhy}>
                  {endedWhy === "offtopic"
                    ? L("The interview ended politely because three answers in a row were off-topic. Here is the report of what you answered.", "Wawancara diakhiri dengan sopan karena tiga jawaban berturut-turut di luar topik. Ini rapor dari yang sudah kamu jawab.")
                    : L("This session reached its limit of AI calls, so the interview ended here. Here is your report.", "Sesi ini mencapai batas panggilan AI, jadi wawancara berakhir di sini. Ini rapormu.")}
                </div>
              )}
              {!viewOnly && (
                <div className="row gap-8" style={{ alignItems: "center" }}>
                  <button type="button" className="btn btn-primary" onClick={() => onRestart(false)} data-testid="iv-repeat">
                    ↻ {L("Repeat the interview", "Ulangi wawancara")}
                  </button>
                  <span className="small muted">{L("Same settings, new questions.", "Pengaturan sama, pertanyaan baru.")}</span>
                </div>
              )}
              <AiScreenView program={fixIv(summaryAi.program || session.summary || "")} streaming={summaryAi.streaming} error={summaryAi.error} meta={summaryAi.meta ?? session.summaryMeta} onAction={(e) => void onSummaryAction(e)} testid="iv-summary" />
              {!summaryAi.streaming && !session.summary && !summaryAi.program && !answered.length && (
                <p className="muted">{L("No answers were given, so there is no report.", "Belum ada jawaban, jadi tidak ada rapor.")}</p>
              )}
              {(cvAi.program || cvAi.streaming) && (
                <AiScreenView program={cvAi.program} streaming={cvAi.streaming} error={cvAi.error} meta={cvAi.meta} testid="iv-cv-suggestions" />
              )}
              {tailor.jobId === `interview:${session.id}` && tailor.added.length > 0 && (
                <div className="card stack gap-8" data-testid="iv-cv-changes">
                  <strong>{L("Changes for your main CV", "Perubahan untuk CV utamamu")}</strong>
                  {tailor.added.map((a) => (
                    <div key={a.id} className="row gap-8 small">
                      <span className="grow">{a.text}</span>
                      <button type="button" className="icon-btn" aria-label="×" onClick={() => tailor.remove(a.id)}>
                        ×
                      </button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-primary btn-sm" onClick={saveToCv} data-testid="iv-save-cv">
                    {L("Save to my CV", "Simpan ke CV-ku")}
                  </button>
                </div>
              )}
              {answered.length > 0 && (
                <details className="card" data-testid="iv-transcript">
                  <summary>{L("Transcript and feedback per answer", "Transkrip dan masukan per jawaban")}</summary>
                  <div className="stack gap-12" style={{ marginTop: 12 }}>
                    {session.turns.map((t, i) => (
                      <div key={i} className="stack gap-8">
                        <AiScreenView program={t.program} streaming={false} meta={t.meta} />
                        {t.answer && (
                          <div className="small" style={{ background: "#f4f5f7", borderRadius: 12, padding: 12 }}>
                            <strong>{L("You", "Kamu")}:</strong> {t.answer}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
              <div className="row gap-8">
                <button type="button" className="btn btn-ghost" onClick={() => router.push(`/interview?new=${Date.now()}${session.jobId ? `&job=${session.jobId}` : ""}`)}>
                  {L("Practise again with new questions", "Latihan lagi dengan pertanyaan baru")}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
