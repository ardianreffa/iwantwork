/**
 * The CV summary is ONE paragraph of 2-3 sentences, a profile (role, years of experience, a
 * result or two), never a list of achievement points. The AI is told so; this code makes it so:
 * points are joined into a paragraph, a summary without any profile sentence gets one made from
 * the draft, and the years of experience are counted from the job dates (the same number as the
 * StatTile on /result), never the AI's guess.
 */
import { splitSentences } from "./cv";
import { experienceYears } from "./cv-stats";
import type { CvLang } from "./cv-lang";
import type { DraftData } from "./store";

const EN_UNITS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const ID_UNITS = "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas".split(" ");
const ID_TEENS = "dua tiga empat lima enam tujuh delapan sembilan".split(" ");

/** "four" → 4, "empat" → 4, "dua belas" → 12, "dua puluh" → 20; null when it is not a number word (one–twenty). */
export function numberWordValue(word: string): number | null {
  const w = word.trim().toLowerCase().replace(/\s+/g, " ");
  const en = EN_UNITS.indexOf(w);
  if (en >= 0) return en + 1;
  const id = ID_UNITS.indexOf(w);
  if (id >= 0) return id + 1;
  const m = /^(\p{L}+) (belas|puluh)$/u.exec(w);
  if (m) {
    const i = ID_TEENS.indexOf(m[1]);
    if (i >= 0 && m[2] === "belas") return i + 12;
    if (m[1] === "dua" && m[2] === "puluh") return 20;
    if (m[1] === "sepuluh") return null;
  }
  return null;
}

const NUMW = [...EN_UNITS, "(?:dua|tiga|empat|lima|enam|tujuh|delapan|sembilan) belas", "dua puluh", ...ID_UNITS].sort((a, b) => b.length - a.length).join("|");
// "N years" is what an AI writes when told the app fills the number in
const NUM = `(?:\\d{1,2}|[NX]|${NUMW})`;
const QUAL = "(?:more than|over|almost|nearly|about|around|approximately|roughly|close to|at least|lebih dari|lebih|hampir|sekitar|kurang lebih|sekurangnya|minimal)";
const GAP = "(?:\\s+[\\p{L}-]+)";

const YEARS_PATTERNS: { re: RegExp; to: (m: RegExpExecArray, y: number) => string }[] = [
  // "more than four years of (hands-on) experience", "5+ years' experience"
  { re: new RegExp(`\\b(?:${QUAL}\\s+)?${NUM}\\+?[\\s-]+(?:years?|yrs?)(['’]?)((?:\\s+of)?${GAP}{0,3}?\\s+(?:experience|expertise)\\b)`, "giu"), to: (m, y) => `${y} ${y === 1 ? "year" : "years"}${m[1]}${m[2]}` },
  // "experience of over six years"
  { re: new RegExp(`\\b(experience\\s+(?:of|for))\\s+(?:${QUAL}\\s+)?${NUM}\\+?\\s+years?`, "giu"), to: (m, y) => `${m[1]} ${y} ${y === 1 ? "year" : "years"}` },
  // "lebih dari empat tahun pengalaman", "5 tahun berpengalaman"
  { re: new RegExp(`\\b(?:${QUAL}\\s+)?${NUM}\\+?\\s+tahun(${GAP}{0,2}?\\s+(?:pengalaman|berpengalaman)\\b)`, "giu"), to: (m, y) => `${y} tahun${m[1]}` },
  // "pengalaman selama lebih dari enam tahun", "berpengalaman 6 tahun"
  { re: new RegExp(`\\b(pengalaman|berpengalaman)\\s+(?:selama\\s+)?(?:${QUAL}\\s+)?${NUM}\\+?\\s+tahun`, "giu"), to: (m, y) => `${m[1]} ${y} tahun` },
];

/** The years of experience a sentence states are replaced by the number counted from the dates. */
export function fixExperienceYears(sentence: string, years: number): string {
  if (years < 1) return sentence;
  let s = sentence;
  for (const p of YEARS_PATTERNS) s = s.replace(p.re, (...a) => p.to(a as unknown as RegExpExecArray, years));
  return s;
}

