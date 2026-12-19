"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { ScreenMeta } from "./use-ai-screen";

export type Gender = "male" | "female";
/** One interviewer per session language and gender; each name is the name of its ElevenLabs voice. */
export type InterviewerId = "en-male" | "en-female" | "id-male" | "id-female";
export type QuestionKind = "behavioral" | "technical" | "motivation" | "followup" | "case";

type Interviewer = { name: string; gender: Gender; lang: "en" | "id"; role: { en: string; id: string } };

/**
 * Four FICTIONAL interviewers. Their faces are drawn by us (src/components/interviewer-avatar.tsx);
 * their voices are ElevenLabs voices of the same name (src/app/api/tts/route.ts).
 */
export const INTERVIEWERS: Record<InterviewerId, Interviewer> = {
  "en-male": { name: "Mike", gender: "male", lang: "en", role: { en: "Hiring manager", id: "Manajer perekrutan" } },
  "en-female": { name: "Eryn", gender: "female", lang: "en", role: { en: "HR recruiter", id: "Rekruter HR" } },
  "id-male": { name: "Agus", gender: "male", lang: "id", role: { en: "Hiring manager", id: "Manajer perekrutan" } },
  "id-female": { name: "Arunika", gender: "female", lang: "id", role: { en: "HR recruiter", id: "Rekruter HR" } },
};

export const interviewerFor = (lang: "en" | "id", gender: Gender) => `${lang}-${gender}` as InterviewerId;

/**
 * Who led a saved session. Sessions from before (Raka, Laras, Bella) keep the name they were
 * saved with; their face is the current one of the same language and gender.
 */
export function interviewerOf(s: { interviewer: string; interviewerName?: string; lang: "en" | "id" }): Interviewer & { id: InterviewerId } {
  if (s.interviewer in INTERVIEWERS) {
    const id = s.interviewer as InterviewerId;
    return { ...INTERVIEWERS[id], id, name: s.interviewerName || INTERVIEWERS[id].name };
  }
  const gender: Gender = /^(raka|male)$/.test(s.interviewer) ? "male" : "female";
  const id = interviewerFor(s.lang === "en" ? "en" : "id", gender);
  return { ...INTERVIEWERS[id], id, name: s.interviewerName || (gender === "male" ? "Raka" : "Bella") };
}

export type Turn = {
  /** The AI screen of this turn (feedback on the previous answer + the next question). */
  program: string;
  meta: ScreenMeta | null;
  question: string;
  kind: QuestionKind;
  answer: string;
  retry?: boolean;
  /** The answer was (partly) dictated: the grading AI is told speech recognition can mishear. */
  dictated?: boolean;
};

export type InterviewSettings = {
  jobId: string | null;
  jobTitle: string;
  company: string;
  /** "base" or the id of a tailored CV */
  cvId: string;
  cvLabel: string;
  lang: "en" | "id";
  minutes: 5 | 10;
  /** An InterviewerId; older sessions may hold raka/laras/male/female (see interviewerOf). */
  interviewer: string;
  /** The interviewer's name when the session was made (shown as saved). */
  interviewerName?: string;
};

export type Session = InterviewSettings & {
  id: string;
  startedAt: string;
  endedAt: string | null;
  turns: Turn[];
  summary: string | null;
  summaryMeta: ScreenMeta | null;
  scores: { overall: number; structure: number; relevance: number; clarity: number } | null;
  /** characters sent to ElevenLabs in this session */
  ttsChars: number;
  /** AI calls this session made (questions, retries, dictation checks); see sessionCallLimit */
  aiCalls?: number;
};

/** The question the current AI screen is asking (set by the question cards when they render). */
export type CurrentQuestion = { question: string; kind: QuestionKind; seconds: number; closing?: boolean };

type State = {
  sessions: Session[];
  add: (s: Session) => void;
  update: (id: string, fn: (s: Session) => Session) => void;
  remove: (id: string) => void;
};

/** Saved in this browser only ("iwantwork-…" keys are part of the backup file). */
export const useInterviews = create<State>()(
  persist(
    (set) => ({
      sessions: [],
      add: (s) => set((st) => ({ sessions: [s, ...st.sessions].slice(0, 30) })),
      update: (id, fn) => set((st) => ({ sessions: st.sessions.map((s) => (s.id === id ? fn(s) : s)) })),
      remove: (id) => set((st) => ({ sessions: st.sessions.filter((s) => s.id !== id) })),
    }),
    {
      name: "iwantwork-interviews",
      version: 3,
      // v1: raka/laras; v2: male/female (Raka/Bella). From v3 each session keeps its interviewer's name.
      migrate: (state, version) => {
        const st = (state ?? { sessions: [] }) as { sessions?: { interviewer?: string; interviewerName?: string }[] };
        for (const x of st.sessions ?? []) {
          if (x.interviewerName) continue;
          if (version < 2) x.interviewerName = x.interviewer === "raka" ? "Raka" : "Laras";
          else x.interviewerName = x.interviewer === "male" ? "Raka" : "Bella";
        }
        return st as State;
      },
    },
  ),
);

