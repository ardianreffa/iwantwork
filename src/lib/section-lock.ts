/**
 * Sections a template always draws in the same place, whatever cv.order says (checked for all 12
 * templates by test:section-lock: moving one of these never changes the PDF, moving any other does).
 * The Section order list shows them first with a lock, and the page preview has no handle for them.
 */
import type { SectionKey } from "./cv";
import type { TemplateId } from "./store";

export const FIXED_SECTIONS: Partial<Record<TemplateId, SectionKey[]>> = {
  swissclean: ["summary"],
  accentgrid: ["summary", "experience", "education"],
  minimal: ["education", "skills"],
  sideprofile: ["summary", "skills"],
};

export const fixedSections = (t: string): SectionKey[] => FIXED_SECTIONS[t as TemplateId] ?? [];

/** The short note under the list, EN / ID. */
export function lockNote(t: string, lang: "en" | "id"): string {
  const en = lang === "en";
  switch (t) {
    case "swissclean":
      return en ? "In this template the Summary is always at the top." : "Di template ini Ringkasan selalu di atas.";
    case "accentgrid":
      return en ? "In this template the Summary, Experience and Education always keep their place." : "Di template ini Ringkasan, Pengalaman, dan Pendidikan selalu di tempatnya.";
    case "minimal":
      return en ? "In this template Education and Skills always stay in the left column." : "Di template ini Pendidikan dan Keahlian selalu di kolom kiri.";
    case "sideprofile":
      return en ? "In this template the Summary is always at the top and Skills always stay in the left column." : "Di template ini Ringkasan selalu di atas dan Keahlian selalu di kolom kiri.";
    default:
      return "";
  }
}

/** Writes a new order of the movable sections back into cv.order, the locked ones keep their indices. */
export function withMovable(order: SectionKey[], fixed: SectionKey[], movable: SectionKey[]): SectionKey[] {
  const out = [...order];
  let j = 0;
  for (let i = 0; i < out.length; i++) if (!fixed.includes(out[i])) out[i] = movable[j++];
  return out;
}
