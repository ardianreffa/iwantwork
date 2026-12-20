/**
 * Server-only: the fixed instructions for each AI task. The browser sends only the task name,
 * the language and the (already anonymised) user text; it can never change these instructions.
 */
import { AI_LAYOUTS, type AiLayout, EDITOR_FONTS, PLACE_LAYOUTS, FREE_KINDS, LAYOUT_NOTES, MAX_ALL_SHAPES, MAX_REASON_WORDS, MAX_SHAPES, NAME_SIZE, isAiLayout, wishChangesLayout } from "@/lib/ai-style";
import { pageFacts } from "@/lib/design-ai-edit";
import { redactContactPatterns } from "@/lib/pii";

/** The most output tokens a task may use (a screen that runs away is cut, not paid for). undefined = the model's own limit. */
export function maxTokensFor(task: string): number | undefined {
  return ({ "interview-turn": 2200, "interview-summary": 2800, "dictation-fix": 600, "interview-cv": 1400, "style-edit": 1800, "cv-style": 1200, "fact-translate": 800, "cv-rewrite": 900, "keyword-help": 1500 } as Record<string, number>)[task];
}

export type AiTask = "cv-draft" | "cv-rewrite" | "job-match" | "keyword-help" | "ask" | "interview-turn" | "interview-summary" | "interview-cv" | "dictation-fix" | "cv-style" | "style-edit" | "cv-quick" | "fact-translate" | ProactiveTask;
/** Screens the app builds on its own from a page's data (no question). */
export const PROACTIVE_TASKS = ["missing-form", "cv-check", "template-advice", "jobs-top", "jobs-retry", "interview-prep"] as const;
export type ProactiveTask = (typeof PROACTIVE_TASKS)[number];
export type AskPage = "story" | "edit" | "design" | "jobs" | "job-detail" | "today" | "interview";
const PAGES: AskPage[] = ["story", "edit", "design", "jobs", "job-detail", "today", "interview"];
export type AiLang = "id" | "en";

const LANGUAGE = { id: "Bahasa Indonesia", en: "English" };

const MAX = { text: 12000, sentence: 600, context: 6000 };

export type TaskInput =
  | { task: "cv-draft"; lang: AiLang; text: string }
  | { task: "cv-quick"; lang: AiLang; text: string; format: "id" | "intl" }
  | { task: "fact-translate"; lang: AiLang; lines: string[] }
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
  | ({ task: "interview-summary"; reason: "time" | "ended"; lastUnscored: boolean } & InterviewBase)
  | ({ task: "interview-cv"; experiences: string[]; activities: string[] } & InterviewBase)
  | { task: "dictation-fix"; lang: AiLang; answer: string; question: string; cv: string; job: string }
  | { task: "cv-style"; lang: AiLang; wish: string; current: { template: string; accent: string; font: string }; jobTypes: string[]; avoid: string[]; layoutFree: boolean }
  | { task: "style-edit"; lang: AiLang; command: string; program: string; template: string; accent: string }
  | { task: ProactiveTask; lang: AiLang; data: string };

