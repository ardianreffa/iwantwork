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
} as const;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Profile links (LinkedIn, GitHub, Behance, Dribbble…) say who someone is: never sent to the AI.
const PROFILE_URL_RE = /\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|medium\.com|instagram\.com)\/[^\s,;)]+/gi;
// 9+ digits, optionally with +, spaces, dots, dashes or brackets: Indonesian and international numbers.
const PHONE_RE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g;

/** Only emails and phone numbers: also run on the server as a second safety net. */
export function redactContactPatterns(text: string): string {
  return text
    .replace(PROFILE_URL_RE, PII_TOKENS.link)
    .replace(EMAIL_RE, PII_TOKENS.email)
    .replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 9 ? PII_TOKENS.phone : m));
}

export function redact(text: string, profile: Profile): string {
  let out = text;
  const exact: [string, string][] = [
    [profile.address, PII_TOKENS.address],
    [profile.email, PII_TOKENS.email],
    [profile.phone, PII_TOKENS.phone],
    [profile.birthDate, PII_TOKENS.birthDate],
    [profile.fullName, PII_TOKENS.name],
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
  ];
  let out = text;
  for (const [token, v] of map) if (v?.trim()) out = out.split(token).join(value(v.trim()));
  return out;
}
