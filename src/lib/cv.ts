/**
 * The structured CV and helpers to read/change one sentence of it.
 * All of this lives only in the browser (see src/lib/store.ts).
 */
import { languageCode } from "./story-facts";
import type { Links } from "./links";

export type SectionKey = "summary" | "experience" | "education" | "skills" | "projects" | "activities" | "extras";

/** Default reading order; the user can change it in the editor. */
export const DEFAULT_ORDER: SectionKey[] = ["summary", "experience", "education", "skills", "projects", "activities", "extras"];

export type ExtraKind = "projects" | "activities" | "other";

/** Which section a list belongs to, from its title (ID or EN). */
export function classifyExtra(title: string): ExtraKind {
  const t = title.toLowerCase();
  if (/proyek|project|portofolio|portfolio/.test(t)) return "projects";
  if (/kegiatan|organisasi|organi[sz]ation|activit|volunt|relawan|kepanitiaan|komunitas|community|leadership|kepemimpinan|ekstrakurikuler/.test(t)) return "activities";
  return "other";
}

/** Older saved data: add missing sections to the order and a kind to each list. */
export function normalizeCv(cv: Cv): Cv {
  const order = cv.order.filter((k) => DEFAULT_ORDER.includes(k));
  for (const k of DEFAULT_ORDER) {
    if (!order.includes(k)) {
      // put new sections where they sit in the default order
      const before = DEFAULT_ORDER.slice(0, DEFAULT_ORDER.indexOf(k)).filter((x) => order.includes(x)).pop();
      order.splice(before ? order.indexOf(before) + 1 : order.length, 0, k);
    }
  }
  return splitLanguages({ ...cv, order, extras: cv.extras.map((x) => ({ ...x, kind: x.kind ?? classifyExtra(x.title) })) });
}

// Language names (Indonesian and English spellings) and level words that may follow them.
const LANG_NAMES =
  "indonesia|indonesian|inggris|english|mandarin|chinese|tionghoa|kanton|cantonese|hokkien|jepang|japanese|korea|korean|arab|arabic|melayu|malay|thai|thailand|vietnam|vietnamese|tagalog|filipino|spanyol|spanish|prancis|perancis|french|jerman|german|belanda|dutch|italia|italian|portugis|portuguese|rusia|russian|hindi|tamil|jawa|javanese|sunda|sundanese|turki|turkish";
const LANG_LEVEL =
  "native|fluent|fasih|lancar|aktif|pasif|dasar|menengah|mahir|basic|beginner|elementary|intermediate|advanced|upper|proficient|professional|working|conversational|business|bilingual|mother|tongue|ibu|asli|penutur|bahasa|first|language|itp|ibt|pbt|percakapan|lisan|tulisan|written|spoken|level|good|excellent|baik|cukup|sangat";
const LANGUAGE_RE = new RegExp(
  `^(?:bahasa\\s+)?(?:${LANG_NAMES})(?:\\s+language)?(?:\\s*(?:[(:,–—-]|\\s)\\s*(?:(?:${LANG_LEVEL}|[a-c][12]|toefl|ielts|toeic|jlpt|hsk|topik|n[1-5]|\\d+(?:[.,]\\d+)?|[/&+()\\s,.-])+))?\\)?$`,
  "i",
);

/** "Bahasa Inggris (aktif)", "English – fluent", "Japanese (JLPT N3)" → true; "Java", "English Teaching" → false. */
export const isLanguageName = (s: string) => LANGUAGE_RE.test(s.trim());

