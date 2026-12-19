/**
 * Everything the app knows about the user, kept ONLY in this browser (localStorage).
 * There is no server database. "Hapus semua data saya" wipes this store.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { type CvCustom, cleanCustom, isAts, type PaperId } from "./cv-style";
import type { FactTarget, StoryFact } from "./story-facts";
import { type Cv, EMPTY_PROFILE, normalizeCv, type Profile, type SentenceRef, setSentence } from "./cv";

export type Lang = "id" | "en";
export type TemplateId =
  | "classic"
  | "modern"
  | "professional"
  | "compact"
  | "grid"
  | "sidebar"
  | "highlight"
  | "minimal"
  | "swissclean"
  | "accentgrid"
  | "boldname"
  | "sideprofile";

/** Templates that existed before R5, mapped to the closest new one. */
const OLD_TEMPLATES: Record<string, TemplateId> = {
  swiss: "modern",
  gutter: "professional",
  creative: "sidebar",
  header: "highlight",
  timeline: "professional",
  elegant: "swissclean",
  cards: "accentgrid",
  bold: "boldname",
  // v5: five creative templates replaced by new layouts
  editorial: "boldname",
  poster: "minimal",
  soft: "swissclean",
  threecol: "accentgrid",
  center: "sideprofile",
};
export type CvFormat = "id" | "intl";

type State = {
  lang: Lang;
  /** ISO time the user ticked the privacy consent; null = not yet. */
  consentAt: string | null;
  profile: Profile;
  /**
   * Text the USER wrote (their story, old CV, manual edits). The honesty check compares AI
   * suggestions against this; accepted AI text is never added here.
   */
  userTexts: string[];
  /** Last story/old-CV text typed on the create page. */
  storyDraft: string;
  /** Raw OpenUI Lang of the last CV draft from the AI (personal data still as tokens). */
  draftProgram: string;
  cv: Cv | null;
  template: TemplateId;
  format: CvFormat;
  /** Accent colour for creative templates (hex). */
  accent: string;
  /** Photo on/off; null = follow the country format. */
  showPhoto: boolean | null;
  /** "Customize" choices per template (font, size, density, side, name position). */
  customs: Partial<Record<TemplateId, CvCustom>>;
  /** Paper size chosen in Customize; null = automatic from the CV format (see paperFor). */
  paper: PaperId | null;
  /** CV versions made for one job. The base `cv` never changes when these are made. */
  tailored: TailoredCv[];
  /**
   * AI Style in use: the OpenUI Lang the AI wrote (read again by styleFromProgram every time,
   * also after a backup is restored), with the user's wish. null = the template as designed.
   */
  aiStyle: AiStyleSaved | null;
  /** Language the CV is written in (home page choice); null = the app language. */
  cvLang: Lang | null;
  /** OpenUI Lang of the one-click CV screen (home page → /result), personal data as tokens. */
  quickProgram: string;
};

/** `from`: the template to go back to with "Back to the original template" (the one the user
 *  had picked when the style was used, or picked later while the style was on). */
export type AiStyleSaved = { program: string; wish: string; at: string; from?: TemplateId };

export type TailoredCv = {
  id: string;
  createdAt: string;
  jobTitle: string;
  company: string;
  jobLink: string;
  cv: Cv;
};

type Actions = {
  setLang: (lang: Lang) => void;
  giveConsent: () => void;
  setProfile: (patch: Partial<Profile>) => void;
  setStoryDraft: (text: string) => void;
  addUserText: (text: string) => void;
  setDraftProgram: (program: string) => void;
  setCv: (cv: Cv) => void;
  updateCv: (fn: (cv: Cv) => Cv) => void;
  replaceSentence: (ref: SentenceRef, text: string | null) => void;
  setTemplate: (t: TemplateId) => void;
  setFormat: (f: CvFormat) => void;
  setAccent: (hex: string) => void;
  setShowPhoto: (on: boolean) => void;
  setCustom: (t: TemplateId, c: CvCustom) => void;
  setPaper: (p: PaperId | null) => void;
  saveTailored: (t: TailoredCv) => void;
  deleteTailored: (id: string) => void;
  setAiStyle: (s: AiStyleSaved | null) => void;
  setCvLang: (l: Lang | null) => void;
  setQuickProgram: (p: string) => void;
  wipeAll: () => void;
};

