/**
 * Numbers that contradict each other inside the CV, e.g. the summary says "3 bulan" but the
 * experience says "6 bulan". Only compares the summary/headline with the rest, to stay quiet
 * about normal differences between two jobs.
 */
import { type Cv, splitSentences } from "./cv";

const UNIT_GROUPS = [
  ["bulan", "month", "months"],
  ["tahun", "year", "years", "thn"],
  ["minggu", "week", "weeks"],
  ["hari", "day", "days"],
  ["nasabah", "pelanggan", "customer", "customers", "client", "clients", "klien"],
  ["peserta", "participant", "participants", "attendee", "attendees", "orang", "people"],
  ["proyek", "project", "projects"],
  ["anggota", "member", "members", "orang"],
];

function unitKey(word: string) {
  const w = word.toLowerCase();
  const g = UNIT_GROUPS.findIndex((group) => group.includes(w));
  return g >= 0 ? `g${g}` : null;
}

type Mention = { value: number; unit: string; unitWord: string; where: "summary" | "body"; text: string };

function mentions(text: string, where: Mention["where"]): Mention[] {
  const out: Mention[] = [];
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*\+?\s*(\p{L}+)/gu)) {
    const value = Number(m[1].replace(",", "."));
    const unit = unitKey(m[2]);
    if (!unit || value >= 1900) continue;
    out.push({ value, unit, unitWord: m[2], where, text });
  }
  return out;
}

export type NumberConflict = { summary: string; body: string };

export function findNumberConflicts(cv: Cv): NumberConflict[] {
  const top = [cv.headline, ...splitSentences(cv.summary)].flatMap((s) => mentions(s, "summary"));
  const body = [
    ...cv.experiences.flatMap((e) => [e.period, ...e.bullets]),
    ...cv.education.flatMap((e) => e.details),
    ...cv.extras.flatMap((x) => x.items),
  ].flatMap((s) => mentions(s, "body"));
  const conflicts: NumberConflict[] = [];
  for (const t of top) {
    const same = body.filter((b) => b.unit === t.unit);
    if (same.length && !same.some((b) => b.value === t.value)) {
      const b = same[0];
      conflicts.push({ summary: `${t.value} ${t.unitWord}`, body: `${b.value} ${b.unitWord}` });
    }
  }
  return conflicts;
}
