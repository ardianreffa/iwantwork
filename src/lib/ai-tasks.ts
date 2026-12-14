/**
 * Server-only: the fixed instructions for each AI task. The browser sends only the task name,
 * the language and the (already anonymised) user text; it can never change these instructions.
 */
import { redactContactPatterns } from "@/lib/pii";

export type AiTask = "cv-draft" | "cv-rewrite";
export type AiLang = "id" | "en";

const LANGUAGE = { id: "Bahasa Indonesia", en: "English" };

const MAX = { text: 12000, sentence: 600, context: 6000 };

export type TaskInput =
  | { task: "cv-draft"; lang: AiLang; text: string }
  | { task: "cv-rewrite"; lang: AiLang; sentence: string; context: string };

/** Validates the request body; returns an error message or the parsed input. */
export function parseTaskInput(body: unknown): TaskInput | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const lang: AiLang = b.lang === "en" ? "en" : "id";
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v : null);
  if (b.task === "cv-draft") {
    const text = str(b.text, MAX.text);
    return text ? { task: "cv-draft", lang, text } : `text wajib diisi (maks ${MAX.text} karakter)`;
  }
  if (b.task === "cv-rewrite") {
    const sentence = str(b.sentence, MAX.sentence);
    const context = typeof b.context === "string" ? b.context.slice(0, MAX.context) : "";
    return sentence ? { task: "cv-rewrite", lang, sentence, context } : `sentence wajib diisi (maks ${MAX.sentence} karakter)`;
  }
  return "task tidak dikenal";
}

// User text goes inside a fenced block; closing fences inside it are neutralised.
const fence = (s: string) => '"""\n' + redactContactPatterns(s).replace(/"""/g, "''") + '\n"""';

export function buildPrompt(input: TaskInput): string {
  const language = `UI language: ${LANGUAGE[input.lang]}. Write every visible word in ${LANGUAGE[input.lang]}.`;

  if (input.task === "cv-draft") {
    return [
      language,
      "TASK: Turn the user's story or old CV below into a CV draft.",
      'Answer with exactly: root = Col([CvDraft(...)]) — one CvDraft and nothing else (no Title, Text, Card or buttons); the app draws the rest of the page.',
      "Rules:",
      "- Use only facts in the user's text. Personal data appears as tokens like [NAMA], [HP], [EMAIL], [ALAMAT]; never put these tokens in the CV.",
      "- headline: 2-6 words naming the user's target role or field, from their text.",
      "- summary: 2-3 short sentences built only from facts the user gave.",
      "- Each bullet: one duty or result, starts with a verb, at most 25 words. Where a number would make it stronger but is not given, write a placeholder like [jumlah] or [persentase].",
      "- If a job or study period is not given, write [periode] instead of guessing.",
      "- skills: skills the user names or that a described task directly shows, at most 15, each 1-3 words. The user will tick the ones to keep.",
      "- missingInfo: 2-6 short items a recruiter expects that the text lacks (e.g. graduation year, job dates, results).",
      "- extras: only for projects, activities (organisations, committees, volunteering), certifications or languages the user mentioned. Use the CvExtra title 'Proyek'/'Projects' for projects and 'Kegiatan'/'Activities' for organisations and activities.",
      "USER TEXT:",
      fence(input.text),
    ].join("\n");
  }

  return [
    language,
    "TASK: Offer three rewrites of ONE CV sentence.",
    'Answer with exactly: root = Col([RewriteOption("stronger", ...), RewriteOption("shorter", ...), RewriteOption("numbers", ...)]) and nothing else.',
    "- stronger: clearer impact and a strong verb, same facts only.",
    "- shorter: at most 15 words, same facts only.",
    "- numbers: adds measurable detail ONLY as placeholders in square brackets, like [jumlah], [persentase] or [periode]; never invent the numbers.",
    "- Each option's note: one short line on what changed.",
    "Context from the user's CV (personal data removed):",
    fence(input.context || "-"),
    "SENTENCE TO REWRITE:",
    fence(input.sentence),
  ].join("\n");
}