/** Live state shared between the interview page and the AI components (not saved). */
export const useLiveInterview = create<{
  /** true only while a session is running: old screens must not set the current question */
  active: boolean;
  setActive: (active: boolean) => void;
  current: CurrentQuestion | null;
  setCurrent: (q: CurrentQuestion | null) => void;
  practiceAgain: ((question: string) => void) | null;
  setPracticeAgain: (fn: ((question: string) => void) | null) => void;
  /** The weakest answer of the session on screen, chosen by code (answerScores). */
  weakest: AnswerScore | null;
  /** The overall scores computed from the per-answer scores (null until every answer has one). */
  scores: Session["scores"];
  setWeakest: (w: AnswerScore | null, scores?: Session["scores"]) => void;
}>()((set) => ({
  weakest: null,
  scores: null,
  setWeakest: (weakest, scores = null) => set({ weakest, scores }),
  active: false,
  setActive: (active) => set({ active }),
  current: null,
  setCurrent: (current) => set({ current }),
  practiceAgain: null,
  setPracticeAgain: (practiceAgain) => set({ practiceAgain }),
}));

/** Reads the scores out of an InterviewSummary(...) call in a program. */
export function scoresOf(program: string): Session["scores"] {
  const m = program.match(/InterviewSummary\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!m) return null;
  const [overall, structure, relevance, clarity] = m.slice(1).map(Number);
  return { overall, structure, relevance, clarity };
}

/* ---- the weakest answer, chosen by code from the per-answer scores ---- */

export type AnswerScore = { turn: number; question: string; answer: string; structure: number; relevance: number; clarity: number; average: number; weakSentences: string[] };

const STR = String.raw`"(?:[^"\\]|\\.)*"`;
const CARD_RE = new RegExp(String.raw`InterviewReportCard\(\s*(${STR})\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*\[((?:\s*${STR}\s*,?)*)\]\s*,\s*\[((?:\s*${STR}\s*,?)*)\]`, "g");
const unq = (q: string) => {
  try {
    return JSON.parse(q) as string;
  } catch {
    return q.slice(1, -1);
  }
};
const strs = (list: string) => [...list.matchAll(new RegExp(STR, "g"))].map((m) => unq(m[0]));

/** The report cards of a turn's program: the feedback on the answer of the turn before it. */
export function reportCards(program: string) {
  return [...program.matchAll(CARD_RE)].map((m) => ({ question: unq(m[1]), structure: Number(m[2]), relevance: Number(m[3]), clarity: Number(m[4]), weakSentences: strs(m[6]) }));
}

/**
 * Every answered turn with the average of its three scores. The feedback on the answer of turn i
 * is the report card in turn i+1 (feedback comes with the next question); an answer without a card
 * (the last one, when the interview ended) has no score and cannot be picked as the weakest.
 */
export function answerScores(turns: Turn[], summary = ""): AnswerScore[] {
  const out: AnswerScore[] = [];
  turns.forEach((t, i) => {
    if (!t.question || !t.answer.trim() || t.retry) return;
    // a "practise again" turn carries the feedback on its own answer, not on the one before it
    const next = turns[i + 1];
    let card = next && !next.retry ? reportCards(next.program).at(-1) : undefined;
    // the last answer has no next screen: its card comes with the final report (same rules, same scores)
    if (!card && !turns.slice(i + 1).some((x) => !x.retry && x.question && x.answer.trim())) {
      const cards = reportCards(summary);
      card = cards.find((c) => c.question.trim() === t.question.trim()) ?? cards.at(-1);
    }
    if (!card) return;
    out.push({ turn: i, question: t.question, answer: t.answer, structure: card.structure, relevance: card.relevance, clarity: card.clarity, average: (card.structure + card.relevance + card.clarity) / 3, weakSentences: card.weakSentences });
  });
  return out;
}

/** The lowest average (the first one when tied), or null when no answer has a score. */
export function weakestAnswer(turns: Turn[], summary = ""): AnswerScore | null {
  return answerScores(turns, summary).reduce<AnswerScore | null>((w, a) => (!w || a.average < w.average ? a : w), null);
}

/** What the interviewer says before the first question (fixed text, so its audio can be made early). */
export function greetingOf(id: InterviewerId, lang: "en" | "id", minutes: number): string {
  const p = INTERVIEWERS[id];
  // only the first letter is lowered; a leading acronym ("HR recruiter") is kept
  const low = (r: string) => (/^[A-Z]{2}/.test(r) ? r : r.charAt(0).toLowerCase() + r.slice(1));
  const en = low(p.role.en);
  return lang === "en"
    ? `Hi, I'm ${p.name}, ${/^(HR|hr|[aeiou])/i.test(p.role.en) ? "an" : "a"} ${en}. This is a ${minutes}-minute practice interview.`
    : `Halo, saya ${p.name}, ${low(p.role.id)}. Ini latihan wawancara ${minutes} menit.`;
}

/** Answers that count for the scores: answered, not a "practise again" repeat. */
export const scorableAnswers = (turns: Turn[]) => turns.filter((t) => t.question && t.answer.trim() && !t.retry);

/** True when every answer of the session has a score (see answerScores). */
export const allScored = (turns: Turn[], summary = "") => answerScores(turns, summary).length === scorableAnswers(turns).length;

/** The overall scores of the report: the mean of the per-answer scores (the same ones the weakest answer is chosen from). */
export function sessionScores(turns: Turn[], summary = ""): Session["scores"] {
  const sc = answerScores(turns, summary);
  if (!sc.length || sc.length !== scorableAnswers(turns).length) return null;
  const mean = (f: (a: AnswerScore) => number) => Math.round(sc.reduce((t, a) => t + f(a), 0) / sc.length);
  return { overall: mean((a) => a.average), structure: mean((a) => a.structure), relevance: mean((a) => a.relevance), clarity: mean((a) => a.clarity) };
}

/** From this average on an answer counts as strong. */
export const STRONG = 85;
