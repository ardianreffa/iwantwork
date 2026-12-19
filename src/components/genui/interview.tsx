"use client";

/**
 * Interview components the AI composes into each interview turn and the final summary.
 * The question cards tell the interview page what is being asked (for the voice and the timer);
 * the page itself owns the answer box, so the AI never writes the user's answer.
 */
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useEffect, useState } from "react";
import { z } from "zod";

import { type QuestionKind, STRONG, useLiveInterview } from "@/lib/interview-store";
import { useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

const BLUE = "#298dff";

function useL() {
  const lang = useApp((s) => s.lang);
  return (en: string, id: string) => (lang === "en" ? en : id);
}

const KIND_LABEL: Record<QuestionKind, [string, string]> = {
  behavioral: ["Behavioural", "Perilaku"],
  technical: ["Technical", "Teknis"],
  motivation: ["Motivation", "Motivasi"],
  followup: ["Follow-up", "Pertanyaan lanjutan"],
  case: ["Case study", "Studi kasus"],
};

const secs = (v: unknown, d = 90) => Math.max(20, Math.min(300, Math.round(Number(v) || d)));

/** Tells the page which question is on screen, once the AI has finished writing it. */
function useRegister(question: string, kind: QuestionKind, seconds: number, closing = false) {
  const streaming = useIsStreaming();
  const active = useLiveInterview((s) => s.active);
  const setCurrent = useLiveInterview((s) => s.setCurrent);
  useEffect(() => {
    if (!streaming && active && (question || closing)) setCurrent({ question, kind, seconds, closing });
  }, [streaming, active, question, kind, seconds, closing, setCurrent]);
}

function Hint({ hint }: { hint?: string }) {
  const L = useL();
  const [open, setOpen] = useState(false);
  if (!hint) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        data-hint-toggle
        style={{ background: "none", border: 0, padding: 0, color: BLUE, fontSize: 13, cursor: "pointer", font: "inherit" }}
      >
        {open ? L("Hide hint", "Sembunyikan petunjuk") : L("Hint", "Petunjuk")}
      </button>
      {open && <div style={{ ...muted, marginTop: 6, fontSize: 14 }} data-hint>{hint}</div>}
    </div>
  );
}

function QuestionShell(props: { kind: QuestionKind; question: string; seconds: number; basedOn?: string; hint?: string; children?: React.ReactNode; component: string }) {
  const L = useL();
  const [en, id] = KIND_LABEL[props.kind];
  return (
    <div style={{ ...card, borderColor: BLUE, boxShadow: "0 0 0 3px rgba(41,141,255,.12)" }} data-component={props.component} data-question-card data-kind={props.kind}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, textTransform: "lowercase", color: BLUE, border: `1px solid ${BLUE}`, borderRadius: 99, padding: "2px 8px" }}>
          {L(en, id)}
        </span>
        <span style={{ ...muted, fontSize: 12 }}>
          {L("Suggested answer time", "Waktu jawab yang disarankan")}: {Math.round(props.seconds / 6) / 10} {L("min", "menit")}
        </span>
      </div>
      {props.children}
      <div style={{ fontSize: 21, lineHeight: 1.4, letterSpacing: "-0.02em", fontWeight: 500 }} data-question>
        {props.question}
      </div>
      {props.basedOn ? (
        <div style={{ ...muted, fontSize: 12, marginTop: 10 }} data-based-on>
          {L("Based on", "Berdasarkan")}: {props.basedOn}
        </div>
      ) : null}
      <Hint hint={props.hint} />
    </div>
  );
}

export const InterviewQuestionCard = defineComponent({
  name: "InterviewQuestionCard",
  description:
    "The interviewer's next question. kind: behavioral | technical | motivation. seconds: suggested answer time (60-180). hint: one short tip, hidden until the user asks. basedOn: the part of the vacancy or CV the question comes from (short quote or paraphrase, e.g. 'job post: handle customer complaints' or 'CV: internship at the bank').",
  props: z.object({
    question: z.string(),
    kind: z.enum(["behavioral", "technical", "motivation"]),
    seconds: z.number(),
    hint: z.string(),
    basedOn: z.string(),
  }),
  component: ({ props }) => <QuestionCardView {...props} />,
});