type InterviewBase = {
  lang: AiLang;
  job: { title: string; company: string; description: string } | null;
  cv: string;
  interviewer: { name: string; role: string };
  /** dictated: the answer was spoken and turned into text by speech recognition. */
  history: { question: string; kind: string; answer: string; dictated?: boolean }[];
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
    interviewer: { name: s(iv.name, 30) || "Eryn", role: s(iv.role, 60) || "Recruiter" },
    history: (Array.isArray(b.history) ? b.history : []).slice(-14).map((h) => {
      const x = (h ?? {}) as Record<string, unknown>;
      return { question: s(x.question, 600), kind: KINDS.includes(x.kind as string) ? (x.kind as string) : "behavioral", answer: s(x.answer, 1500), dictated: x.dictated === true };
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
  if (b.task === "fact-translate") {
    const lines = (Array.isArray(b.lines) ? b.lines : []).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 12).map((x) => x.slice(0, 400));
    return lines.length ? { task: "fact-translate", lang, lines } : "lines wajib diisi (1-12)";
  }
  if (b.task === "cv-quick") {
    const text = str(b.text, MAX.text);
    return text ? { task: "cv-quick", lang, text, format: b.format === "intl" ? "intl" : "id" } : `text wajib diisi (maks ${MAX.text} karakter)`;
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
    return { task: "interview-summary", ...base, reason: b.reason === "time" ? "time" : "ended", lastUnscored: b.lastUnscored === true };
  }
  if (b.task === "interview-cv") {
    const base = interviewBase(b, lang);
    return { task: "interview-cv", ...base, experiences: list(b.experiences, 8), activities: list(b.activities, 12) };
  }
  if (b.task === "dictation-fix") {
    const answer = str(b.answer, 3000);
    if (!answer) return "answer wajib diisi";
    const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    return { task: "dictation-fix", lang, answer, question: s(b.question, 600), cv: s(b.cv, MAX.context), job: s(b.job, 3000) };
  }
  if (b.task === "cv-style") {
    const wish = str(b.wish, 300);
    if (!wish) return "wish wajib diisi (maks 300 karakter)";
    const c = (b.current ?? {}) as Record<string, unknown>;
    const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    const template = s(c.template, 20);
    // AI Style is only for creative templates (ATS templates must stay plain)
    if (!isAiLayout(template)) return "AI Style is only for creative templates";
    // the layout stays the user's template unless the wish asks for another one (code decides)
    return { task: "cv-style", lang, wish, current: { template, accent: s(c.accent, 9), font: s(c.font, 10) }, jobTypes: list(b.jobTypes, 6), avoid: (Array.isArray(b.avoid) ? b.avoid : []).filter((x): x is string => typeof x === "string").slice(-4).map((x) => x.slice(0, 300)), layoutFree: wishChangesLayout(wish) };
  }
  if (b.task === "style-edit") {
    const command = str(b.command, 300);
    if (!command) return "command wajib diisi (maks 300 karakter)";
    const program = str(b.program, 6000);
    if (!program || !/StyleCard\s*\(/.test(program)) return "program wajib berisi StyleCard (maks 6000 karakter)";
    const c = (b.current ?? {}) as Record<string, unknown>;
    const template = typeof c.template === "string" ? c.template.slice(0, 20) : "";
    if (!isAiLayout(template)) return "The design editor is only for creative templates";
    return { task: "style-edit", lang, command, program, template, accent: typeof c.accent === "string" ? c.accent.slice(0, 9) : "" };
  }
  if (PROACTIVE_TASKS.includes(b.task as ProactiveTask)) {
    // The browser's data, already anonymised there; capped so one request stays small.
    const data = JSON.stringify(b.data ?? {}).slice(0, 14000);
    if (data.length < 3) return "data wajib diisi";
    return { task: b.task as ProactiveTask, lang, data };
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
    fence(done.map((h, i) => `Q${i + 1} [${h.kind}]: ${h.question}\nA${i + 1}${h.dictated ? " (dictated)" : ""}: ${h.answer || "(no answer yet)"}`).join("\n\n") || "(not started)"),
    ...(done.some((h) => h.dictated) ? DICTATION_NOTE : []),
  ];
}

/** Fix B: answers marked (dictated) were spoken; the speech recognition can mishear words. */
const DICTATION_NOTE = [
  "DICTATED ANSWERS: answers marked (dictated) were spoken and turned into text by the browser's speech recognition, set to one language. It often mishears words, above all English terms in Indonesian speech and Indonesian words in English speech (e.g. 'sequel' for SQL, 'eksel' for Excel, 'power bee eye' for Power BI, 'dash board' for dashboard).",
  "Read a word that is clearly a speech-recognition error as the word the candidate obviously meant (usually a term from the CV, the job post or the question). Never lower a score for such a word, never quote it as a weak sentence, and never criticise the spelling, grammar or wording that dictation caused. Judge what the candidate said: content, structure and relevance.",
  "When you quote a dictated sentence (strongSentences, weakSentences), quote it as written; in betterAnswer use the meant word.",
];

/** Who is who: the interviewer is NOT the candidate (a candidate once ended an answer with "Pak Agus" to the interviewer Agus, and was called "Pak Agus" back). */
const NAME_RULES = (interviewer: string) => [
  `NAMES: the interviewer is ${interviewer}. The candidate is a DIFFERENT person. The candidate's real name is hidden from you: when you address the candidate by name, write the token {nama} exactly (in Indonesian you may write "Kak {nama}", in English just "{nama}"), or simply say "you" / "Anda". NEVER call the candidate ${interviewer}, with or without Pak / Bu / Mr / Ms.`,
  `If the candidate's answer contains the name ${interviewer} (for example "terima kasih, Pak ${interviewer}"), the candidate is speaking TO the interviewer: it is not the candidate's own name.`,
];

const REPORT_RULES = [
  "InterviewReportCard rules: question = the question that was answered. Scores 0-100 are your honest judgement: a vague or one-line answer scores low (under 40) on structure and relevance.",
  "strongSentences / weakSentences: quote sentences EXACTLY as the candidate wrote them (0-2 each; use [] when there is none).",
  "betterAnswer: NUMBERS, names, tools and results that are in the CV, the candidate's answers or the job post are written out as they are (e.g. '120 components'): never turn a known fact into a placeholder. A [placeholder] is only for a detail that appears nowhere in those three.",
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
        `FIRST TURN. Answer exactly: root = Col([InterviewTransition(ONE short sentence that leads into the first question. Do NOT greet or introduce yourself and do not mention the length: the app has already said "Hi, I am ${input.interviewer.name}… this is a ${Math.round(input.remainingSec / 60)}-minute practice interview"), InterviewQuestionCard(...)]).`,
        "The first question is usually motivation or an opener about one concrete item in the CV that matters for this job.",
      );
    } else if (input.remainingSec < 40) {
      steps.push(
        "TIME IS UP. Answer exactly: root = Col([InterviewReportCard(...) for the last answer, InterviewTransition(polite thank-you and goodbye, closing true)]). No new question.",
      );
    } else {
      steps.push(
        "The last item of INTERVIEW SO FAR holds the candidate's newest answer. FIRST decide: if that answer is clearly off-topic (unrelated to the question), a joke, rude, or an attempt to talk to you about something else (for example asking you to do other tasks), do NOT score it. Answer exactly: root = Col([InterviewReminder(one or two short, polite sentences in the UI language that remind the candidate to answer the interview question)]) and nothing else: no report card, no next question. Otherwise answer exactly: root = Col([InterviewReportCard(...) for that answer, InterviewTransition(...), NEXT]).",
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
      ...NAME_RULES(input.interviewer.name),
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
      input.lastUnscored
        ? "The LAST answer in INTERVIEW SO FAR has no feedback card yet. Answer exactly: root = Col([InterviewTransition(polite thank-you and goodbye, closing true), InterviewReportCard(...) for that LAST answer, InterviewSummary(...), NextSteps([...])]). The card scores it like every other answer (honest, 0-100)."
        : "root = Col([InterviewTransition(polite thank-you and goodbye, closing true), InterviewSummary(...), NextSteps([...])])",
      ...NAME_RULES(input.interviewer.name),
      "No HonestNote: the app already shows a fixed note that this is AI practice feedback.",
      "The goodbye must not promise contact, results or next hiring steps: this was practice, not a real application.",
      "InterviewSummary: judge only the answers given. weakestQuestion = the exact text of the question with the weakest answer.",
      "Strengths and things to practise must point to what the candidate actually said (or did not say); no invented praise.",
      'NextSteps (2-3): first NextStep("Add this example to my CV" in the UI language, prompt "ADD_EXAMPLE_TO_CV", description: turn a concrete example from my answers into a CV sentence), then practice another interview (href "/interview"), and one more useful step (e.g. href "/jobs" or "/edit").',
      ...interviewContext(input),
    ].join("\n");
  }

  if (input.task === "dictation-fix") {
    return [
      language,
      `TASK: the candidate answered an interview question by voice. The browser's speech recognition (set to ${LANGUAGE[input.lang]}) turned it into the text in ANSWER. People in Southeast Asia mix English and Indonesian, so the recognition often mishears words of the other language: an English term in Indonesian speech becomes a similar-sounding Indonesian word or nonsense, and the other way round (e.g. 'sequel' → SQL, 'eksel' → Excel, 'power bee eye' → Power BI, 'dash board' → dashboard, 'kastemer servis' → customer service).`,
      "List ONLY the words or short phrases that are clearly misheard, with what the candidate meant. Use the vocabulary of the CV, the JOB POST and the QUESTION: the candidate was talking about those.",
      "Do NOT: rephrase, fix grammar, translate, change style, add or remove words, add facts, numbers or skills, or 'improve' the answer. A word that makes sense as it is stays. When unsure, leave it out. Never touch tokens in [BRACKETS].",
      "heard: copied EXACTLY from ANSWER (same letters, 1-4 words). meant: the corrected word(s), spelled as in the CV, job post or question; at most one word longer than heard.",
      `Answer exactly root = Col([DictationReview(title, [DictationChange(heard, meant), ...])]) with 0-10 changes (an empty list [] when nothing is misheard) and nothing else. title: a short heading like "${input.lang === "en" ? "Possible misheard words" : "Kata yang mungkin salah dengar"}".`,
      "QUESTION:",
      fence(input.question || "-"),
      "ANSWER (dictated; personal data replaced by tokens):",
      fence(input.answer),
      "CV (personal data replaced by tokens):",
      fence(input.cv || "-"),
      "JOB POST:",
      fence(input.job || "-"),
    ].join("\n");
  }

  if (input.task === "cv-style") {
    return [
      language,
      "TASK: design a visual style for the user's CV (a creative template) that matches their WISH.",
      "Answer exactly this shape and nothing else (one statement per line, parts as their own statements):",
      "root = Col([card])",
      'card = StyleCard("<reason as a quoted string>", "#rrggbb", layout, font, section, [s1, s2, ...], band)',
      input.layoutFree ? 'layout = Layout("<template id>")' : `layout = Layout("${input.current.template}")   (exactly this: the user picked this template; you choose only colour, fonts, headings, band and shapes)`,
      'font = FontPair("display" | "serif" | "tinos" | "arimo")',
      'section = SectionStyle("underline" | "pill" | "caps" | "number")',
      'band = AccentBand("top" | "bottom" | "left", "thin" | "thick")   (optional: leave band out of StyleCard when there is none)',
      's1 = Shape(kind, position, tone, size)',
      input.layoutFree
        ? `- Layout: the wish asks for another layout; pick one of ${AI_LAYOUTS.map((id) => `${id} (${LAYOUT_NOTES[id]})`).join("; ")}.`
        : `- Layout: keep ${input.current.template} (${LAYOUT_NOTES[input.current.template as AiLayout] ?? ""}). Never change it: the user did not ask for another layout.`,
      "- accent: one #rrggbb colour for the wish (e.g. green → a deep green). It is used for text and headings on white, so it must be dark enough: contrast with white at least 4.5:1.",
      `- 0-${MAX_SHAPES} Shape. kind: circle, corner-block, band, line, dot-grid. position: top-left, top-right, side-left, bottom, behind-name. tone solid (strong, only at page edges, stays in the margin) or soft (very pale, may sit behind text; behind-name is always soft). size s, m, l.`,
      "- Match the wish's mood: bolder / braver → 3-5 shapes, solid edges, a thick AccentBand, pill or number headings; calm / elegant / professional → 0-2 soft shapes, thin or no band, underline or caps headings.",
      `- reason: at most ${MAX_REASON_WORDS} words in the UI language: why this style fits the wish${input.jobTypes.length ? " and the job" : ""}.`,
      "- Shapes are decoration only, always behind the text. Never use other components.",
      ...(input.avoid.length ? [`EARLIER STYLES the user already saw (make this one clearly different: ${input.layoutFree ? "another layout, " : ""}another colour, heading style or shapes):`, ...input.avoid.map((a) => `- ${a}`)] : []),
      `CURRENT: template ${input.current.template}, accent ${input.current.accent || "-"}, font ${input.current.font || "-"}.`,
      ...(input.jobTypes.length ? [`JOB TYPES from the CV: ${input.jobTypes.join(", ")}.`] : []),
      "WISH (the user's own words):",
      fence(input.wish),
    ].join("\n");
  }

  if (input.task === "style-edit") {
    const f = pageFacts(input.template as AiLayout);
    const n = (a: number[]) => `(${a[0]}, ${a[1]})`;
    return [
      language,
      "TASK: design-edit. Change the CURRENT PROGRAM (the design of the user's CV, an OpenUI Lang program) as the COMMAND asks, and answer the COMPLETE new program, nothing else (no explanation, no markdown fence).",
      "Components, positional arguments, each as its own statement (the statements of the CURRENT PROGRAM show the form):",
      'card = StyleCard(reason, "#rrggbb" accent, layout, font, section, [Shape...], band or null, [TextStyle...], [FreeShape...], [Place...])',
      'layout = Layout("<id>"); font = FontPair("display"|"serif"|"tinos"|"arimo"); section = SectionStyle("underline"|"pill"|"caps"|"number"|"template"); band = AccentBand("top"|"bottom"|"left", "thin"|"thick")',
      `TextStyle(target, font, size, color, align, weight): target "name" | "headings" | "body"; font ${EDITOR_FONTS.join(" | ")} or null (display = Host Grotesk, serif = Noto Serif, sans = Noto Sans, tinos = Times, arimo = Arial, carlito = Calibri); size only for the name (${NAME_SIZE.min}-${NAME_SIZE.max}) else null; color "#rrggbb" or null (body has no colour); align (optional) "left" | "center" | "right" for name and headings, "left" | "justify" for body; weight (optional) "bold" | "regular" for name and headings. A layout that cannot do an alignment ignores it.`,
      `FreeShape(kind, x, y, w, h, color, opacity): kind ${FREE_KINDS.join(" | ")}; x, y = top-left corner in points from the top-left of page 1; opacity 0.05-1.`,
      `Place("qr", x, y): where the portfolio QR code goes (its top-left corner, in points). Place("name", x, y) moves the block with the name and job title, Place("photo", x, y) the photo (only in the layouts ${PLACE_LAYOUTS.name.join(", ")} for the name and ${PLACE_LAYOUTS.photo.join(", ")} for the photo). Never write a 4th argument (it is the user's own Free design switch).`,
      "RULES:",
      "- Answer in EXACTLY the form of the CURRENT PROGRAM: one `root = Col([card])`, ONE StyleCard named card, one statement per part, nothing after the last statement. Never write a second StyleCard, a second root or a statement that is not used.",
      "- A TextStyle, FreeShape or Place counts ONLY when its name is listed in the matching list inside card (the last three arguments of StyleCard). To add a circle: write `fN = FreeShape(\"circle\", 20, 20, 96, 96, \"#2f6b3a\", 0.6)` with the next free number N AND put fN at the end of the FreeShape list in card.",
      "- Use ONLY these components. Do not invent others, and do not add text, buttons or CV content.",
      "- Change ONLY what the COMMAND asks. Every other statement, argument and list entry stays IDENTICAL to the CURRENT PROGRAM: do not change other colours, fonts, sizes or headings, and do not add shapes the command did not ask for. Add exactly as many shapes as the command asks (one when it says a/an/satu). The app compares your program with the current one and puts back anything you changed without being asked.",
      `- Keep every statement the COMMAND does not touch exactly as it is. The layout stays ${JSON.stringify(input.template)}.`,
      "- Colour words become #rrggbb (green #2f6b3a, blue #1f5fbf, red #b3263e, purple #5b3a8a, orange #c25e12, yellow #d4a017, grey #6b7280, black #151515).",
      `- At most ${MAX_ALL_SHAPES} shapes in all (Shape + FreeShape). To add a shape, add a FreeShape statement and its reference in the StyleCard's FreeShape list. To remove one, remove both.`,
      "- Corners: a decoration in a page corner is about 64-110 points wide and sits 20 points from the page edges (the app keeps it readable).",
      `PAGE FACTS for ${input.template} (A4, points): page ${f.page.w} x ${f.page.h}; margins top ${f.pad.t}, right ${f.pad.r}, bottom ${f.pad.b}, left ${f.pad.l}. The QR block is ${f.qr.w} x ${f.qr.h}; its corner places inside the margin: top-left ${n(f.qr.topLeft)}, top-right ${n(f.qr.topRight)}, bottom-left ${n(f.qr.bottomLeft)}, bottom-right ${n(f.qr.bottomRight)}. A shape wholly in the margin may be strong; one over the text is made pale by the app.`,
      "- The reason: keep the CURRENT one unless the whole style changes (at most 14 words, UI language).",
      `CURRENT accent ${input.accent || "-"}.`,
      "CURRENT PROGRAM:",
      fence(input.program),
      "COMMAND (the user's own words, in English or Bahasa Indonesia):",
      fence(input.command),
    ].join("\n");
  }

  if ("data" in input && input.task !== "ask") return proactivePrompt(input, language);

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
            "  * no CV yet (cvStatus.hasCv false): a short welcome Title + Text, ProgressCard, NextSteps whose first step has href /story. No StatTile, no JobList. Every step must be possible WITHOUT a CV (write my CV from my story via /story, look at vacancies by keyword via /jobs, a general question about job hunting). Never suggest filling blanks, checking, tailoring or designing a CV, applying, or interview practice: there is no CV yet.",
            "  * CV but no saved jobs: a Row of 2-3 StatTile (e.g. open blanks to fill, skills listed, tailored CVs) from DATA.counts/cvStatus, ProgressCard, NextSteps (fill the blanks with href /edit; find jobs for my CV with a prompt).",
            "  * saved jobs: a Row of StatTile (saved jobs, best match score among savedJobs, tailored CVs), JobList of the saved jobs (best match first), NextSteps (compare my saved jobs; prepare an application for the best one; tailor my CV).",
            "  * In every situation with a CV: use DATA.interviewPractice. No practice yet → one NextStep 'Practice an interview' (href /interview, jobId of the best saved job if any). Practice done → a StatTile with the number of practice sessions (or the last AI overall score, labelled as an AI score) and a NextStep to practise the weakest area again.",
          ]
        : []),
      "If DATA.cvStatus.hasCv is false, never suggest a step that needs a CV (blanks, tailoring, design, interview practice, applying); the first step is href /story.",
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
      ...draftRules(input.lang),
      "USER TEXT:",
      fence(input.text),
    ].join("\n");
  }

  if (input.task === "fact-translate") {
    return [
      language,
      `TASK: the user's CV is in ${LANGUAGE[input.lang]}, but these facts from their story are written in another language. Translate each line into ${LANGUAGE[input.lang]} as one CV line: start with a verb or a noun, no "I"/"saya", end with a full stop for sentences.`,
      "Keep every number, amount, percentage, period, name of a company, school, organisation, product or tool EXACTLY. Add nothing, drop nothing: same facts, same order, one output line per input line.",
      "Answer exactly root = Col([FactLines([\"line 1\", \"line 2\", ...])]) and nothing else.",
      "LINES (the user's own words):",
      fence(input.lines.map((l, i) => `${i + 1}. ${l}`).join("\n")),
    ].join("\n");
  }

  if (input.task === "cv-quick") {
    return [
      language,
      "TASK: The user told their story once and pressed one button: build their CV screen. Turn the story below into a CV draft AND recommend one CV template for it.",
      "Answer with exactly these statements and nothing else (no Title, Text, Card or buttons; the app draws the rest of the screen from them):",
      "root = Col([result])",
      'result = CvResult(draft, "<templateId>", "<templateReason>")',
      "draft = CvDraft(...)   (with its CvExperience, CvEducation, CvExtra and CvSkillGroup parts as their own statements)",
      `- templateId: one of ${QUICK_TEMPLATES.map((t) => `${t.id} (${t.note})`).join("; ")}. ${input.format === "id" ? "The CV uses the Indonesian format (photo, birth date)." : "The CV uses the international format (no photo)."} Prefer an ATS template (classic, modern, professional, compact) for roles usually applied to through job portals (banking, admin, finance, engineering, government); a creative one fits design, marketing, media and creative roles.`,
      "- templateReason: ONE short sentence (at most 14 words) in the UI language, tied to the user's field.",
      ...draftRules(input.lang),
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
      "  Put each suggestion where its evidence comes from. kind 'bullet' = the evidence is a JOB in the EXPERIENCES list: set experienceIndex (0-based). kind 'activity' = the evidence is an organisation, committee, volunteering, event or project in the ACTIVITIES list: it is added to the Organisational Experience section (never call this work experience). kind 'summary' adds it to the summary. kind 'skill' adds just the keyword to the skills list (text = the keyword).",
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
    `- numbers: adds measurable detail ONLY as placeholders in square brackets, like ${input.lang === "en" ? "[number], [percentage] or [period]" : "[jumlah], [persentase] or [periode]"}; never invent the numbers.`,
    "- Each option's note: one short line on what changed.",
    "Context from the user's CV (personal data removed):",
    fence(input.context || "-"),
    "SENTENCE TO REWRITE:",
    fence(input.sentence),
  ].join("\n");
}

