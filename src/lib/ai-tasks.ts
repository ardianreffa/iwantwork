/**
 * Server-only: the fixed instructions for each AI task. The browser sends only the task name,
 * the language and the (already anonymised) user text; it can never change these instructions.
 */
import { redactContactPatterns } from "@/lib/pii";

export type AiTask = "cv-draft" | "cv-rewrite" | "job-match" | "keyword-help" | "ask";
export type AskPage = "story" | "edit" | "design" | "jobs" | "job-detail" | "today";
const PAGES: AskPage[] = ["story", "edit", "design", "jobs", "job-detail", "today"];
export type AiLang = "id" | "en";

const LANGUAGE = { id: "Bahasa Indonesia", en: "English" };

const MAX = { text: 12000, sentence: 600, context: 6000 };

export type TaskInput =
  | { task: "cv-draft"; lang: AiLang; text: string }
  | { task: "cv-rewrite"; lang: AiLang; sentence: string; context: string }
  | {
      task: "job-match";
      lang: AiLang;
      job: { id: string; title: string; company: string; location: string; description: string };
      score: number;
      status: "complete" | "incomplete" | "red_flags";
      have: string[];
      missing: string[];
      context: string;
    }
  | { task: "keyword-help"; lang: AiLang; keyword: string; jobTitle: string; context: string; experiences: string[]; activities: string[] }
  | { task: "ask"; lang: AiLang; page: AskPage; question: string; data: string; history: { q: string; components: string[] }[] };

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
  const list = (v: unknown, n: number) =>
    (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, n);
  if (b.task === "job-match") {
    const j = (b.job ?? {}) as Record<string, unknown>;
    const title = str(j.title, 200);
    if (!title) return "job.title wajib diisi";
    const status = b.status === "complete" || b.status === "red_flags" ? b.status : "incomplete";
    return {
      task: "job-match",
      lang,
      job: {
        id: typeof j.id === "string" ? j.id.slice(0, 80) : "",
        title,
        company: typeof j.company === "string" ? j.company.slice(0, 120) : "",
        location: typeof j.location === "string" ? j.location.slice(0, 120) : "",
        description: typeof j.description === "string" ? j.description.slice(0, 4000) : "",
      },
      score: Math.max(0, Math.min(100, Math.round(Number(b.score) || 0))),
      status,
      have: list(b.have, 20),
      missing: list(b.missing, 12),
      context: typeof b.context === "string" ? b.context.slice(0, MAX.context) : "",
    };
  }
  if (b.task === "keyword-help") {
    const keyword = str(b.keyword, 80);
    if (!keyword) return "keyword wajib diisi";
    return {
      task: "keyword-help",
      lang,
      keyword,
      jobTitle: typeof b.jobTitle === "string" ? b.jobTitle.slice(0, 200) : "",
      context: typeof b.context === "string" ? b.context.slice(0, MAX.context) : "",
      experiences: list(b.experiences, 8),
      activities: list(b.activities, 12),
    };
  }
  if (b.task === "ask") {
    const question = str(b.question, 1500);
    if (!question) return "question wajib diisi (maks 1500 karakter)";
    const page = PAGES.includes(b.page as AskPage) ? (b.page as AskPage) : "today";
    // The browser's data, already anonymised there; capped so one request stays small.
    const data = JSON.stringify(b.data ?? {}).slice(0, 16000);
    const history = (Array.isArray(b.history) ? b.history : []).slice(-3).map((h) => {
      const x = (h ?? {}) as Record<string, unknown>;
      return { q: typeof x.q === "string" ? x.q.slice(0, 300) : "", components: list(x.components, 12) };
    });
    return { task: "ask", lang, page, question, data, history };
  }
  return "task tidak dikenal";
}