function QuestionCardView(props: { question: string; kind: "behavioral" | "technical" | "motivation"; seconds: number; hint: string; basedOn: string }) {
  const kind = (KIND_LABEL[props.kind] ? props.kind : "behavioral") as QuestionKind;
  useRegister(String(props.question ?? ""), kind, secs(props.seconds));
  return <QuestionShell component="InterviewQuestionCard" kind={kind} question={String(props.question ?? "")} seconds={secs(props.seconds)} basedOn={props.basedOn} hint={props.hint} />;
}

export const FollowUpCard = defineComponent({
  name: "FollowUpCard",
  description:
    "A follow-up when the last answer was vague, had no concrete example, or did not answer the question. FIRST argument reason: one kind sentence on what was missing (e.g. 'You described yourself but gave no example.'). SECOND argument question: the actual question, ending with '?', asking for the missing part (a concrete situation, what YOU did, the result). seconds: 45-120.",
  props: z.object({ reason: z.string(), question: z.string(), seconds: z.number(), hint: z.string().optional() }),
  component: ({ props }) => <FollowUpView {...props} />,
});

function FollowUpView(props: { question: string; reason: string; seconds: number; hint?: string }) {
  useRegister(String(props.question ?? ""), "followup", secs(props.seconds, 75));
  return (
    <QuestionShell component="FollowUpCard" kind="followup" question={String(props.question ?? "")} seconds={secs(props.seconds, 75)} hint={props.hint}>
      {props.reason ? <div style={{ ...muted, fontStyle: "italic", marginBottom: 8 }}>{props.reason}</div> : null}
    </QuestionShell>
  );
}

export const CaseFact = defineComponent({
  name: "CaseFact",
  description: "One line of data inside CaseCard: label and value (numbers are part of the made-up case, not about the user).",
  props: z.object({ label: z.string(), value: z.string() }),
  component: () => null,
});

export const CaseCard = defineComponent({
  name: "CaseCard",
  description:
    "A short case study for roles where it fits (customer service, sales, admin, analysis…): a realistic situation from the vacancy's work, 2-5 CaseFact lines of example data, and one question asking what the candidate would do. The case is clearly hypothetical. seconds: 90-180.",
  props: z.object({ title: z.string(), situation: z.string(), facts: z.array(CaseFact.ref), question: z.string(), seconds: z.number() }),
  component: ({ props }) => (
    <CaseView
      title={props.title}
      situation={props.situation}
      facts={(Array.isArray(props.facts) ? props.facts : []).map((f) => ((f as { props?: Record<string, unknown> })?.props ?? f) as Record<string, unknown>)}
      question={props.question}
      seconds={props.seconds}
    />
  ),
});