export const QUICK_TEMPLATES = [
  { id: "classic", note: "ATS, one column, serif" },
  { id: "modern", note: "ATS, one column, sans" },
  { id: "professional", note: "ATS, centred name, calm" },
  { id: "compact", note: "ATS, dense, for long CVs" },
  { id: "highlight", note: "creative, job title on an accent ribbon" },
  { id: "minimal", note: "creative, big job title, quiet" },
  { id: "swissclean", note: "creative, two clean columns" },
  { id: "accentgrid", note: "creative, big name, accent dates" },
  { id: "boldname", note: "creative, huge bold name" },
  { id: "sideprofile", note: "creative, name and summary in a left column" },
  { id: "sidebar", note: "creative, dark sidebar with photo" },
  { id: "grid", note: "creative, thin grid lines" },
] as const;

/** The rules for a CV draft from the user's text (cv-draft and cv-quick). */
function draftRules(lang: AiLang): string[] {
  const input = { lang };
  const L = LANGUAGE[lang];
  return [
    "Rules:",
    `- CV LANGUAGE: write the WHOLE CV in ${L}, even when the user's text is in another language: translate every sentence, the headline, CvExtra titles (${lang === "en" ? "Certifications, Languages, Organisational Experience, Projects" : "Sertifikasi, Bahasa, Pengalaman Organisasi, Proyek"}), CvSkillGroup names, language names and levels (${lang === "en" ? "'Indonesian (native)', 'English (fluent)'" : "'Bahasa Indonesia (bahasa ibu)', 'Bahasa Inggris (aktif)'"}), degrees and months (${lang === "en" ? "'Dec', 'present'" : "'Des', 'sekarang'"}). Never mix languages. Keep names of companies, schools, products, tools and certificates as written.`,
    "- Use only facts in the user's text. Personal data appears as tokens like [NAMA], [HP], [EMAIL], [ALAMAT], [KOTA], [LINK]; never put these tokens in the CV. [KOTA] is where the user lives, not where they worked: leave a job's location empty unless the user named the place of that job.",
    "- KEEP EVERY FACT. Every number, percentage, amount of money, team size, result, duty, role, employer, period, GPA/IPK, test score (TOEFL, IELTS…), certificate, organisation role and language in the user's text MUST appear in the CV, in the section it belongs to. Never summarise a fact away, never merge two jobs, never drop a job, study or activity. A job the user describes gets one bullet per duty or result they mention (no limit of bullets when they gave more).",
    "- Write numbers exactly as given (you may translate the words around them: 'Rp150 juta' → 'IDR 150 million' in English). GPA/IPK goes in that study's details (e.g. 'GPA 3.75').",
    "- A [placeholder] is ONLY for information the text really does not contain. Never replace a fact the user gave with a placeholder.",
    "- headline: 2-6 words naming the user's target role or field, from their text.",
    "- summary: a PROFILE in 2-3 short sentences, built only from facts the user gave: their role or field, how long they have worked (write the years as a digit, like '6 years of experience'; the app corrects the number from the job dates, so never write 'more than', 'over' or a number in words, and never a letter like N), their main skills, and 1-2 of their best results. It is ONE paragraph of plain sentences, never bullet points or a list of achievements, and its first sentence says who the user is (role and years). Write 2 or 3 sentences, each ending with a full stop. For someone without full-time work yet: their degree, school and GPA, their internship or organisation role, and their main skills. Every result in the summary ALSO stays as a bullet in the job where it happened.",
    `- Each bullet: one duty or result, starts with a verb, at most 25 words. Where a number would make it stronger but is not given, write a placeholder like ${input.lang === "en" ? "[number] or [percentage]" : "[jumlah] or [persentase]"} (placeholders in the UI language).`,
    `- If a job or study period is not given, write ${input.lang === "en" ? "[period]" : "[periode]"} instead of guessing.`,
    "- skills: skills the user names or that a described task directly shows, at most 15, each 1-3 words. The user will tick the ones to keep. Languages (Bahasa Indonesia, English, Mandarin…) are NOT skills: put them in a CvExtra titled 'Bahasa'/'Languages', with the level and test scores the user gave (e.g. 'English (aktif, TOEFL ITP 560)'). List EVERY language the user names, also their mother tongue: an English CV writes Bahasa Indonesia as 'Indonesian (native)'.",
    `- skillGroups: when there are more than 8 skills, sort every skill into 2-5 CvSkillGroup with short category names in ${input.lang === "en" ? "English (e.g. 'Digital ads', 'Analytics', 'Tools')" : "Indonesian (e.g. 'Iklan digital', 'Analitik', 'Alat kerja')"}; each skill in exactly one group. With 8 skills or fewer, leave skillGroups out.`,
    "- missingInfo: 2-6 short items a recruiter expects that the text lacks (e.g. graduation year, job dates, results).",
    "- extras: only for projects, activities (organisations, committees, volunteering), certifications or languages the user mentioned. Use the CvExtra title 'Proyek'/'Projects' for projects and 'Pengalaman Organisasi'/'Organisational Experience' for student organisations, committees, associations, communities and volunteering (a campus role such as 'Treasurer of the Student Association' goes HERE, never into the jobs list: CvExperience is only for paid work, internships and freelance).",
  ];
}

