/**
 * Identity found in the user's story, in the browser and without AI: full name, email, phone,
 * city and profile links. The app fills the profile with it, and redact() then hides all of it
 * (each name part included) before the story goes to the AI.
 */
import { EMAIL_RE, PHONE_RE, storyName } from "./pii";
import type { LinkKind, Links } from "./links";

export type Identity = { fullName: string; email: string; phone: string; city: string; links: Links };

const KNOWN: [LinkKind, RegExp][] = [
  ["linkedin", /linkedin\.com\//i],
  ["github", /github\.com\//i],
  ["behance", /behance\.net\//i],
  ["dribbble", /dribbble\.com\//i],
];
// a web address: known profile sites, or a domain with a common ending (bimapratama.design)
const URL_RE =
  /(?<![@\w.-])(?:https?:\/\/)?(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:com|id|net|org|io|dev|design|me|co|site|xyz|app|page|art|studio|portfolio|link|bio|tech|info)(?:\.[a-z]{2})?(?:\/[^\s,;)]*)?(?![\w@-])/gi;

// "tinggal di Jakarta Selatan", "domisili Bandung", "based in Surabaya", "I live in South Jakarta"
const CITY_RE =
  /\b(?:tinggal\s+di|berdomisili\s+di|domisili(?:\s+(?:di|saya))?\s*:?|berbasis\s+di|asal(?:\s+dari)?|based\s+in|living\s+in|live\s+in|located\s+in|domicile\s*:?)\s+((?:\p{Lu}[\p{L}'-]*)(?:\s+\p{Lu}[\p{L}'-]*){0,2})/u;

/** What the story says about who the user is (empty strings when not found). */
export function detectIdentity(story: string): Identity {
  const email = story.match(EMAIL_RE)?.[0] ?? "";
  let phone = "";
  for (const m of story.matchAll(PHONE_RE)) {
    if (m[0].replace(/\D/g, "").length < 9) continue;
    if (/(?:rp\.?|idr|usd|\$)\s*$/i.test(story.slice(Math.max(0, m.index! - 5), m.index))) continue;
    phone = m[0].trim();
    break;
  }
  const links: Links = {};
  for (const m of story.matchAll(URL_RE)) {
    const url = m[0].replace(/[.]+$/, "");
    // tech names that look like domains (ASP.NET, Socket.io) are skills, not links
    if (/^(?:asp|ado|vb|socket|dot|chart|three|d3)\.(?:net|io|js|com)$/i.test(url) || /\.[A-Z]+$/.test(url)) continue;
    const kind = KNOWN.find(([, re]) => re.test(url))?.[0];
    // a bare domain is a portfolio when the story calls it one, or when it is the only site
    const before = story.slice(Math.max(0, m.index! - 30), m.index).toLowerCase();
    const k: LinkKind = kind ?? (/portofolio|portfolio|website|situs|web\b|blog/.test(before) || !links.portfolio ? "portfolio" : "other");
    if (!links[k]) links[k] = url;
  }
  const city = (CITY_RE.exec(story)?.[1] ?? "").trim();
  return { fullName: storyName(story), email, phone, city, links };
}