function CaseView(props: { title: string; situation: string; facts: Record<string, unknown>[]; question: string; seconds: number }) {
  const L = useL();
  useRegister(String(props.question ?? ""), "case", secs(props.seconds, 150));
  return (
    <QuestionShell component="CaseCard" kind="case" question={String(props.question ?? "")} seconds={secs(props.seconds, 150)}>
      <div style={{ ...titleText, fontSize: 16 }}>{props.title}</div>
      <div style={{ fontSize: 14, lineHeight: 1.55, margin: "6px 0 10px" }}>{props.situation}</div>
      {props.facts.length > 0 && (
        <div style={{ border: "1px solid #eef0f3", borderRadius: 12, overflow: "hidden", marginBottom: 12 }}>
          {props.facts.map((f, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", padding: "8px 12px", borderTop: i ? "1px solid #eef0f3" : 0, fontSize: 14 }}>
              <span style={muted}>{String(f.label ?? "")}</span>
              <span style={{ fontWeight: 500 }}>{String(f.value ?? "")}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ ...muted, fontSize: 12, marginBottom: 6 }}>{L("Hypothetical case — the numbers are examples.", "Kasus rekaan — angkanya hanya contoh.")}</div>
    </QuestionShell>
  );
}

export const InterviewTransition = defineComponent({
  name: "InterviewTransition",
  description:
    "What the interviewer says between questions, in one or two short spoken sentences ('Thanks, let's move on to…'). closing: true only for the polite goodbye when the interview ends (then no new question follows).",
  props: z.object({ text: z.string(), closing: z.boolean().optional() }),
  component: ({ props }) => <TransitionView text={String(props.text ?? "")} closing={!!props.closing} />,
});

function TransitionView({ text, closing }: { text: string; closing: boolean }) {
  useRegister("", "behavioral", 60, closing);
  return (
    <div style={{ fontSize: 17, lineHeight: 1.5, color: "#3a3d44", padding: "4px 2px" }} data-component="InterviewTransition" data-transition={closing ? "closing" : "move"}>
      “{text}”
    </div>
  );
}

export const InterviewReminder = defineComponent({
  name: "InterviewReminder",
  description:
    "A short, polite reminder from the interviewer when the candidate's newest answer is off-topic, a joke, rude or unrelated to the question. message: one or two short sentences in the UI language asking the candidate to answer the interview question. Use it INSTEAD of a report card and a next question; the same question stays open.",
  props: z.object({ message: z.string() }),
  component: ({ props }) => (
    <div style={{ fontSize: 16, lineHeight: 1.5, color: "#7a4b00", background: "#fff7e6", border: "1px solid #f3d9a6", borderRadius: 12, padding: "10px 14px" }} data-component="InterviewReminder" data-reminder>
      {String(props.message ?? "")}
    </div>
  ),
});

export const InterviewSummary = defineComponent({
  name: "InterviewSummary",
  description:
    "End-of-interview summary. overall, structure, relevance, clarity: integers 0-100 (AI judgement of the answers given). strengths: exactly 3 short points; toPractice: exactly 3 short points; weakestQuestion: the exact text of the question answered weakest; weakestWhy: one line why. It shows a 'Practice again' button for the weakest question.",
  props: z.object({
    overall: z.number(),
    structure: z.number(),
    relevance: z.number(),
    clarity: z.number(),
    strengths: z.array(z.string()),
    toPractice: z.array(z.string()),
    weakestQuestion: z.string(),
    weakestWhy: z.string(),
  }),
  component: ({ props }) => <SummaryView {...props} />,
});

/**
 * A number that counts up to its value when a report has just been written (not for a saved one, and
 * not when the person prefers reduced motion). `data-value` always holds the final number.
 */
function useCountUp(target: number, play: boolean) {
  const [n, setN] = useState(play ? 0 : target);
  const [done, setDone] = useState(!play);
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!play || reduce) {
      const t = setTimeout(() => (setN(target), setDone(true)), 0);
      return () => clearTimeout(t);
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 1000);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setDone(true);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, play]);
  return { n, done };
}

function Score({ label, value, big = false, animate = false }: { label: string; value: number; big?: boolean; animate?: boolean }) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const { n, done } = useCountUp(v, animate);
  return (
    <div style={{ background: "#f4f5f7", borderRadius: 16, padding: big ? "16px 18px" : "12px 14px" }} data-score={label} data-value={v}>
      <div className={big && done && animate ? "iv-score-pop" : undefined} style={{ fontSize: big ? 44 : 28, fontWeight: 500, letterSpacing: "-0.04em", lineHeight: 1, color: big ? BLUE : "#0a0a0b", display: "inline-block" }}>{n}</div>
      <div style={{ fontSize: 13, color: "#3a3d44", marginTop: 6 }}>{label}</div>
    </div>
  );
}

