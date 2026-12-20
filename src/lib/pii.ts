/**
 * Hide personal data before text goes to the AI, and put it back afterwards — both in the browser.
 * The AI only ever sees tokens like [NAMA].
 */
import type { Profile } from "./cv";
import { filledLinks } from "./links";

export const PII_TOKENS = {
  name: "[NAMA]",
  phone: "[HP]",
  email: "[EMAIL]",
  address: "[ALAMAT]",
  birthDate: "[TGL_LAHIR]",
  link: "[LINK]",
  city: "[KOTA]",
} as const;

/** What the AI writes where it speaks to the candidate: the browser puts the first name there (never sent to the AI). */
export const NAME_TOKEN = "{nama}";

/** The name the interviewer uses for the candidate: the first word of the full name ("" without a name). */
export const firstName = (profile: Pick<Profile, "fullName">) => profile.fullName.trim().split(/\s+/)[0] ?? "";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Profile links (LinkedIn, GitHub, Behance, Dribbble…) say who someone is: never sent to the AI.
const PROFILE_URL_RE = /\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|instagram\.com)\/[^\s,;)]+/gi;
// 9+ digits, optionally with +, spaces, dots, dashes or brackets: Indonesian and international numbers.
// a US number may start with its area code in brackets: (614) 555-0106
export const PHONE_RE = /(?:\+\d|\(\d|\b\d)[\d\s().-]{7,}\d\b/g;

/** Only emails and phone numbers: also run on the server as a second safety net. */
export function redactContactPatterns(text: string): string {
  return text
    .replace(PROFILE_URL_RE, PII_TOKENS.link)
    .replace(EMAIL_RE, PII_TOKENS.email)
    // not an amount of money ("Rp 150.000.000")
    .replace(PHONE_RE, (m, at: number, all: string) => (m.replace(/\D/g, "").length >= 9 && !/(?:rp\.?|idr|usd|\$)\s*$/i.test(all.slice(Math.max(0, at - 5), at)) ? PII_TOKENS.phone : m));
}

export function redact(text: string, profile: Profile): string {
  let out = text;
  const exact: [string, string][] = [
    [profile.address, PII_TOKENS.address],
    [profile.email, PII_TOKENS.email],
    [profile.phone, PII_TOKENS.phone],
    [profile.birthDate, PII_TOKENS.birthDate],
    [profile.fullName, PII_TOKENS.name],
    [profile.city, PII_TOKENS.city],
  ];
  // the user's own links, with or without https:// and www.
  for (const l of filledLinks(profile.links)) {
    const bare = l.url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
    exact.unshift([l.url, PII_TOKENS.link], [bare, PII_TOKENS.link]);
  }
  for (const [value, token] of exact) {
    const v = value?.trim();
    if (v && v.length >= 3) out = out.replace(new RegExp(escapeRe(v), "gi"), token);
  }
  // Each part of the name on its own ("Rina", "Wijaya"), as whole words.
  for (const part of (profile.fullName || "").split(/\s+/)) {
    if (part.length >= 3) {
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(part)}(?![\\p{L}\\p{N}])`, "giu"), PII_TOKENS.name);
    }
  }
  // Parts of the name the name field does not hold: "Bima Aditya Pratama" in the story when the
  // field says "Bima Pratama", or a name introduced in the story while the field is still empty.
  for (const part of storyNameParts(out)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(part)}(?![\\p{L}\\p{N}])`, "giu"), PII_TOKENS.name);
  }
  out = out.replace(/\[NAMA\](?:\s+\[NAMA\])+/g, PII_TOKENS.name);
  // Birth date written differently (e.g. 12/03/1999) and any other email/phone.
  return redactContactPatterns(out);
}

/**
 * Put real data back. `inProgram` escapes quotes because the text is OpenUI Lang source.
 * A token stays visible when the user left that field empty.
 */