// who the user is: years of work, experience, or (for a new graduate) the degree
const PROFILE_EN = /\b(years?|yrs?|experience[d]?|graduate|graduated|background)\b/i;
const PROFILE_ID = /\b(tahun|pengalaman|berpengalaman|lulusan|fresh graduate)\b/i;
export const isProfileSentence = (s: string) => PROFILE_EN.test(s) || PROFILE_ID.test(s);

const stripPoint = (s: string) => s.replace(/^\s*(?:[-*•·–—]|\d+[.)])\s+/, "").trim();
const asSentence = (s: string) => (/[.!?]["”')]*$/.test(s) ? s : `${s}.`);

/** The profile sentence the code writes when the AI wrote only achievements. */
function profileSentence(d: DraftData, years: number, lang: CvLang): string {
  const head = d.headline.trim();
  if (!head) return "";
  if (years > 0) return lang === "en" ? `${head} with ${years} ${years === 1 ? "year" : "years"} of experience.` : `${head} dengan pengalaman ${years} tahun.`;
  const e = d.education.find((x) => x.degree.trim() && x.school.trim());
  if (e) return lang === "en" ? `${head} with a ${e.degree.trim()} from ${e.school.trim()}.` : `${head} lulusan ${e.degree.trim()} ${e.school.trim()}.`;
  return "";
}

/** Facts the story gave, as plain sentences the code can write: the main skills, the degree. */
function factSentences(d: DraftData, lang: CvLang): string[] {
  const out: string[] = [];
  const skills = d.skills.map((x) => x.trim()).filter(Boolean).slice(0, 4);
  if (skills.length >= 2) out.push(lang === "en" ? `Key skills: ${skills.join(", ")}.` : `Keahlian utama: ${skills.join(", ")}.`);
  const e = d.education.find((x) => x.degree.trim() && x.school.trim());
  if (e) out.push(lang === "en" ? `Holds a ${e.degree.trim()} from ${e.school.trim()}.` : `Lulusan ${e.degree.trim()} ${e.school.trim()}.`);
  return out;
}

/**
 * The summary as one paragraph of 2-3 sentences: points joined, years counted by code, a profile
 * sentence first when the AI sent only achievements. Achievements stay in their jobs. When the AI's
 * sentences are too few, or the honesty check flags so many that fewer than 2 would stay in the CV,
 * the code completes the summary from facts of the story (the main skills, the degree).
 */
export function shapeSummary(d: DraftData, lang: CvLang, clean?: (sentence: string) => boolean): DraftData {
  if (!d.summary.length) return d;
  const shaped = shapeAi(d, lang, clean);
  const ok = (s: string) => !clean || clean(s);
  const good = shaped.summary.filter(ok);
  if (good.length >= 2) return shaped;
  const known = new Set(shaped.summary);
  const extras = factSentences(d, lang).filter((x) => !known.has(x) && ok(x)).slice(0, 2 - good.length);
  if (!extras.length) return shaped;
  // clean sentences first (the profile stays first), the facts the code added, then the flagged ones for the user to review
  return { ...shaped, summary: [...good, ...extras, ...shaped.summary.filter((x) => !ok(x))].slice(0, 3) };
}

function shapeAi(d: DraftData, lang: CvLang, clean?: (sentence: string) => boolean): DraftData {
  if (!d.summary.length) return d;
  const years = experienceYears(d).years;
  const sentences = d.summary
    .join("\n")
    .split(/\n+|\s[•·]\s/)
    .map(stripPoint)
    .filter(Boolean)
    .flatMap((p) => splitSentences(asSentence(p)))
    .map((s) => fixExperienceYears(s, years));
  if (!sentences.length) return d;
  const first = profileSentence(d, years, lang);
  // a profile sentence the honesty check flags is not in the CV until the user confirms it, so it
  // does not count as the profile: the code-made one goes first (and replaces a flagged twin)
  const usable = (s: string) => isProfileSentence(s) && (!clean || clean(s));
  if (first && !sentences.some(usable)) {
    const rest = sentences.filter((s) => !(isProfileSentence(s) && /\b(\d+|years?|tahun)\b/i.test(s) && s.includes(String(years))));
    return { ...d, summary: [first, ...rest].slice(0, 3) };
  }
  return { ...d, summary: sentences.slice(0, 3) };
}