function SummaryView(props: {
  overall: number;
  structure: number;
  relevance: number;
  clarity: number;
  strengths: string[];
  toPractice: string[];
  weakestQuestion: string;
  weakestWhy: string;
}) {
  const L = useL();
  const streaming = useIsStreaming();
  // count the numbers up only when this report was written just now (it streamed in front of the person)
  const [wasStreaming, setWasStreaming] = useState(false);
  useEffect(() => {
    if (streaming) {
      const t = setTimeout(() => setWasStreaming(true), 0);
      return () => clearTimeout(t);
    }
  }, [streaming]);
  const live = !streaming && wasStreaming;
  const practiceAgain = useLiveInterview((s) => s.practiceAgain);
  // The weakest answer is chosen by code from the scores of each answer; the AI's pick is only
  // shown when no answer has a score (a single answer, ended before any feedback).
  const w = useLiveInterview((s) => s.weakest);
  const mean = useLiveInterview((s) => s.scores);
  const strong = !!w && w.average >= STRONG;
  // a pair of quotes is added here: the user's own quotes around the text are dropped
  const bare = (x: string) => x.trim().replace(/^[“”"‘’']+|[“”"‘’']+$/g, "").trim();
  const weakestQuestion = w ? bare(w.question) : props.weakestQuestion;
  const excerpt = w ? bare(w.answer.length > 220 ? `${w.answer.slice(0, 220).trim()}…` : w.answer) : "";
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return (
    <div style={card} data-component="InterviewSummary">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <div style={titleText}>{L("Your interview summary", "Ringkasan wawancaramu")}</div>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#6b4a00", background: "#fff3c4", borderRadius: 99, padding: "3px 9px" }} data-ai-judgement>
          {L("AI practice feedback", "Umpan balik latihan AI")}
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr 1fr", gap: 10, margin: "14px 0" }}>
        <Score big animate={live} label={L("Overall", "Keseluruhan")} value={mean?.overall ?? props.overall} />
        <Score animate={live} label={L("Structure", "Struktur")} value={mean?.structure ?? props.structure} />
        <Score animate={live} label={L("Relevance", "Relevansi")} value={mean?.relevance ?? props.relevance} />
        <Score animate={live} label={L("Clarity", "Kejelasan")} value={mean?.clarity ?? props.clarity} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Points title={L("3 strengths", "3 kekuatan")} items={list(props.strengths)} color="#17663a" bg="#e7f6ec" />
        <Points title={L("3 things to practise", "3 hal untuk dilatih")} items={list(props.toPractice)} color="#6b4a00" bg="#fff3c4" />
      </div>
      {weakestQuestion ? (
        <div style={{ marginTop: 14, padding: 14, borderRadius: 12, border: "1px solid #eef0f3" }} data-weakest data-weakest-turn={w ? w.turn : ""}>
          <div style={{ ...muted, fontSize: 12 }} data-weakest-title>
            {strong ? L("Answer that can still improve", "Jawaban yang masih bisa ditingkatkan") : L("Weakest answer", "Jawaban paling lemah")}
          </div>
          {strong && (
            <div style={{ fontWeight: 600, color: "#17663a", margin: "2px 0" }} data-all-strong>
              {L("All your answers are strong.", "Semua jawabanmu sudah kuat.")}
            </div>
          )}
          <div style={{ fontWeight: 500, margin: "4px 0" }}>“{bare(String(weakestQuestion))}”</div>
          {w ? (
            <>
              <div style={{ fontSize: 14, lineHeight: 1.5, background: "#f4f5f7", borderRadius: 10, padding: "8px 10px", margin: "6px 0" }} data-weakest-answer>
                <strong>{L("You said", "Jawabanmu")}:</strong> “{excerpt}”
              </div>
              <div style={muted} data-weakest-why>
                {L("Scores for this answer", "Nilai untuk jawaban ini")}: {L("Structure", "Struktur")} {Math.round(w.structure)} · {L("Relevance", "Relevansi")} {Math.round(w.relevance)} · {L("Clarity", "Kejelasan")} {Math.round(w.clarity)} ({L("average", "rata-rata")} {Math.round(w.average)}).
                {w.weakSentences.length > 0 && (
                  <>
                    {" "}
                    {L("Weak sentences", "Kalimat lemah")}: {w.weakSentences.map((x) => `“${bare(x)}”`).join(" ")}
                  </>
                )}
              </div>
            </>
          ) : (
            <div style={muted}>{props.weakestWhy}</div>
          )}
          {practiceAgain && (
            <button
              type="button"
              disabled={streaming}
              onClick={() => practiceAgain(String(weakestQuestion))}
              data-practice-again
              style={{ marginTop: 10, border: `1px solid ${BLUE}`, background: BLUE, color: "#fff", borderRadius: 99, padding: "7px 16px", fontSize: 13, cursor: "pointer", font: "inherit" }}
            >
              {L("Practice again", "Latih lagi")}
            </button>
          )}
        </div>
      ) : null}
      <div style={{ ...muted, fontSize: 12, marginTop: 12 }} data-ai-practice-note>
        {L("This is a practice simulation powered by AI. Use the scores as guidance, and for important applications, ask a mentor or recruiter to review your answers too.", "Ini simulasi latihan dengan bantuan AI. Gunakan skor sebagai panduan, dan untuk lamaran penting, minta mentor atau rekruter ikut meninjau jawabanmu.")}
      </div>
    </div>
  );
}

function Points({ title, items, color, bg }: { title: string; items: string[]; color: string; bg: string }) {
  return (
    <div style={{ background: bg, borderRadius: 12, padding: 12 }}>
      <div style={{ fontWeight: 600, fontSize: 13, color, marginBottom: 6 }}>{title}</div>
      {items.map((t, i) => (
        <div key={i} style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 4 }}>
          • {t}
        </div>
      ))}
    </div>
  );
}
