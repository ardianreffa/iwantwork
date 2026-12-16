/**
 * Tidying a dictated answer. Speech recognition set to one language mishears words of the other
 * ("sequel" for SQL, "power bee eye" for Power BI). The AI proposes heard → meant pairs; this
 * file keeps only the pairs that fix a mis-hearing and adds nothing new:
 * - "heard" must be in the answer, word for word;
 * - every word of "meant" must come from "heard" itself or from the CV, the job post or the
 *   question (the vocabulary the user was talking about);
 * - no new numbers, no longer phrases, no personal-data tokens.
 * The user then picks which pairs to apply.
 */

import { wordFamily } from "./honesty";

export type DictationFix = { heard: string; meant: string };

const WORD = /[\p{L}\p{N}]+(?:[.+#'’-][\p{L}\p{N}]+)*[+#]*/gu;
const words = (s: string) => (s.toLowerCase().match(WORD) ?? []).map((w) => w.normalize("NFKD").replace(/[̀-ͯ]/g, ""));
const letters = (s: string) => words(s).join("");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word, case-insensitive pattern for a phrase; spaces match any run of spaces. */
function phraseRe(heard: string) {
  const body = heard.trim().split(/\s+/).map(escape).join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu");
}

export const MAX_FIXES = 10;

export function validFixes(fixes: DictationFix[], answer: string, sources: string[]): DictationFix[] {
  // other forms of the same word count too: insights → insight, stakeholders → stakeholder
  const vocab = new Set(sources.flatMap(words).flatMap((w) => [w, wordFamily(w)]));
  const seen = new Set<string>();
  const out: DictationFix[] = [];
  for (const f of fixes) {
    const heard = String(f?.heard ?? "").trim();
    const meant = String(f?.meant ?? "").trim();
    if (!heard || !meant || heard === meant) continue;
    if (/\[|\]/.test(heard + meant)) continue; // personal-data tokens stay as they are
    if (heard.length > 60 || meant.length > 60) continue;
    if (!phraseRe(heard).test(answer)) continue;
    const hw = words(heard);
    const mw = words(meant);
    if (!mw.length || mw.length > 5 || mw.length > hw.length + 1) continue;
    // numbers are facts: the same digits, or none
    const digits = (s: string) => (s.match(/\d+/g) ?? []).join(",");
    if (digits(meant) !== digits(heard)) continue;
    // a spacing or capital-letter fix ("dash board" → "dashboard", "sql" → "SQL") is always fine;
    // otherwise every new word must be one the user's CV, the job post or the question uses
    const sameLetters = letters(heard) === letters(meant);
    if (!sameLetters && !mw.every((w) => hw.includes(w) || vocab.has(w) || vocab.has(wordFamily(w)))) continue;
    const key = heard.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ heard, meant });
    if (out.length >= MAX_FIXES) break;
  }
  return out;
}

/** Applies the chosen pairs (every occurrence, whole words, any capitalisation). */
export function applyFixes(answer: string, fixes: DictationFix[]) {
  return fixes.reduce((text, f) => text.replace(phraseRe(f.heard), f.meant), answer);
}