// "Bahasa Indonesia (bahasa ibu)" and "Indonesian (native)" are the same language
const langKey = (s: string) => languageCode(s) ?? s.toLowerCase().replace(/[(:,–—-].*$/, "").trim();
export function dedupeLanguages(items: string[]) {
  const out: string[] = [];
  for (const it of items) {
    const j = out.findIndex((o) => langKey(o) === langKey(it) && isLanguageName(o) && isLanguageName(it));
    if (j < 0) out.push(it);
    else if (it.length > out[j].length) out[j] = it;
  }
  return out;
}

const LANG_LIST_TITLE = /^(bahasa|languages?|kemampuan bahasa|language skills)$/i;

/**
 * Languages do not belong in Skills: they are moved to a "Bahasa" / "Languages" list (an existing
 * one when there is, otherwise a new one titled in the CV's own language).
 */
export function splitLanguages(cv: Cv): Cv {
  const langs = cv.skills.filter(isLanguageName);
  if (!langs.length) return cv;
  const skills = cv.skills.filter((s) => !isLanguageName(s));
  const existing = cv.extras.find((x) => LANG_LIST_TITLE.test(x.title.trim()));
  // "Bahasa Inggris" and "Bahasa Inggris (aktif)" are one language: keep the one with the level
  const add = (items: string[]) => dedupeLanguages([...items, ...langs]);
  if (existing) return { ...cv, skills, extras: cv.extras.map((x) => (x === existing ? { ...x, items: add(x.items) } : x)) };
  const indonesian = langs.some((l) => /^bahasa\b/i.test(l)) || /\b(dan|dengan|untuk|yang)\b/i.test(cv.summary);
  return { ...cv, skills, extras: [...cv.extras, { id: `lang-${langs.length}-${skills.length}`, title: indonesian ? "Bahasa" : "Languages", items: dedupeLanguages(langs), kind: "other" }] };
}

export type Experience = {
  id: string;
  role: string;
  organization: string;
  period: string;
  location: string;
  bullets: string[];
};

export type Education = {
  id: string;
  degree: string;
  school: string;
  period: string;
  details: string[];
};

/** Any other list section: certifications, projects, languages, volunteering… */
export type Extra = { id: string; title: string; items: string[]; kind?: ExtraKind };

export type Cv = {
  headline: string;
  summary: string;
  experiences: Experience[];
  education: Education[];
  skills: string[];
  /** Skill → its category ("Iklan digital"), made by the AI in the draft, editable in Edit. */
  skillCats?: Record<string, string>;
  extras: Extra[];
  order: SectionKey[];
};

/** More skills than this are shown grouped by category, one line per category. */
export const SKILL_GROUP_MIN = 8;

/**
 * Skills grouped by category in the order they first appear, or null when there are 8 skills or
 * fewer or none has a category. Skills without one go under `other`.
 */
export function skillGroups(cv: Cv, other: string): { name: string; items: string[] }[] | null {
  const cats = cv.skillCats ?? {};
  if (cv.skills.length <= SKILL_GROUP_MIN || !cv.skills.some((s) => cats[s]?.trim())) return null;
  const groups: { name: string; items: string[] }[] = [];
  for (const s of cv.skills) {
    const name = cats[s]?.trim() || other;
    const g = groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (g) g.items.push(s);
    else groups.push({ name, items: [s] });
  }
  // "other" last
  return [...groups.filter((g) => g.name !== other), ...groups.filter((g) => g.name === other)];
}

export type Profile = {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  birthDate: string;
  /** Small JPEG data URL, only used by the Indonesian CV format. */
  photo: string;
  /** LinkedIn, GitHub, portfolio… (optional; older saved profiles have none). */
  links?: Links;
};

export const EMPTY_PROFILE: Profile = {
  fullName: "",
  email: "",
  phone: "",
  city: "",
  address: "",
  birthDate: "",
  photo: "",
  links: {},
};

export const emptyCv = (): Cv => ({
  headline: "",
  summary: "",
  experiences: [],
  education: [],
  skills: [],
  extras: [],
  order: [...DEFAULT_ORDER],
});

export const newId = () => Math.random().toString(36).slice(2, 10);

/** Split a paragraph into sentences (keeps the end punctuation). */
export function splitSentences(text: string): string[] {
  return (text || "")
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\[\d"“])/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Points at one editable sentence of the CV. */
export type SentenceRef =
  | { kind: "headline" }
  | { kind: "summary"; i: number }
  | { kind: "bullet"; id: string; i: number }
  | { kind: "edu"; id: string; i: number }
  | { kind: "extra"; id: string; i: number };

export const refKey = (r: SentenceRef) =>
  r.kind === "headline" ? "headline" : r.kind === "summary" ? `summary.${r.i}` : `${r.kind}.${r.id}.${r.i}`;

export function getSentence(cv: Cv, r: SentenceRef): string | undefined {
  switch (r.kind) {
    case "headline":
      return cv.headline;
    case "summary":
      return splitSentences(cv.summary)[r.i];
    case "bullet":
      return cv.experiences.find((e) => e.id === r.id)?.bullets[r.i];
    case "edu":
      return cv.education.find((e) => e.id === r.id)?.details[r.i];
    case "extra":
      return cv.extras.find((e) => e.id === r.id)?.items[r.i];
  }
}

/** Returns a new CV with the sentence replaced (or removed when text is null). */
export function setSentence(cv: Cv, r: SentenceRef, text: string | null): Cv {
  const edit = (list: string[], i: number) => {
    const next = [...list];
    if (text === null) next.splice(i, 1);
    else next[i] = text;
    return next;
  };
  switch (r.kind) {
    case "headline":
      return { ...cv, headline: text ?? "" };
    case "summary":
      return { ...cv, summary: edit(splitSentences(cv.summary), r.i).join(" ") };
    case "bullet":
      return {
        ...cv,
        experiences: cv.experiences.map((e) => (e.id === r.id ? { ...e, bullets: edit(e.bullets, r.i) } : e)),
      };
    case "edu":
      return {
        ...cv,
        education: cv.education.map((e) => (e.id === r.id ? { ...e, details: edit(e.details, r.i) } : e)),
      };
    case "extra":
      return { ...cv, extras: cv.extras.map((e) => (e.id === r.id ? { ...e, items: edit(e.items, r.i) } : e)) };
  }
}

/** Placeholders like [jumlah] or [nama bank] that the user still has to fill in. */
export const PLACEHOLDER_RE = /\[[^\]\n]{1,60}\]/g;

export type PlaceholderHit = { where: string; text: string; placeholders: string[]; ref?: SentenceRef };

/** Every CV field that still contains a [placeholder], with a human label of where it is. */
export function findPlaceholders(cv: Cv, labels: Record<string, string>): PlaceholderHit[] {
  const hits: PlaceholderHit[] = [];
  const check = (where: string, text: string, ref?: SentenceRef) => {
    const found = text.match(PLACEHOLDER_RE);
    if (found) hits.push({ where, text, placeholders: [...new Set(found)], ref });
  };
  check(labels.headline, cv.headline, { kind: "headline" });
  splitSentences(cv.summary).forEach((s, i) => check(labels.summary, s, { kind: "summary", i }));
  for (const e of cv.experiences) {
    const name = e.role || e.organization || labels.experience;
    check(`${labels.experience}: ${name}`, [e.role, e.organization, e.period, e.location].join(" · "));
    e.bullets.forEach((b, i) => check(`${labels.experience}: ${name}`, b, { kind: "bullet", id: e.id, i }));
  }
  for (const e of cv.education) {
    const name = e.degree || e.school || labels.education;
    check(`${labels.education}: ${name}`, [e.degree, e.school, e.period].join(" · "));
    e.details.forEach((d, i) => check(`${labels.education}: ${name}`, d, { kind: "edu", id: e.id, i }));
  }
  cv.skills.forEach((s) => check(labels.skills, s));
  for (const x of cv.extras) {
    check(x.title, x.title);
    x.items.forEach((it, i) => check(x.title, it, { kind: "extra", id: x.id, i }));
  }
  return hits;
}

/** Plain text of the whole CV body (no personal data), used as AI context. */
export function cvToPlainText(cv: Cv): string {
  const lines: string[] = [];
  if (cv.headline) lines.push(cv.headline);
  if (cv.summary) lines.push(cv.summary);
  for (const e of cv.experiences) {
    lines.push([e.role, e.organization, e.period].filter(Boolean).join(" | "));
    e.bullets.forEach((b) => lines.push(`- ${b}`));
  }
  for (const e of cv.education) {
    lines.push([e.degree, e.school, e.period].filter(Boolean).join(" | "));
    e.details.forEach((d) => lines.push(`- ${d}`));
  }
  if (cv.skills.length) lines.push(cv.skills.join(", "));
  for (const x of cv.extras) lines.push(`${x.title}: ${x.items.join("; ")}`);
  return lines.join("\n");
}

/** Inverse of refKey, for links like /cv?focus=bullet.ab12cd.0 */
export function parseRefKey(key: string | null): SentenceRef | null {
  if (!key) return null;
  if (key === "headline") return { kind: "headline" };
  const parts = key.split(".");
  if (parts[0] === "summary" && parts.length === 2) return { kind: "summary", i: Number(parts[1]) };
  if (["bullet", "edu", "extra"].includes(parts[0]) && parts.length === 3) {
    return { kind: parts[0] as "bullet" | "edu" | "extra", id: parts[1], i: Number(parts[2]) };
  }
  return null;
}


/**
 * The phone number as printed in the CV. A number written with its country code but without
 * the "+" ("62 812-3456-7890") gets it back ("+62 812-3456-7890"); "0812…" and numbers
 * that already have a "+" stay exactly as typed.
 */
export function displayPhone(phone: string) {
  const p = phone.trim();
  if (!p || p.includes("+")) return p;
  // Southeast Asia, Australia, UK, US/Canada country codes, followed by a full number
  const m = /^\(?(62|60|65|63|66|84|855|856|95|673|670|61|44|1)\)?[\s.-]?(\d[\d\s().-]{6,})$/.exec(p);
  if (!m || p.startsWith("0")) return p;
  // "1" only for a full North American number (10 digits after it)
  if (m[1] === "1" && m[2].replace(/\D/g, "").length !== 10) return p;
  return p.startsWith("(") ? `+${m[1]} ${m[2].trim()}` : `+${p}`;
}
