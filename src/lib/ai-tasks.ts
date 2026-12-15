/**
 * Server-only: the fixed instructions for each AI task. The browser sends only the task name,
 * the language and the (already anonymised) user text; it can never change these instructions.
 */
import { redactContactPatterns } from "@/lib/pii";

export type AiTask = "cv-draft" | "cv-rewrite" | "job-match" | "keyword-help" | "ask" | "interview-turn" | "interview-summary" | "interview-cv";
export type AskPage = "story" | "edit" | "design" | "jobs" | "job-detail" | "today" | "interview";
const PAGES: AskPage[] = ["story", "edit", "design", "jobs", "job-detail", "today", "interview"];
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
  | { task: "keyword-help"; lang: AiLang; keyword: string; jobTitle: string; jobId: string; context: string; experiences: string[]; activities: string[] }
  | { task: "ask"; lang: AiLang; page: AskPage; question: string; data: string; history: { q: string; components: string[] }[] }
  | ({ task: "interview-turn"; mode: "next" | "retry"; remainingSec: number } & InterviewBase)
  | ({ task: "interview-summary"; reason: "time" | "ended" } & InterviewBase)
  | ({ task: "interview-cv"; experiences: string[]; activities: string[] } & InterviewBase);

type InterviewBase = {
  lang: AiLang;
  job: { title: string; company: string; description: string } | null;
  cv: string;
  interviewer: { name: string; role: string };
  history: { question: string; kind: string; answer: string }[];
};

const KINDS = ["behavioral", "technical", "motivation", "followup", "case"];

function interviewBase(b: Record<string, unknown>, lang: AiLang): InterviewBase {
  const j = (b.job ?? null) as Record<string, unknown> | null;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  const iv = (b.interviewer ?? {}) as Record<string, unknown>;
  return {
    lang,
    job: j && typeof j.title === "string" && j.title.trim() ? { title: s(j.title, 200), company: s(j.company, 120), description: s(j.description, 3000) } : null,
    cv: s(b.cv, MAX.context),
    interviewer: { name: s(iv.name, 30) || "Laras", role: s(iv.role, 60) || "Recruiter" },
    history: (Array.isArray(b.history) ? b.history : []).slice(-14).map((h) => {
      const x = (h ?? {}) as Record<string, unknown>;
      return { question: s(x.question, 600), kind: KINDS.includes(x.kind as string) ? (x.kind as string) : "behavioral", answer: s(x.answer, 2000) };
    }),
  };
}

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
      jobId: typeof b.jobId === "string" ? b.jobId.slice(0, 80) : "",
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
  if (b.task === "interview-turn") {
    const base = interviewBase(b, lang);
    return { task: "interview-turn", ...base, mode: b.mode === "retry" ? "retry" : "next", remainingSec: Math.max(0, Math.min(1200, Math.round(Number(b.remainingSec) || 0))) };
  }
  if (b.task === "interview-summary") {
    const base = interviewBase(b, lang);
    if (!base.history.some((h) => h.answer.trim())) return "history: belum ada jawaban";
    return { task: "interview-summary", ...base, reason: b.reason === "time" ? "time" : "ended" };
  }
  if (b.task === "interview-cv") {
    const base = interviewBase(b, lang);
    return { task: "interview-cv", ...base, experiences: list(b.experiences, 8), activities: list(b.activities, 12) };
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
  interview: "Mock interview (practice history in DATA.interviewPractice)",
};

function interviewContext(input: InterviewBase) {
  const done = input.history.filter((h) => h.answer.trim() || h.question);
  return [
    "JOB POST (the only source of facts about the job and company):",
    fence(input.job ? `${input.job.title}${input.job.company ? " at " + input.job.company : ""}\n\n${input.job.description || "(no description)"}` : "(no specific job: a general interview for the role in the CV headline)"),
    "CANDIDATE CV (personal data replaced by tokens):",
    fence(input.cv || "-"),
    `INTERVIEW SO FAR (${done.length} questions; the answers are the candidate's own words, personal data replaced by tokens):`,
    fence(done.map((h, i) => `Q${i + 1} [${h.kind}]: ${h.question}\nA${i + 1}: ${h.answer || "(no answer yet)"}`).join("\n\n") || "(not started)"),
  ];
}