export function restore(text: string, profile: Profile, inProgram = false): string {
  const value = (v: string) => (inProgram ? v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') : v);
  const map: [string, string][] = [
    [PII_TOKENS.name, profile.fullName],
    [PII_TOKENS.phone, profile.phone],
    [PII_TOKENS.email, profile.email],
    [PII_TOKENS.address, profile.address || profile.city],
    [PII_TOKENS.birthDate, profile.birthDate],
    [PII_TOKENS.city, profile.city],
  ];
  let out = text;
  for (const [token, v] of map) if (v?.trim()) out = out.split(token).join(value(v.trim()));
  // {nama}: the first name, also in the words that are read aloud; with no name the token (and its comma) just goes
  const first = firstName(profile);
  out = first ? out.replace(/\{(?:nama|name)\}/gi, value(first)) : out.replace(/(?:,\s*|\s+)\{(?:nama|name)\}/gi, "").replace(/\{(?:nama|name)\}\s*,?\s*/gi, "");
  return out;
}

// Words that end a name ("nama saya Bima Pratama dan saya…").
const NOT_NAME = new Set(
  `dan and saya aku gue i am is was im i'm umur usia berumur tahun lulusan alumni dari asal tinggal seorang adalah merupakan
  sebagai yang di ke the a an from of with at in currently biasa dipanggil panggil call me but tapi sekarang now`.split(/\s+/),
);
const NAME_WORD = /^(?:\[NAMA\]|[\p{L}][\p{L}'’.-]*)$/u;

/**
 * Name parts found in a text: the words after "nama saya / my name is / perkenalkan …" (up to 4),
 * and words between two parts already replaced ("[NAMA] Aditya [NAMA]").
 */
const INTRO_RE = /(?:nama\s+(?:saya|aku|lengkap(?:\s+saya)?)|namaku|my\s+(?:full\s+)?name\s+is|my\s+name's|perkenalkan,?\s+(?:nama\s+)?(?:saya|aku)|dipanggil|call\s+me)\s*(?:adalah|is|:)?\s+([^\n]{1,80})/giu;
const GREETING_RE = /(?:^\s*|(?:halo|hai|hi|hello|hey)[,!.]?\s+)(?:i\s+am|i'm|i’m|saya|aku)\s+(\p{Lu}[^\n]{0,60})/giu;

/** Up to 4 name words at the start of `words` (stops at "dan", "28", a full stop…). */
function takeName(words: string[], capitalOnly: boolean): string[] {
  const out: string[] = [];
  for (const w of words.slice(0, 4)) {
    const bare = w.replace(/[.,;:!?)]+$/, "");
    if (!bare || !NAME_WORD.test(bare) || NOT_NAME.has(bare.toLowerCase())) break;
    if (bare !== PII_TOKENS.name) {
      if (capitalOnly && !/^\p{Lu}/u.test(bare)) break;
      if (bare.length >= 2) out.push(bare.replace(/\.$/, ""));
    }
    if (/[.,;:!?)]$/.test(w)) break;
  }
  return out;
}

/** The full name a story introduces ("Perkenalkan, saya Bima Aditya Pratama, 28 tahun" →
 *  "Bima Aditya Pratama"), or "". "My name is …" wins over "I'm …". */
export function storyName(text: string): string {
  for (const m of text.matchAll(INTRO_RE)) {
    const w = takeName(m[1].split(/\s+/), false);
    if (w.length) return w.map((x) => (/^\p{Ll}/u.test(x) ? x[0].toUpperCase() + x.slice(1) : x)).join(" ");
  }
  for (const m of text.matchAll(GREETING_RE)) {
    const w = takeName(m[1].split(/\s+/), true);
    if (w.length) return w.join(" ");
  }
  return "";
}

function storyNameParts(text: string): string[] {
  const parts = new Set<string>();
  const take = (words: string[], capitalOnly: boolean) => takeName(words, capitalOnly).forEach((w) => parts.add(w));
  // introductions where the next words are surely the name, any capitalisation
  for (const m of text.matchAll(INTRO_RE)) take(m[1].split(/\s+/), false);
  // "Halo, saya Bima …" / "Hi, I'm Bima …" (at the start or after a greeting), capitalised words only
  for (const m of text.matchAll(GREETING_RE)) take(m[1].split(/\s+/), true);
  // a word or two between two name parts
  for (const m of text.matchAll(/\[NAMA\]((?:\s+[\p{L}][\p{L}'’-]*){1,2})\s+\[NAMA\]/gu)) {
    for (const w of m[1].trim().split(/\s+/)) if (!NOT_NAME.has(w.toLowerCase()) && w.length >= 2) parts.add(w);
  }
  return [...parts];
}
