/**
 * "CV check" facts, computed by code (no AI): empty sections, blanks to fill, bullets without a
 * result, likely typos and numbers that disagree. The AI only orders them and writes advice;
 * the counts on screen always come from here.
 */
import { findNumberConflicts } from "@/lib/consistency";
import { type Cv, type SentenceRef, splitSentences } from "@/lib/cv";
import { slotsOf } from "@/lib/slots";
import { spellHints } from "@/lib/spell";

export const CHECK_KINDS = ["empty", "placeholders", "noResults", "spelling", "numbers"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

export type CvCheckFacts = {
  counts: Record<CheckKind, number>;
  /** 0-100, from the counts. */
  health: number;
  /** Short examples for the AI (no personal data in a CV body). */
  examples: Record<CheckKind, string[]>;
  /** The first sentence to open for a fix. */
  firstRef: Partial<Record<CheckKind, SentenceRef>>;
  emptySections: string[];
};

/** A bullet "shows a result" when it has a number or a result word. */
const RESULT_RE = /\d|\b(naik|turun|meningkat\w*|menurun\w*|menghemat|mempercepat|berhasil|mencapai|increas\w*|reduc\w*|sav\w*|improv\w*|grew|grow\w*|achiev\w*|won|award\w*|juara|top|target)\b/i;

export function checkCv(cv: Cv, sources: string[] = []): CvCheckFacts {
  const examples: CvCheckFacts["examples"] = { empty: [], placeholders: [], noResults: [], spelling: [], numbers: [] };
  const firstRef: CvCheckFacts["firstRef"] = {};

  const emptySections: string[] = [];
  if (!cv.summary.trim()) emptySections.push("summary");
  if (!cv.experiences.length && !cv.extras.some((x) => x.items.length)) emptySections.push("experience");
  if (!cv.education.length) emptySections.push("education");
  if (!cv.skills.length) emptySections.push("skills");
  cv.experiences.forEach((e) => {
    if (!e.bullets.length) emptySections.push(`experience without duties: ${e.role || e.organization}`);
  });
  examples.empty = emptySections;

  const slots = slotsOf(cv);
  examples.placeholders = [...new Set(slots.map((s) => s.text))].slice(0, 4);

  const sentences: { ref: SentenceRef; text: string }[] = [];
  if (cv.headline) sentences.push({ ref: { kind: "headline" }, text: cv.headline });
  splitSentences(cv.summary).forEach((text, i) => sentences.push({ ref: { kind: "summary", i }, text }));
  cv.experiences.forEach((e) => e.bullets.forEach((text, i) => sentences.push({ ref: { kind: "bullet", id: e.id, i }, text })));
  cv.education.forEach((e) => e.details.forEach((text, i) => sentences.push({ ref: { kind: "edu", id: e.id, i }, text })));
  cv.extras.forEach((x) => x.items.forEach((text, i) => sentences.push({ ref: { kind: "extra", id: x.id, i }, text })));

  const firstSlot = sentences.find((s) => slotsOf(s.text).length);
  if (firstSlot) firstRef.placeholders = firstSlot.ref;

  const noResults = sentences.filter((s) => s.ref.kind === "bullet" && !RESULT_RE.test(s.text) && !slotsOf(s.text).length);
  examples.noResults = noResults.slice(0, 3).map((s) => s.text);
  if (noResults[0]) firstRef.noResults = noResults[0].ref;

  let spelling = 0;
  for (const s of sentences) {
    const hints = spellHints(s.text, sources);
    if (!hints.length) continue;
    spelling += hints.length;
    firstRef.spelling ??= s.ref;
    examples.spelling.push(...hints.map((h) => `${h.wrong} → ${h.right}`));
  }
  examples.spelling = examples.spelling.slice(0, 5);

  const conflicts = findNumberConflicts(cv);
  examples.numbers = conflicts.map((c) => `${c.summary} (summary) vs ${c.body} (body)`);
  if (conflicts.length) firstRef.numbers = { kind: "summary", i: 0 };

  const counts: Record<CheckKind, number> = {
    empty: emptySections.length,
    placeholders: slots.length,
    noResults: noResults.length,
    spelling,
    numbers: conflicts.length,
  };
  const health = Math.max(0, Math.min(100, 100 - counts.empty * 10 - counts.placeholders * 4 - counts.noResults * 3 - counts.spelling * 3 - counts.numbers * 8));
  return { counts, health, examples, firstRef, emptySections };
}
