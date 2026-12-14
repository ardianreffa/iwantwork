/**
 * Everything the app knows about the user, kept ONLY in this browser (localStorage).
 * There is no server database. "Hapus semua data saya" wipes this store.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { type Cv, EMPTY_PROFILE, type Profile, type SentenceRef, setSentence } from "./cv";

export type Lang = "id" | "en";
export type TemplateId = "classic" | "modern" | "compact" | "creative";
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
  wipeAll: () => void;
};

const initial: State = {
  lang: "id",
  consentAt: null,
  profile: EMPTY_PROFILE,
  userTexts: [],
  storyDraft: "",
  draftProgram: "",
  cv: null,
  template: "classic",
  format: "id",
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
      setCv: (cv) => set({ cv }),
      updateCv: (fn) => set((s) => (s.cv ? { cv: fn(s.cv) } : s)),
      replaceSentence: (ref, text) => set((s) => (s.cv ? { cv: setSentence(s.cv, ref, text) } : s)),
      setTemplate: (template) => set({ template }),
      setFormat: (format) => set({ format }),
      wipeAll: () => set({ ...initial }),
    }),
    {
      name: STORE_KEY,
      version: 1,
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
  if (typeof window === "undefined") return;
  for (const key of Object.keys(window.localStorage)) {
    if (key.startsWith("iwantwork")) window.localStorage.removeItem(key);
  }
  window.sessionStorage.clear();
}
