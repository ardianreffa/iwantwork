// Interview guards in code (no browser, no AI): the interviewer's name is never the candidate's,
// {nama} is the first name, answers are checked before sending, limits and prompt rules.
// Usage: npm run test:interview-guard
import { buildPrompt, maxTokensFor, parseTaskInput } from "../src/lib/ai-tasks";
import { answerProblem, fixInterviewerName, fixInterviewerNameInProgram, isReminder, MAX_ANSWER, MAX_REMINDERS, reminderText, sessionCallLimit } from "../src/lib/interview-guard";
import { EMPTY_PROFILE } from "../src/lib/cv";
import { restore } from "../src/lib/pii";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const eq = (a: string, b: string, msg: string) => check(a === b, `${msg}${a === b ? "" : `\n     got  ${a}\n     want ${b}`}`);

// ---- the interviewer's name used for the candidate
eq(fixInterviewerName("Terima kasih, Pak Agus. Jawaban yang jelas.", "Agus"), "Terima kasih, {nama}. Jawaban yang jelas.", "Pak Agus said by Agus → {nama}");
eq(fixInterviewerName("Thank you, Mr Mike, that was clear.", "Mike"), "Thank you, {nama}, that was clear.", "Mr Mike said by Mike → {nama}");
eq(fixInterviewerName("Baik, Agus, pertanyaan berikutnya.", "Agus"), "Baik, {nama}, pertanyaan berikutnya.", "bare Agus → {nama}");
eq(fixInterviewerName("Halo, saya Agus, manajer perekrutan.", "Agus"), "Halo, saya Agus, manajer perekrutan.", "the interviewer introducing himself is left alone");
eq(fixInterviewerName("Hi, I'm Eryn, an HR recruiter. Thanks, Eryn.", "Eryn"), "Hi, I'm Eryn, an HR recruiter. Thanks, {nama}.", "'I'm Eryn' kept, 'Thanks, Eryn' fixed");
eq(fixInterviewerName("Terima kasih, Kak {nama}.", "Agus"), "Terima kasih, Kak {nama}.", "a good sentence is untouched");
eq(fixInterviewerName("Agustina bekerja di sana.", "Agus"), "Agustina bekerja di sana.", "a longer name that starts the same is untouched");
eq(fixInterviewerName("Thank you, Pak Arunika!", "Arunika"), "Thank you, {nama}!", "Arunika too");
const prog = 'root = Col([t])\nt = InterviewTransition("Terima kasih, Pak Agus. Saya Agus.")';
eq(fixInterviewerNameInProgram(prog, "Agus"), 'root = Col([t])\nt = InterviewTransition("Terima kasih, {nama}. Saya Agus.")', "in a program: strings only");
eq(fixInterviewerNameInProgram(prog, "Mike"), prog, "another interviewer: nothing changes");

// ---- {nama} → the first name, never the full name for the AI
const rina = { ...EMPTY_PROFILE, fullName: "Rina Wijaya" };
eq(restore("Terima kasih, {nama}. Kak {nama}, lanjut.", rina), "Terima kasih, Rina. Kak Rina, lanjut.", "{nama} → first name");
eq(restore('x "{nama}"', rina, true), 'x "Rina"', "inside a program");
eq(restore("Terima kasih, {nama}. Lanjut.", EMPTY_PROFILE), "Terima kasih. Lanjut.", "no name: the token and its comma just go");
eq(restore("{nama}, siap?", EMPTY_PROFILE), "siap?", "no name at the start");
eq(restore("Halo [NAMA] dan {nama}", rina), "Halo Rina Wijaya dan Rina", "[NAMA] stays the full name, {nama} the first");

// ---- answers before sending
check(answerProblem("") === "short" && answerProblem("Ya.") === "short" && answerProblem("Saya mau") === "short", "empty / under 3 words → short");
check(answerProblem("aaaaaaaaaaaa bbbbbbbb cccccccc") === "gibberish", "one character repeated → gibberish");
check(answerProblem("asdfgh jklqwe zxcvbn mnbvcx") === "gibberish", "keyboard mashing → gibberish");
check(answerProblem("ha ha ha ha ha ha ha ha") === "gibberish", "one word repeated → gibberish");
check(answerProblem("123 456 789 000 111") === "gibberish", "digits only → gibberish");
check(answerProblem("!!! ??? ... ,,, ;;;") !== "ok", "symbols only → not sent");
check(answerProblem("Saya menangani sekitar 40 nasabah per hari di meja customer service.") === "ok", "a real answer is ok");
check(answerProblem("I led a team of five and shipped the project on time.") === "ok" && answerProblem("My strengths are patience and communication.") === "ok", "real English answers are ok");
check(answerProblem("Saya bisa SQL, Excel, dan Power BI.") === "ok", "tool names are ok");

// ---- limits and the server side
check(MAX_ANSWER === 1500 && MAX_REMINDERS === 3 && sessionCallLimit(5) === 12 && sessionCallLimit(10) === 20, "1500 characters, 3 reminders, 12 / 20 AI calls");
check(maxTokensFor("interview-turn") === 2200 && maxTokensFor("interview-summary") === 2800 && maxTokensFor("dictation-fix") === 600 && maxTokensFor("ask") === undefined, "max output tokens per kind of screen");
const body = { task: "interview-turn", lang: "id", mode: "next", remainingSec: 200, job: null, cv: "x", interviewer: { name: "Agus", role: "Hiring manager" }, history: [{ question: "Q?", kind: "behavioral", answer: "a".repeat(5000) }] };
const parsed = parseTaskInput(body);
check(typeof parsed !== "string" && parsed.task === "interview-turn" && parsed.history[0].answer.length === 1500, "the server cuts an answer at 1500 characters");
const prompt = typeof parsed === "string" ? "" : buildPrompt(parsed);
check(/NAMES: the interviewer is Agus/.test(prompt) && /\{nama\}/.test(prompt) && /NEVER call the candidate Agus/.test(prompt) && /terima kasih, Pak Agus/.test(prompt), "the prompt says who is who and asks for {nama}");
check(/InterviewReminder\(/.test(prompt) && /off-topic/.test(prompt) && /no report card, no next question/.test(prompt), "the prompt offers the reminder for off-topic answers");
const first = parseTaskInput({ ...body, history: [] });
check(typeof first !== "string" && !/InterviewReminder\(/.test(buildPrompt(first)) && /NAMES:/.test(buildPrompt(first)), "the first turn has the name rules but no reminder");
const sum = parseTaskInput({ ...body, task: "interview-summary", reason: "ended", lastUnscored: false });
check(typeof sum !== "string" && /NAMES: the interviewer is Agus/.test(buildPrompt(sum)), "the summary prompt has the name rules too");
check(!/Rina/.test(prompt), "no real name in the prompt");

// ---- the reminder program
const rem = 'root = Col([r])\nr = InterviewReminder("Mari kembali ke wawancara.")';
check(isReminder(rem) && reminderText(rem) === "Mari kembali ke wawancara." && !isReminder('root = Col([a])\na = InterviewReportCard("q", 1,2,3,[],[],"")'), "a reminder program is recognised, a report is not");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