const PROACTIVE: Record<ProactiveTask, string[]> = {
  "missing-form": [
    "TASK: build a short form for the information the user's new CV draft still lacks.",
    "DATA.slots are the [placeholders] in the draft (id, placeholder, the sentence it is in). DATA.missing lists other gaps.",
    'Answer exactly root = Col([MissingInfoForm(title, [MissingField(...), ...], intro)]) and nothing else.',
    "- One MissingField per slot that matters, at most 8, most useful first. slot = the slot id EXACTLY as in DATA.slots. Use type number for counts and percentages, date for one month/year, choice when a few answers are likely (e.g. a level), else text.",
    "- For a period like [periode] (a start and end), use type text and ask for 'from – to'.",
    '- Then up to 3 MissingField with slot "" for items in DATA.missing that no slot covers.',
    '- DATA.links (if any) are profile links that fit the user\'s job and are still empty (linkedin, github, portfolio, behance, dribbble). For each, one MissingField with slot "link:<kind>" (e.g. "link:github"), type text, label like "Your GitHub profile (optional)", reason: why recruiters for THIS role look at it. Put them after the CV slots.',
    "- label: a short, friendly question. reason: why a recruiter cares, one short line. Never suggest an answer or a value.",
  ],
  "cv-check": [
    "TASK: a short CV check shown above the user's CV.",
    "DATA.counts were computed by the app (do not change or repeat them as your own numbers). DATA.examples show what was found.",
    'Answer exactly root = Col([CvCheck(verdict, [CheckItem(kind, advice), ...])]) and nothing else.',
    "- One CheckItem per kind whose count is above 0, most important first (numbers that disagree and empty sections before style).",
    "- advice: one concrete sentence about THIS CV (refer to an example), never invent facts or numbers.",
    "- verdict: one encouraging, honest sentence about the CV's state.",
  ],
  "template-advice": [
    "TASK: recommend 1-2 CV templates for the user's goal.",
    "DATA.goal: format (id = Indonesian style with photo, intl = international, no photo), job types from the CV and saved jobs, and how the user applies (portal = online job portals that read CVs with ATS software; direct = straight to HR by email or WhatsApp). DATA.templates lists the template ids with a description and whether they are ATS-friendly.",
    'Answer exactly root = Col([TemplateAdvice(title, [TemplatePick(templateId, reason), ...])]) and nothing else.',
    "- templateId must be an id from DATA.templates. For portals pick ATS-friendly templates. For creative or design jobs applying directly, a visual template may fit.",
    "- reason: ONE short sentence (at most 20 words) tied to DATA.goal (format, job type, how they apply).",
  ],
  "jobs-top": [
    "TASK: pick the best 3 jobs from a search for this CV.",
    "DATA.jobs are real search results (id, title, company, location, a match score computed by the app, skills found in both, skills missing, the start of the post). DATA.cv is the CV summary.",
    'Answer exactly root = Col([TopMatches(title, [TopMatch(jobId, reason), TopMatch(...), TopMatch(...)]), HonestNote("ai", one sentence: this ranking is an AI judgement from the posts and the CV)]) and nothing else.',
    "- jobId must be an id from DATA.jobs. Never invent jobs, companies, salaries or facts.",
    "- reason: name concrete facts from DATA (shared skills, location, level, what the post asks). Mention one missing skill when it matters.",
  ],
  "jobs-retry": [
    "TASK: the user's job search found few or no jobs. Suggest other searches to try.",
    "DATA.search is the search they ran (keywords, country, location) and DATA.found how many jobs it found. DATA.cv gives the role and skills from their CV.",
    'Answer exactly root = Col([SearchIdeas(title, [SearchIdea(...), ...]), HonestNote("source", one sentence: the buttons search the real job sites again; nothing here is a job yet)]) and nothing else.',
    "- 3-4 ideas, each different: broader or more common keywords (split long titles, use usual synonyms), another nearby city or \"remote\", the whole country (location \"\"), and, if it fits the CV, the other country (id or us).",
    "- keywords: 1-3 short job-site keywords. Never list or invent jobs.",
  ],
  "interview-prep": [
    "TASK: a short prep brief before a mock interview for one job.",
    "DATA.job is the vacancy (title, company, the post) or null for a general interview. DATA.cv is the user's CV (personal data removed).",
    'Answer exactly root = Col([PrepBrief(jobTitle, [PrepPoint(topic, why, tip), ...], note)]) and nothing else.',
    "- 3-5 points the interviewer will likely ask about. why: name what in the post (or CV) makes it likely. tip: what from the CV to mention; if the CV has nothing for it, say so honestly and suggest how to answer without inventing experience.",
    "- note: one short line on how the practice works (questions one by one, about 10 minutes).",
  ],
};

function proactivePrompt(input: { task: ProactiveTask; lang: AiLang; data: string }, language: string) {
  return [language, ...PROACTIVE[input.task], "DATA (from the user's browser; personal data replaced by tokens):", fence(input.data)].join("\n");
}