const initial: State = {
  lang: "en",
  consentAt: null,
  profile: EMPTY_PROFILE,
  userTexts: [],
  storyDraft: "",
  draftProgram: "",
  cv: null,
  template: "classic",
  format: "id",
  accent: "#1f5fbf",
  showPhoto: null,
  customs: {},
  paper: null,
  tailored: [],
  aiStyle: null,
  cvLang: null,
  quickProgram: "",
};

export const STORE_KEY = "iwantwork-data";

export const useApp = create<State & Actions>()(
  persist(
    (set) => ({
      ...initial,
      setLang: (lang) => set({ lang }),
      giveConsent: () => set({ consentAt: new Date().toISOString() }),
      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      setStoryDraft: (storyDraft) => set({ storyDraft }),
      addUserText: (text) =>
        set((s) => (text.trim() && !s.userTexts.includes(text) ? { userTexts: [...s.userTexts, text].slice(-50) } : s)),
      setDraftProgram: (draftProgram) => set({ draftProgram }),
      setCv: (cv) => set({ cv: normalizeCv(cv) }),
      updateCv: (fn) => set((s) => (s.cv ? { cv: fn(s.cv) } : s)),
      replaceSentence: (ref, text) => set((s) => (s.cv ? { cv: setSentence(s.cv, ref, text) } : s)),
      // picking a template by hand leaves the AI Style
      // an AI style moves to the new template (its colour, fonts and shapes stay); ATS templates stay plain
      setTemplate: (template) => set((s) => ({ template, aiStyle: s.aiStyle && !isAts(template) ? { ...s.aiStyle, from: template } : null })),
      setFormat: (format) => set({ format, showPhoto: null }),
      setAccent: (accent) => set({ accent }),
      setShowPhoto: (showPhoto) => set({ showPhoto }),
      setCustom: (t, c) => set((s) => ({ customs: { ...s.customs, [t]: cleanCustom(t, c) } })),
      setPaper: (paper) => set({ paper }),
      saveTailored: (t) => set((s) => ({ tailored: [t, ...s.tailored.filter((x) => x.id !== t.id)].slice(0, 30) })),
      deleteTailored: (id) => set((s) => ({ tailored: s.tailored.filter((x) => x.id !== id) })),
      setAiStyle: (aiStyle) => set({ aiStyle: aiStyle && aiStyle.program.length <= 8000 ? { program: aiStyle.program, wish: aiStyle.wish.slice(0, 300), at: aiStyle.at, ...(aiStyle.from ? { from: aiStyle.from } : {}) } : null }),
      setCvLang: (cvLang) => set({ cvLang }),
      setQuickProgram: (quickProgram) => set({ quickProgram }),
      wipeAll: () => set({ ...initial }),
    }),
    {
      name: STORE_KEY,
      version: 6,
      // v1 → v2: sections "projects" and "activities" were added. v2 → v3 → v4 → v5: new template sets.
      migrate: (persisted) => {
        const s = persisted as State;
        const template = (OLD_TEMPLATES[s.template as string] ?? s.template ?? "classic") as TemplateId;
        // Customize choices of templates that no longer exist are dropped
        const customs = Object.fromEntries(Object.entries(s.customs ?? {}).filter(([k]) => !(k in OLD_TEMPLATES))) as State["customs"];
        // v6: languages saved under Skills move to a Languages list (normalizeCv), in tailored CVs too
        const tailored = (s.tailored ?? []).map((t) => ({ ...t, cv: normalizeCv(t.cv) }));
        return { ...s, template, customs, cv: s.cv ? normalizeCv(s.cv) : null, tailored } as State & Actions;
      },
      // On the server (and in `openui generate`) there is no localStorage: keep state in memory.
      storage: createJSONStorage(() =>
        typeof window !== "undefined"
          ? window.localStorage
          : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
    },
  ),
);

/** Removes every iwantwork key from this browser and resets the app. */
export function wipeAllData() {
  useApp.getState().wipeAll();
  useDraft.getState().reset();
  if (typeof window === "undefined") return;
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith("iwantwork")) window.localStorage.removeItem(key);
  }
  window.sessionStorage.clear();
}

/* ------------------------------------------------------------------ */
/* CV draft review: what the AI proposed and what the user picked.     */
/* ------------------------------------------------------------------ */

export type DraftData = {
  headline: string;
  summary: string[];
  experiences: { role: string; organization: string; period: string; location: string; bullets: string[] }[];
  education: { degree: string; school: string; period: string; details: string[] }[];
  skills: string[];
  /** Skill → category, when the AI grouped the skills. */
  skillCats?: Record<string, string>;
  missing: string[];
  extras: { title: string; items: string[] }[];
};