// User text goes inside a fenced block; closing fences inside it are neutralised.
const fence = (s: string) => '"""\n' + redactContactPatterns(s).replace(/"""/g, "''") + '\n"""';

const PAGE_NAMES: Record<AskPage, string> = {
  story: "Story (writing the first CV draft)",
  edit: "Edit CV",
  design: "Design & PDF",
  jobs: "Job search",
  "job-detail": "One job vacancy (DATA.currentJob)",
  today: "Today (daily overview)",
};

export function buildPrompt(input: TaskInput): string {
  const language = `UI language: ${LANGUAGE[input.lang]}. Write every visible word in ${LANGUAGE[input.lang]}.`;

  if (input.task === "ask") {
    const notStated = input.lang === "en" ? "not stated" : "tidak disebut";
    return [
      language,
      "MODE: Ask iwantwork. Answer with ONE screen (root = Col([...])) that you compose from the component library. Never answer with plain chat text only.",
      `PAGE the user is on: ${PAGE_NAMES[input.page]}.`,
      "Choose the components that fit this question best, and combine several when useful:",
      "- find or search jobs → call the searchJobs tool once, then JobList with the best 3-6 ids from its result (+ HonestNote 'source' naming the job sites). If it returns no jobs, say so with HonestNote 'missing'.",
      "- saved jobs, recommended jobs → JobList (ids from DATA).",
      "- compare jobs → JobCompare with 2-3 ids (+ a short verdict).",
      "- why is my match score low / what am I missing → SkillRadar and GapList for DATA.currentJob (or the job named), with JobMatchCard if a score is in DATA.",
      "- write a message, email or cover letter to apply → ApplicationPack for that job. Write the pack in the language of the job post (an English post gets English texts), unless the user asks otherwise.",
      "- prepare for an interview → InterviewPrepCard (3-5 PrepTopic from the vacancy text).",
      "- practice an interview question → Card with the question (Title + Text), then Form([TextArea(...), Button('Check my answer' / 'Periksa jawabanku', @ToAssistant('<the question>'))]); the app sends the typed answer with the click.",
      "- the user sent an interview answer → InterviewReportCard (scores are your assessment).",
      "- progress, what to do next, an overview → StatTile items in a Row (values from DATA counts), ProgressCard, NextSteps, and JobList when there are saved jobs.",
      "- compare CV versions → CvVersionCompare.",
      "- the user lacks a skill → SkillGapAdvice + NextSteps. A CV sentence for a keyword → KeywordSuggestion only with real evidence in DATA.cv; otherwise SkillGapAdvice.",
      "- anything else about CVs, jobs or interviews → the most fitting mix; use HonestNote when data is missing or when your answer is a judgement.",
      ...(input.page === "today"
        ? [
            "PAGE today = 'What should I do today?'. Build a different screen for each situation in DATA:",
            "  * no CV yet (cvStatus.hasCv false): a short welcome Title + Text, ProgressCard, NextSteps whose first step has href /story. No StatTile, no JobList.",
            "  * CV but no saved jobs: a Row of 2-3 StatTile (e.g. open blanks to fill, skills listed, tailored CVs) from DATA.counts/cvStatus, ProgressCard, NextSteps (fill the blanks with href /edit; find jobs for my CV with a prompt).",
            "  * saved jobs: a Row of StatTile (saved jobs, best match score among savedJobs, tailored CVs), JobList of the saved jobs (best match first), NextSteps (compare my saved jobs; prepare an application for the best one; tailor my CV).",
          ]
        : []),
      "End the screen with NextSteps (2-3 steps). Each step's prompt is a full, self-contained request in the UI language. Use href instead of prompt to send the user to an app page (/story, /edit, /design, /jobs, /today).",
      `Facts about companies, salaries, locations and vacancies come ONLY from DATA or searchJobs results; if missing write "${notStated}". Never invent jobs or job ids. Counts and scores only from DATA.`,
      "Text for a CV or an application uses only facts from DATA.cv and the vacancy; personal data appears as tokens ([NAMA], [HP], [EMAIL], [ALAMAT]) and may be used as tokens; never guess them.",
      "DATA (from the user's browser; personal data replaced by tokens; nothing is stored on the server):",
      fence(input.data),
      ...(input.history.length
        ? ["RECENT SCREENS (oldest first):", ...input.history.map((h) => `- "${h.q.replace(/"/g, "'")}" → ${h.components.join(", ") || "-"}`)]
        : []),
      "QUESTION:",
      fence(input.question),
    ].join("\n");
  }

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

  if (input.task === "job-match") {
    const q = JSON.stringify;
    return [
      language,
      "TASK: Show how well the user's CV fits ONE job vacancy, and what to do next.",
      `Answer with exactly: root = Col([JobMatchCard(${q(input.job.title)}, ${q(input.job.company)}, ${input.score}, [], "${input.status}", ${q(input.job.location)}), SkillRadar(...), GapList([missing keywords], ${q(input.job.id)}, ${q(input.job.title)}), NextSteps([...])]) and nothing else.`,
      `- matchScore MUST be ${input.score} and status MUST be "${input.status}" (both computed by the app; do not change them). JobMatchCard's missingKeywords stays [] (GapList shows them).`,
      `- GapList keywords: use these, in this order, at most 8: ${q(input.missing)}. If the list is empty, you may add up to 3 short skills the vacancy clearly asks for that the CV does not show.`,
      "- NextSteps: 3 NextStep items with a prompt each: prepare an application for this job (WhatsApp, email, cover letter), prepare for the interview for this job, and compare this job with my saved jobs. Write labels and prompts in the UI language and name the job title in the prompts.",
      "- SkillRadar: title like 'Keahlianmu vs lowongan' / 'Your skills vs the job'; 4-8 SkillPoint items for the skills this vacancy needs most.",
      "  userLevel 0-100 is based ONLY on what the CV shows (0 when the CV shows nothing about it); requiredLevel 0-100 is how much the vacancy asks for it.",
      `- Skills the app found in both the CV and the vacancy: ${q(input.have)}.`,
      "VACANCY (from a job site):",
      fence(input.job.description || input.job.title),
      "USER CV (personal data removed):",
      fence(input.context || "-"),
    ].join("\n");
  }

  if (input.task === "keyword-help") {
    return [
      language,
      `TASK: The user wants the keyword ${JSON.stringify(input.keyword)} in their CV for the job ${JSON.stringify(input.jobTitle)}. Help ONLY with what their CV truly shows.`,
      "Read the CV below. Decide: does it show real evidence of this skill (a duty, tool, project or activity that uses it)?",
      "- If YES: answer exactly root = Col([KeywordSuggestion(...), KeywordSuggestion(...)]) with 2-3 suggestions. Each is ONE CV sentence that uses the keyword (or its usual wording) and rests only on facts in the CV.",
      "  Put each suggestion where its evidence comes from. kind 'bullet' = the evidence is a JOB in the EXPERIENCES list: set experienceIndex (0-based). kind 'activity' = the evidence is an organisation, committee, volunteering, event or project in the ACTIVITIES list: it is added to the Activities section (never call this work experience). kind 'summary' adds it to the summary. kind 'skill' adds just the keyword to the skills list (text = the keyword).",
      "  evidence: quote the few words of the CV the suggestion rests on.",
      "- If NO real evidence: answer exactly root = Col([SkillGapAdvice(...)]) with honest advice: say it is not in the CV yet, suggest how to learn or practise it (free courses, a small project), and that it can be added once true. Never write a sentence that claims the skill.",
      `- In both cases add one NextSteps as the LAST item of the Col with 2 NextStep items with prompts: prepare an application for ${JSON.stringify(input.jobTitle)} (WhatsApp, email, cover letter) and prepare for its interview. Labels and prompts in the UI language.`,
      "- Never invent numbers, tools, results or duties. Use [placeholders] for unknown numbers.",
      "EXPERIENCES (0-based):",
      fence(input.experiences.map((e, i) => `${i}: ${e}`).join("\n") || "-"),
      "ACTIVITIES (organisations, events, projects):",
      fence(input.activities.join("\n") || "-"),
      "USER CV (personal data removed):",
      fence(input.context || "-"),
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
