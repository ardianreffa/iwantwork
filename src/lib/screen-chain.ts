"use client";

/**
 * AI screen chains, kept in THIS browser only: screen → button → next screen. "Back" shows an
 * earlier screen from here without calling the AI again. Programs are stored with personal data
 * as tokens ([NAMA]…), exactly as the AI wrote them.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { AskPage } from "./ai-tasks";
import { cvToPlainText } from "./cv";
import { useJobs } from "./job-store";
import { useInterviews } from "./interview-store";
import { type Job, jobLabels, matchJob, skillName } from "./jobs";
import { redact } from "./pii";
import { useApp } from "./store";
import type { ScreenMeta } from "./use-ai-screen";

export type Screen = { id: string; program: string; meta: ScreenMeta; components: string[] };
type Chain = { list: Screen[]; at: number };

type ChainState = {
  chains: Record<string, Chain>;
  pinned: Screen[];
  push: (scope: string, screen: Screen) => void;
  go: (scope: string, at: number) => void;
  clear: (scope: string) => void;
  pin: (screen: Screen) => void;
  unpin: (id: string) => void;
};

const MAX = 10;

export const useChains = create<ChainState>()(
  persist(
    (set) => ({
      chains: {},
      pinned: [],
      push: (scope, screen) =>
        set((s) => {
          const c = s.chains[scope] ?? { list: [], at: -1 };
          // A new screen after going back replaces the screens that came after it.
          const list = [...c.list.slice(0, c.at + 1), screen].slice(-MAX);
          // Keep at most 12 scopes (one per job page, plus ask and today).
          const others = Object.entries(s.chains).filter(([k]) => k !== scope).slice(-11);
          return { chains: { ...Object.fromEntries(others), [scope]: { list, at: list.length - 1 } } };
        }),
      go: (scope, at) => set((s) => (s.chains[scope] ? { chains: { ...s.chains, [scope]: { ...s.chains[scope], at } } } : s)),
      clear: (scope) => set((s) => ({ chains: Object.fromEntries(Object.entries(s.chains).filter(([k]) => k !== scope)) })),
      pin: (screen) => set((s) => ({ pinned: [screen, ...s.pinned.filter((p) => p.id !== screen.id)].slice(0, 8) })),
      unpin: (id) => set((s) => ({ pinned: s.pinned.filter((p) => p.id !== id) })),
    }),
    {
      name: "iwantwork-screens",
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.localStorage : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
    },
  ),
);

/* ------------------------------ DATA for the AI ------------------------------ */

const ns = (v: string) => v?.trim() || "not stated";

/**
 * What the AI may know, built in the browser from this browser's data and anonymised here.
 * Only what the page needs goes with each request; nothing is stored on the server.
 */
export function buildAskData(page: AskPage, jobId?: string | null) {
  const { cv, profile, tailored, lang } = useApp.getState();
  const practice = useInterviews.getState().sessions.filter((x) => x.turns.some((t) => t.answer));
  const sk = (list: string[]) => list.map((k) => skillName(k, lang));
  const jobs = useJobs.getState();
  const r = (s: string) => redact(s, profile);
  const summary = (j: Job, long = false) => {
    const m = cv ? matchJob(cv, j) : null;
    return {
      id: j.id,
      title: r(j.title),
      company: ns(j.company),
      location: ns(j.location),
      salary: ns(j.salary),
      source: j.platform,
      posted: j.postedAt ? j.postedAt.slice(0, 10) : "not stated",
      matchScore: m?.score ?? null,
      skillsMatched: sk(m?.have ?? []),
      skillsMissing: sk(m?.missing.slice(0, 8) ?? []),
      checks: jobLabels(j).filter((l) => !l.ok).map((l) => l.id),
      ...(long ? { description: r(j.description).slice(0, 2500) } : { snippet: r(j.description).slice(0, 200) }),
    };
  };
  const current = jobId ? jobs.find(jobId) : undefined;
  const recent = (jobs.result?.jobs ?? []).filter((j) => !jobs.saved.some((s) => s.id === j.id)).slice(0, 5);
  const openBlanks = cv ? (cvToPlainText(cv).match(/\[[^\]\n]{1,60}\]/g) ?? []).length : 0;
  return {
    page,
    today: new Date().toISOString().slice(0, 10),
    cv: cv ? r(cvToPlainText(cv)).slice(0, 5000) : null,
    cvStatus: cv
      ? { hasCv: true, headline: r(cv.headline), openBlanks, experiences: cv.experiences.length, skills: cv.skills.length }
      : { hasCv: false },
    currentJob: current ? summary(current, true) : null,
    savedJobs: jobs.saved.slice(0, 8).map((j) => summary(j)),
    recentJobs: page === "jobs" || page === "today" ? recent.map((j) => summary(j)) : [],
    tailoredCvs: tailored.slice(0, 6).map((t) => ({ id: t.id, forJob: r(t.jobTitle), company: ns(t.company), savedOn: t.createdAt.slice(0, 10) })),
    // practice sessions: scores are the AI's own judgement of the answers
    interviewPractice: practice.slice(0, 5).map((p) => ({
      date: p.startedAt.slice(0, 10),
      job: p.jobTitle ? `${p.jobTitle}${p.company ? " at " + p.company : ""}` : "general interview",
      jobId: p.jobId,
      answers: p.turns.filter((t) => t.answer).length,
      aiScores: p.scores ?? "not scored",
      questions: p.turns.filter((t) => t.answer).map((t) => redact(t.question, profile).slice(0, 160)).slice(0, 6),
    })),
    counts: { savedJobs: jobs.saved.length, tailoredCvs: tailored.length, interviewPractice: practice.length, openBlanks },
  };
}
