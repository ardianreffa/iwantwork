/**
 * Interview guards that run in the browser, without the AI: the candidate's name, checks on an
 * answer before it is sent, the limits of one session, and the "reminder" screen for off-topic answers.
 */
import { NAME_TOKEN } from "./pii";

/* ------------------------------ the candidate's name ------------------------------ */

const TITLES = "(?:pak|bapak|bu|ibu|kak|mas|mbak|bang|mr\\.?|ms\\.?|mrs\\.?|mister|miss|sir|madam)";

/**
 * The interviewer's own name must never be used for the candidate ("Terima kasih, Pak Agus." said by
 * Agus). Where the AI did that, the name is replaced by the candidate's token. An introduction of the
 * interviewer ("Saya Agus", "I'm Agus", "this is Agus") is left alone.
 */
export function fixInterviewerName(text: string, interviewer: string): string {
  if (!interviewer) return text;
  const n = interviewer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^\\p{L}\\p{N}{])((?:${TITLES}\\s+)?${n})(?![\\p{L}\\p{N}}])`, "giu");
  return text.replace(re, (m, pre: string, _name: string, at: number, all: string) => {
    const before = all.slice(Math.max(0, at - 24), at + pre.length).toLowerCase();
    // "saya Agus", "nama saya Agus", "I'm Agus", "I am Agus", "this is Agus", "ini Agus", "my name is Agus"
    if (/(?:\bsaya|\baku|\bini|\bi'?m|\bi am|\bthis is|\bname is|\bnamanya|\bdari)\s*$/.test(before)) return m;
    return `${pre}${NAME_TOKEN}`;
  });
}

/** Applies fixInterviewerName to every quoted string of an OpenUI Lang program. */
export function fixInterviewerNameInProgram(program: string, interviewer: string): string {
  if (!interviewer || !program.toLowerCase().includes(interviewer.toLowerCase())) return program;
  return program.replace(/"((?:[^"\\]|\\.)*)"/g, (m, body: string) => `"${fixInterviewerName(body, interviewer)}"`);
}

/* ------------------------------- the answer, before sending ------------------------------- */

export const MAX_ANSWER = 1500;

/**
 * "ok", or why the answer is not sent to the AI: nothing / under 3 words ("short"), or no real words
 * ("gibberish": random keys, one character or one word repeated, mostly digits or symbols).
 */
export function answerProblem(text: string): "ok" | "short" | "gibberish" {
  const t = text.trim();
  const words = t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length < 3) return "short";
  const compact = t.replace(/\s+/g, "");
  const letters = (compact.match(/\p{L}/gu) ?? []).length;
  if (letters / compact.length < 0.6) return "gibberish";
  if (/(.)\1{7,}/u.test(compact)) return "gibberish";
  const lower = words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  if (words.length >= 4 && new Set(lower).size / words.length < 0.3) return "gibberish";
  // keyboard mashing ("asdfgh jklqwe"): long words with at most one vowel, in half of the words or more
  const mash = lower.filter((w) => w.length >= 5 && (w.match(/[aeiou]/g) ?? []).length <= 1);
  if (mash.length >= Math.ceil(words.length / 2)) return "gibberish";
  return "ok";
}

export const answerProblemText = (p: "short" | "gibberish", L: (en: string, id: string) => string) =>
  p === "short"
    ? L("Try to answer in full sentences (at least a few words). Nothing was sent.", "Coba jawab dengan kalimat lengkap (minimal beberapa kata). Belum ada yang dikirim.")
    : L("That does not look like an answer. Try to answer in full sentences. Nothing was sent.", "Itu belum terlihat seperti jawaban. Coba jawab dengan kalimat lengkap. Belum ada yang dikirim.");

/* ------------------------------------ session limits ------------------------------------ */

/** AI calls one session may make (questions, retries and dictation checks; the final report is extra). */
export const sessionCallLimit = (minutes: number) => (minutes >= 10 ? 20 : 12);
/** Off-topic answers in a row after which the session ends politely. */
export const MAX_REMINDERS = 3;

/* --------------------------------- the reminder screen --------------------------------- */

const REMINDER_RE = /InterviewReminder\(\s*("(?:[^"\\]|\\.)*")/;
export const isReminder = (program: string) => REMINDER_RE.test(program) && !/InterviewReportCard\(/.test(program);
export function reminderText(program: string): string {
  const m = REMINDER_RE.exec(program);
  if (!m) return "";
  try {
    return JSON.parse(m[1]) as string;
  } catch {
    return m[1].slice(1, -1);
  }
}