const REPORT_RULES = [
  "InterviewReportCard rules: question = the question that was answered. Scores 0-100 are your honest judgement: a vague or one-line answer scores low (under 40) on structure and relevance.",
  "strongSentences / weakSentences: quote sentences EXACTLY as the candidate wrote them (0-2 each; use [] when there is none).",
  "betterAnswer: 3-5 sentences in the STAR shape (situation, task, action, result), built ONLY from what the candidate said and their CV. Every missing detail is a [placeholder] like [situasi], [jumlah], [hasil]. Never invent experience, numbers, employers or results, and never add tools, systems, duties or habits they did not mention (write [what you used] instead).",
];

export function buildPrompt(input: TaskInput): string {
  const language = `UI language: ${LANGUAGE[input.lang]}. Write every visible word in ${LANGUAGE[input.lang]}.`;

  if (input.task === "interview-turn") {
    const who = `You are ${input.interviewer.name}, a FICTIONAL ${input.interviewer.role} running a practice job interview${input.job ? ` for ${JSON.stringify(input.job.title)}${input.job.company ? ` at ${JSON.stringify(input.job.company)}` : ""}` : ""}. Speak naturally, warmly and briefly, like a real interviewer. You are a practice interviewer from iwantwork, NOT an employee of the company: never say you work there or speak for it.`;
    const last = input.history[input.history.length - 1];
    const lastWasFollowUp = last?.kind === "followup";
    const started = input.history.some((h) => h.answer.trim());
    const steps: string[] = [];
    if (input.mode === "retry") {
      steps.push(
        "The candidate is PRACTISING AGAIN the last question. Answer exactly: root = Col([InterviewReportCard(...) for the last answer, InterviewTransition(short encouraging sentence comparing with their earlier attempt if there is one, closing true)]).",
      );
    } else if (!started) {
      steps.push(
        `FIRST TURN. Answer exactly: root = Col([InterviewTransition(greeting: introduce yourself by name and role, say this is a ${Math.round(input.remainingSec / 60)}-minute practice), InterviewQuestionCard(...)]).`,
        "The first question is usually motivation or an opener about one concrete item in the CV that matters for this job.",
      );
    } else if (input.remainingSec < 40) {
      steps.push(
        "TIME IS UP. Answer exactly: root = Col([InterviewReportCard(...) for the last answer, InterviewTransition(polite thank-you and goodbye, closing true)]). No new question.",
      );
    } else {
      steps.push(
        "The last item of INTERVIEW SO FAR holds the candidate's newest answer. Answer exactly: root = Col([InterviewReportCard(...) for that answer, InterviewTransition(...), NEXT]).",
        lastWasFollowUp
          ? "NEXT: the last question was already a follow-up, so move on: InterviewQuestionCard or CaseCard on a new topic."
          : "NEXT: if the newest answer is vague (general claims like 'I am hardworking' without a concrete situation), very short, off-topic, or has no example of what THEY did, NEXT must be a FollowUpCard asking for the missing concrete example. Otherwise NEXT is an InterviewQuestionCard, or a CaseCard (at most once per interview, only if the role fits and remaining time is at least 150 seconds).",
        "Mix kinds over the interview (behavioral, technical, motivation). Never repeat a question already asked.",
      );
    }
    return [
      language,
      who,
      `Remaining interview time: ${input.remainingSec} seconds.`,
      "TASK: write the next interview screen in OpenUI Lang.",
      ...steps,
      "Every question MUST be about something concrete in the JOB POST (a duty, requirement, tool, situation) or the CV (a role, activity, skill), not a generic question; basedOn names that part briefly.",
      "Facts about the company come only from the JOB POST; do not invent them.",
      ...REPORT_RULES,
      ...interviewContext(input),
    ].join("\n");
  }

  if (input.task === "interview-summary") {
    return [
      language,
      `You are ${input.interviewer.name}, a fictional ${input.interviewer.role}. The practice interview has ended${input.reason === "time" ? " because the time ran out" : ""}.`,
      "TASK: write the end-of-interview screen. Answer exactly:",
      "root = Col([InterviewTransition(polite thank-you and goodbye, closing true), InterviewSummary(...), HonestNote(\"ai\", one sentence: these scores are the AI's judgement of this practice and can be wrong), NextSteps([...])])",
      "The goodbye must not promise contact, results or next hiring steps: this was practice, not a real application.",
      "InterviewSummary: judge only the answers given. weakestQuestion = the exact text of the question with the weakest answer.",
      "Strengths and things to practise must point to what the candidate actually said (or did not say); no invented praise.",
      'NextSteps (2-3): first NextStep("Add this example to my CV" in the UI language, prompt "ADD_EXAMPLE_TO_CV", description: turn a concrete example from my answers into a CV sentence), then practice another interview (href "/interview"), and one more useful step (e.g. href "/jobs" or "/edit").',
      ...interviewContext(input),
    ].join("\n");
  }

  if (input.task === "interview-cv") {
    return [
      language,
      "TASK: the candidate wants to add an example they told in a practice interview to their CV. Use ONLY what they said in their answers and what is in their CV.",
      "Find 1-3 concrete examples in the answers (a situation, what they did, a result). For each, answer with a KeywordSuggestion: one CV sentence, kind 'bullet' (with experienceIndex) when it happened in a job from EXPERIENCES, 'activity' when it was an organisation/event/project, 'summary' otherwise. keyword: the skill it shows. evidence: quote the words of their answer it rests on.",
      "Unknown numbers or results become [placeholders]. Never add facts they did not say.",
      'Answer exactly root = Col([Title(...), KeywordSuggestion(...), ...]). If the answers hold no concrete example, answer root = Col([HonestNote("missing", explain that no concrete example was given yet and how to describe one: situation, what you did, result)]).',
      "EXPERIENCES (0-based):",
      fence(input.experiences.map((e, i) => `${i}: ${e}`).join("\n") || "-"),
      "ACTIVITIES:",
      fence(input.activities.join("\n") || "-"),
      ...interviewContext(input),
    ].join("\n");
  }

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
      "- prepare for an interview → InterviewPrepCard (3-5 PrepTopic from the vacancy text, jobId set when known).",
      "- practise a whole mock interview, or anything after an ApplicationPack → include NextStep(label 'Practice interview for this job' in the UI language, href \"/interview\", jobId = that job's id). The mock interview page uses DATA.interviewPractice for history.",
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
            "  * In every situation with a CV: use DATA.interviewPractice. No practice yet → one NextStep 'Practice an interview' (href /interview, jobId of the best saved job if any). Practice done → a StatTile with the number of practice sessions (or the last AI overall score, labelled as an AI score) and a NextStep to practise the weakest area again.",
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
      `- NextSteps: 3 NextStep items: (1) prompt: prepare an application for this job (WhatsApp, email, cover letter); (2) label 'Practice interview for this job' with href "/interview" and jobId ${JSON.stringify(input.job.id)} (no prompt); (3) prompt: compare this job with my saved jobs. Write labels and prompts in the UI language and name the job title in the prompts.`,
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
      `- In both cases add one NextSteps as the LAST item of the Col with 2 NextStep items: prompt: prepare an application for ${JSON.stringify(input.jobTitle)} (WhatsApp, email, cover letter); and label 'Practice interview for this job' with href "/interview"${input.jobId ? ` and jobId ${JSON.stringify(input.jobId)}` : ""}. Labels and prompts in the UI language.`,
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
