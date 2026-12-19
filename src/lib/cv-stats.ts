/** Numbers for the one-click CV screen, computed by code from the draft (never by the AI). */
import type { DraftData } from "./store";

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, agt: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
const NOW_RE = /\b(sekarang|present|now|kini|saat ini|current(?:ly)?|today)\b/i;

/** "Jul 2019 - Dec 2020" → [2019.5, 2020.92]; "2021 – sekarang" → [2021, now]. */
export function periodRange(period: string, now = new Date()): [number, number] | null {
  const points = [...period.matchAll(/(?:\b([a-z]{3})[a-z]*\.?\s+)?\b((?:19|20)\d{2})\b/gi)].map((m) => Number(m[2]) + (m[1] && MONTHS[m[1].toLowerCase()] !== undefined ? MONTHS[m[1].toLowerCase()] / 12 : 0));
  if (!points.length) return null;
  const end = NOW_RE.test(period) ? now.getFullYear() + now.getMonth() / 12 : points[points.length - 1] + (points.length > 1 ? 1 / 12 : 1);
  return [points[0], Math.max(points[0], end)];
}

/** Years of work: the union of the job periods (overlaps counted once), rounded down. */
export function experienceYears(d: DraftData, now = new Date()): { years: number; since: number | null } {
  const ranges = d.experiences.map((e) => periodRange(e.period, now)).filter((r): r is [number, number] => !!r).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const r of ranges) {
    if (cur && r[0] <= cur[1]) cur[1] = Math.max(cur[1], r[1]);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [r[0], r[1]];
    }
  }
  if (cur) total += cur[1] - cur[0];
  return { years: Math.floor(total + 1e-6), since: ranges.length ? Math.floor(ranges[0][0]) : null };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The skills the story names in so many words (they start ticked; the user can untick them).
 *  Whole words only ("SEO" is not in "seorang"); spaces, dashes and slashes may differ. */
export function skillsNamedIn(story: string, skills: string[]): string[] {
  return skills.filter((s) => {
    const parts = s.toLowerCase().split(/[\s\-/]+/).filter(Boolean);
    if (!parts.length) return false;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${parts.map(esc).join("[\\s\\-/]*")}(?![\\p{L}\\p{N}])`, "iu");
    return re.test(story);
  });
}

/** Facts the app counts itself (they are true without being in the story): "1 … 7 years",
 *  so "more than 6 years of experience" in a summary is not a new claim. */
export function countedFacts(d: DraftData | null): string {
  if (!d) return "";
  const { years } = experienceYears(d);
  return years > 0 ? Array.from({ length: years }, (_, i) => `${i + 1} years ${i + 1} tahun ${i + 1}+`).join(" ") : "";
}