type DraftState = {
  data: DraftData | null;
  /** The draft as the AI wrote it (before the user filled any [blanks]). */
  base: DraftData | null;
  /** [blank] slot id (see lib/slots) → the user's own value, from the "missing info" form. */
  fills: Record<string, string>;
  setFills: (values: Record<string, string>) => void;
  /** Sentence key → the user pressed "Pakai". Keys: headline, sum.i, exp.i.b.j, edu.i.d.j, ext.i.k */
  used: Record<string, boolean>;
  /** Skill → ticked by the user. Nothing is ticked by default. */
  skills: Record<string, boolean>;
  /** Facts from the story the user added with "Add" (code only, see lib/story-facts), in order. */
  adds: { fact: StoryFact; to: FactTarget }[];
  addFact: (fact: StoryFact, to: FactTarget, key: string) => void;
  /** One-click CV: the program whose sentences and skills were already preselected (once). */
  presetFor: string | null;
  preset: (program: string, used: string[], skills: string[]) => void;
  setData: (data: DraftData, base?: DraftData) => void;
  toggleUsed: (key: string) => void;
  markUsed: (keys: string[]) => void;
  toggleSkill: (skill: string) => void;
  reset: () => void;
};

export const useDraft = create<DraftState>()(
  persist(
    (set) => ({
      data: null,
      base: null,
      fills: {},
      used: {},
      skills: {},
      adds: [],
      presetFor: null,
      preset: (program, keys, skills) =>
        set((s) => ({ presetFor: program, used: { ...s.used, ...Object.fromEntries(keys.map((k) => [k, true])) }, skills: { ...s.skills, ...Object.fromEntries(skills.map((k) => [k, true])) } })),
      // the added line is the user's own words: it is used in the CV right away
      addFact: (fact, to, key) => set((s) => ({ adds: [...s.adds, { fact, to }], used: { ...s.used, [key]: true } })),
      setData: (data, base) => set(base ? { data, base } : { data }),
      setFills: (values) => set((s) => ({ fills: { ...s.fills, ...values } })),
      toggleUsed: (key) => set((s) => ({ used: { ...s.used, [key]: !s.used[key] } })),
      markUsed: (keys) => set((s) => ({ used: { ...s.used, ...Object.fromEntries(keys.map((k) => [k, true])) } })),
      toggleSkill: (skill) => set((s) => ({ skills: { ...s.skills, [skill]: !s.skills[skill] } })),
      reset: () => set({ data: null, base: null, fills: {}, used: {}, skills: {}, adds: [], presetFor: null }),
    }),
    {
      name: "iwantwork-draft",
      storage: createJSONStorage(() =>
        typeof window !== "undefined"
          ? window.localStorage
          : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      ),
    },
  ),
);

/** Every sentence key of a draft, in reading order, with its text. */
export function draftSentences(d: DraftData): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  if (d.headline) out.push({ key: "headline", text: d.headline });
  d.summary.forEach((t, i) => out.push({ key: `sum.${i}`, text: t }));
  d.experiences.forEach((e, i) => e.bullets.forEach((t, j) => out.push({ key: `exp.${i}.b.${j}`, text: t })));
  d.education.forEach((e, i) => e.details.forEach((t, j) => out.push({ key: `edu.${i}.d.${j}`, text: t })));
  d.extras.forEach((x, i) => x.items.forEach((t, k) => out.push({ key: `ext.${i}.${k}`, text: t })));
  return out;
}

/* ------------------------------------------------------------------ */
/* CV editor: which sentence the AI rewrite cards apply to (in memory). */
/* ------------------------------------------------------------------ */

type EditorState = {
  target: SentenceRef | null;
  /** Bumped after a rewrite is applied, so the page can show a short confirmation. */
  appliedAt: number;
  setTarget: (ref: SentenceRef | null) => void;
  applyRewrite: (text: string) => void;
};

export const useEditor = create<EditorState>()((set, get) => ({
  target: null,
  appliedAt: 0,
  setTarget: (target) => set({ target }),
  applyRewrite: (text) => {
    const target = get().target;
    if (!target || !text.trim()) return;
    useApp.getState().replaceSentence(target, text.trim());
    set({ appliedAt: Date.now() });
  },
}));
