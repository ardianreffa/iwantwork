/**
 * Job search state, kept in this browser only. Identical searches are answered from here
 * (no API call), which saves the Jooble/JSearch quota.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { Cv } from "./cv";
import type { Job, JobSearch, JobSearchResult } from "./jobs";
import type { ScreenMeta } from "./use-ai-screen";

const DAY = 24 * 60 * 60 * 1000;

type JobsState = {
  search: JobSearch | null;
  result: JobSearchResult | null;
  /** search key → result, kept for one day. */
  cache: Record<string, { at: number; result: JobSearchResult }>;
  /** AI screen per job id (personal data still as tokens). */
  analysis: Record<string, string>;
  analysisMeta: Record<string, ScreenMeta>;
  /** Jobs the user bookmarked (newest first). */
  saved: Job[];
  /** Jobs the AI found with its searchJobs tool (real API data), by id. */
  seen: Record<string, Job>;
  toggleSave: (job: Job) => void;
  isSaved: (id: string) => boolean;
  remember: (jobs: Job[]) => void;
  setResult: (search: JobSearch, result: JobSearchResult) => void;
  cached: (search: JobSearch) => JobSearchResult | null;
  setAnalysis: (jobId: string, program: string, meta?: ScreenMeta) => void;
  find: (id: string) => Job | undefined;
};

export const searchKey = (s: JobSearch) =>
  JSON.stringify([s.keywords.map((k) => k.toLowerCase().trim()).sort(), s.country, s.location.toLowerCase().trim()]);

export const useJobs = create<JobsState>()(
  persist(
    (set, get) => ({
      search: null,
      result: null,
      cache: {},
      analysis: {},
      analysisMeta: {},
      saved: [],
      seen: {},
      toggleSave: (job) =>
        set((s) => ({ saved: s.saved.some((j) => j.id === job.id) ? s.saved.filter((j) => j.id !== job.id) : [job, ...s.saved].slice(0, 30) })),
      isSaved: (id) => get().saved.some((j) => j.id === id),
      remember: (jobs) => set((s) => ({ seen: Object.fromEntries([...Object.entries(s.seen), ...jobs.map((j) => [j.id, j] as const)].slice(-60)) })),
      setResult: (search, result) =>
        set((s) => {
          const fresh = Object.fromEntries(Object.entries(s.cache).filter(([, v]) => Date.now() - v.at < DAY).slice(-10));
          return { search, result, cache: { ...fresh, [searchKey(search)]: { at: Date.now(), result } } };
        }),
      cached: (search) => {
        const hit = get().cache[searchKey(search)];
        return hit && Date.now() - hit.at < DAY ? hit.result : null;
      },
      setAnalysis: (jobId, program, meta) =>
        set((s) => ({
          analysis: Object.fromEntries([...Object.entries(s.analysis), [jobId, program]].slice(-20)),
          analysisMeta: meta ? Object.fromEntries([...Object.entries(s.analysisMeta), [jobId, meta]].slice(-20)) : s.analysisMeta,
        })),
      find: (id) =>
        get().saved.find((j) => j.id === id) ??
        get().seen[id] ??
        get().result?.jobs.find((j) => j.id === id) ??
        Object.values(get().cache).flatMap((c) => c.result.jobs).find((j) => j.id === id),
    }),
    {
      name: "iwantwork-jobs",
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.localStorage : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
    },
  ),
);

/* ---------------- job detail: the CV being tailored (memory only) ---------------- */

export type AddKind = "bullet" | "activity" | "summary" | "skill";

type TailorState = {
  jobId: string | null;
  cv: Cv | null;
  /** Sentences/skills the user added for this job (for the change list). */
  added: { id: string; kind: AddKind; text: string; where?: number; title?: string }[];
  /** Set by the job page: what a click on a keyword chip does. */
  onKeyword: ((keyword: string) => void) | null;
  start: (jobId: string, cv: Cv) => void;
  add: (kind: AddKind, text: string, where?: number, title?: string) => void;
  remove: (id: string) => void;
  setOnKeyword: (fn: ((keyword: string) => void) | null) => void;
  /** Extra words the user said themselves (e.g. interview answers) that count as honest sources. */
  extra: string[];
  setExtra: (extra: string[]) => void;
};

const rebuild = (base: Cv, added: TailorState["added"]): Cv => {
  const cv: Cv = structuredClone(base);
  for (const a of added) {
    if (a.kind === "skill") {
      if (!cv.skills.some((k) => k.toLowerCase() === a.text.toLowerCase())) cv.skills.push(a.text);
    } else if (a.kind === "activity") {
      // Organisation/event experience goes to Activities, never to work experience.
      let list = cv.extras.find((x) => x.kind === "activities");
      if (!list) {
        list = { id: `act-${a.id}`, title: a.title || "Pengalaman Organisasi", kind: "activities", items: [] };
        cv.extras.push(list);
      }
      list.items.push(a.text);
    } else if (a.kind === "summary") {
      cv.summary = `${cv.summary.trim()} ${a.text}`.trim();
    } else {
      const exp = cv.experiences[a.where ?? 0] ?? cv.experiences[0];
      if (exp) exp.bullets.push(a.text);
      else cv.summary = `${cv.summary.trim()} ${a.text}`.trim();
    }
  }
  return cv;
};

let baseCv: Cv | null = null;

export const useTailor = create<TailorState>()((set, get) => ({
  jobId: null,
  cv: null,
  added: [],
  onKeyword: null,
  start: (jobId, cv) => {
    if (get().jobId === jobId && baseCv) return;
    baseCv = cv;
    set({ jobId, cv: structuredClone(cv), added: [] });
  },
  add: (kind, text, where, title) => {
    if (!baseCv) return;
    const added = [...get().added, { id: Math.random().toString(36).slice(2, 9), kind, text, where, title }];
    set({ added, cv: rebuild(baseCv, added) });
  },
  remove: (id) => {
    if (!baseCv) return;
    const added = get().added.filter((a) => a.id !== id);
    set({ added, cv: rebuild(baseCv, added) });
  },
  setOnKeyword: (onKeyword) => set({ onKeyword }),
  extra: [],
  setExtra: (extra) => set({ extra }),
}));
