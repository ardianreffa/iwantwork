"use client";

/**
 * Shared state of the design editor (the side panel and the editor on the page): the style being
 * edited, undo/redo over the program text, the selection, and the notes about colours the reader
 * adjusted. Every edit goes through commit(): style → OpenUI Lang program → reader → saved.
 */
import { useMemo } from "react";
import { create } from "zustand";

import { type AiStyle, contrast, isAiLayout, programFromStyle, startStyle, styleFromProgram } from "./ai-style";
import { DEFAULT_FONT } from "./cv-style";
import { later } from "./later";
import { type TemplateId, useApp } from "./store";

export type Editable = Omit<AiStyle, "fixes">;
export type Selection = { kind: "shape"; i: number } | { kind: "qr" } | { kind: "name" } | { kind: "photo" } | null;
/** A colour the reader changed so text stays readable: shown as before → after. */
export type Adjust = { what: "name" | "headings" | "accent" | "shape"; before: string; after: string; lighter: boolean; index?: number; ratio?: number };

type UiState = {
  past: (string | null)[];
  future: (string | null)[];
  selected: Selection;
  adjust: Adjust[];
  /** the style shown while a colour picker or slider is still moving (written when it settles) */
  draft: Editable | null;
  select: (s: Selection) => void;
  /** what the toolbar formats: chosen there, or by clicking that kind of text on the page */
  textTarget: "name" | "headings" | "body";
  setTextTarget: (t: "name" | "headings" | "body") => void;
};
export const useDesignUi = create<UiState>()((set) => ({
  past: [],
  future: [],
  selected: null,
  adjust: [],
  draft: null,
  select: (selected) => set({ selected }),
  textTarget: "name",
  setTextTarget: (textTarget) => set({ textTarget }),
}));

const HISTORY = 60;

function save(program: string | null) {
  const app = useApp.getState();
  const cur = app.aiStyle;
  app.setAiStyle(program ? { program, wish: cur?.wish ?? "", at: new Date().toISOString(), from: cur?.from ?? (app.template as TemplateId) } : null);
}

/** Saves a new program (or none = the template as it is) as one undo step. */
export function writeProgram(program: string | null) {
  const cur = useApp.getState().aiStyle?.program ?? null;
  if (cur === program) return;
  useDesignUi.setState((s) => ({ past: [...s.past, cur].slice(-HISTORY), future: [] }));
  save(program);
}
export function undo() {
  const { past } = useDesignUi.getState();
  if (!past.length) return;
  const cur = useApp.getState().aiStyle?.program ?? null;
  const prev = past[past.length - 1];
  useDesignUi.setState((s) => ({ past: s.past.slice(0, -1), future: [cur, ...s.future].slice(0, HISTORY), adjust: [], draft: null, selected: null }));
  save(prev);
}
export function redo() {
  const { future } = useDesignUi.getState();
  if (!future.length) return;
  const cur = useApp.getState().aiStyle?.program ?? null;
  const next = future[0];
  useDesignUi.setState((s) => ({ future: s.future.slice(1), past: [...s.past, cur].slice(-HISTORY), adjust: [], draft: null, selected: null }));
  save(next);
}
/** Back to the template as it is: no program (one undo step). */
export function resetDesign() {
  useDesignUi.setState({ adjust: [], draft: null, selected: null });
  writeProgram(null);
}

/** The style being edited: the saved program read by the reader, or the template as it is. */
export function useEditable(): { style: AiStyle | null; base: Editable | null; shown: Editable | null } {
  const template = useApp((s) => s.template) as TemplateId;
  const accent = useApp((s) => s.accent);
  const font = useApp((s) => s.customs[s.template]?.font ?? DEFAULT_FONT[s.template]);
  const program = useApp((s) => s.aiStyle?.program ?? "");
  const draft = useDesignUi((s) => s.draft);
  const style = useMemo(() => (program ? styleFromProgram(program, { layout: template, accent }, { layout: template, own: true }) : null), [program, template, accent]);
  const base = useMemo((): Editable | null => {
    if (!isAiLayout(template)) return null;
    if (style) return style;
    const f = font === "display" || font === "serif" || font === "tinos" || font === "arimo" ? font : "display";
    return startStyle(template, accent, f);
  }, [style, template, accent, font]);
  return { style, base, shown: draft && base && draft.layout === base.layout ? draft : base };
}

/**
 * Writes an edited style: program → reader (which keeps every rule) → the checked program is
 * saved, so what is saved = what is shown = what the PDF draws. `wait` (ms) for pickers and
 * sliders: the draft shows at once, the program is written once they settle.
 */
export function commit(next: Editable, wait = 0) {
  useDesignUi.setState({ draft: next });
  later(
    "design-edit",
    () => {
      const app = useApp.getState();
      const checked = styleFromProgram(programFromStyle(next), { layout: app.template, accent: app.accent }, { layout: app.template, own: true });
      useDesignUi.setState({ draft: null, adjust: checked ? adjustments(next, checked) : [] });
      writeProgram(checked ? programFromStyle(checked) : null);
    },
    wait,
  );
}

const lighterThan = (a: string, b: string) => contrast(a, "#000000") > contrast(b, "#000000");
function adjustments(asked: Editable, got: AiStyle): Adjust[] {
  const out: Adjust[] = [];
  const add = (what: Adjust["what"], before: string | undefined, after: string | undefined, index?: number) => {
    if (before && after && before.toLowerCase() !== after.toLowerCase()) out.push({ what, before, after, lighter: lighterThan(after, before), index });
  };
  add("accent", asked.accent, got.accent);
  add("name", asked.text.name?.color, got.text.name?.color);
  add("headings", asked.text.headings?.color, got.text.headings?.color);
  // the user's own colour, kept: only a warning when it is hard to read on what it sits on
  for (const w of got.lowContrast ?? []) {
    const c = got.text[w.target]?.color ?? "";
    out.push({ what: w.target, before: c, after: c, lighter: false, ratio: w.ratio });
  }
  // a shape over the text area made paler (before / after = opacity)
  (asked.free ?? []).forEach((f, i) => {
    const g = got.free[i];
    if (g && g.opacity < f.opacity - 0.001) out.push({ what: "shape", before: String(f.opacity), after: String(g.opacity), lighter: true, index: i });
  });
  return out;
}
