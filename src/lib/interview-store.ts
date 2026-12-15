"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { ScreenMeta } from "./use-ai-screen";

/** By voice, so the names can follow the chosen ElevenLabs voices. Old sessions ("raka"/"laras") are migrated. */
export type InterviewerId = "male" | "female";
export type QuestionKind = "behavioral" | "technical" | "motivation" | "followup" | "case";

/**
 * Two FICTIONAL interviewers. Their faces are drawn by us (src/components/interviewer-avatar.tsx).
 * Each name is the name of its voice (ElevenLabs), and works in English and Indonesian.
 */
export const INTERVIEWERS: Record<InterviewerId, { name: string; gender: "male" | "female"; role: { en: string; id: string } }> = {
  male: { name: "Raka", gender: "male", role: { en: "Hiring manager", id: "Manajer perekrutan" } },
  female: { name: "Bella", gender: "female", role: { en: "HR recruiter", id: "Rekruter HR" } },
};

export type Turn = {
  /** The AI screen of this turn (feedback on the previous answer + the next question). */
  program: string;
  meta: ScreenMeta | null;
  question: string;
  kind: QuestionKind;
  answer: string;
  retry?: boolean;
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
  interviewer: InterviewerId;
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
      version: 2,
      // v1 named the interviewers raka/laras; they are now male/female (names follow the voices).
      migrate: (state, version) => {
        const s = (state ?? { sessions: [] }) as { sessions?: { interviewer?: string }[] };
        if (version < 2) for (const x of s.sessions ?? []) x.interviewer = x.interviewer === "raka" ? "male" : "female";
        return s as State;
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
}>()((set) => ({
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
