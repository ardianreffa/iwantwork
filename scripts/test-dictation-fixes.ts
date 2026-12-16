// Fix A safety rules: a suggested pair is kept only when it fixes a mis-hearing and adds nothing.
// Run: npm run test:dictation
import { buildPrompt, parseTaskInput, type TaskInput } from "@/lib/ai-tasks";
import { applyFixes, validFixes } from "@/lib/dictation";

const cv = "Data Analyst. Skills: SQL, Power BI, Excel, Python. Built a sales dashboard used by 5 branches.";
const job = "We need a Data Analyst with SQL and Looker Studio. You will build dashboards and run A/B tests.";
const question = "Tell me about a dashboard you built.";
const answer = "Saya bikin dash board penjualan pakai sequel dan power bee eye, datanya dari eksel. Dipakai 5 cabang.";
const src = [cv, job, question];

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const keep = (heard: string, meant: string) => validFixes([{ heard, meant }], answer, src).length === 1;

check(keep("sequel", "SQL"), "sequel → SQL (SQL is in the CV)");
check(keep("power bee eye", "Power BI"), "power bee eye → Power BI (fewer words, in the CV)");
check(keep("eksel", "Excel"), "eksel → Excel");
check(keep("dash board", "dashboard"), "dash board → dashboard (same letters)");
check(keep("Sequel", "SQL"), "capital letters in 'heard' still match");
check(!keep("penjualan", "enterprise sales"), "rejects new words not in CV/job/question (penjualan → enterprise sales)");
check(!keep("5 cabang", "15 cabang"), "rejects a changed number");
check(!keep("sequel", "SQL and Python"), "rejects a longer phrase that adds a skill");
check(!keep("tableau", "Tableau"), "rejects a 'heard' that is not in the answer");
check(!keep("[NAMA]", "Rina"), "rejects personal-data tokens");
check(!keep("dari", "dari"), "rejects no-op pairs");
const many = validFixes([{ heard: "sequel", meant: "SQL" }, { heard: "sequel", meant: "SQL" }], answer, src);
check(many.length === 1, "drops duplicates");

// What the real AI (Nebius DeepSeek) suggested for three dictated answers: all are kept
const realJob = "Junior Data Analyst. We need SQL, Power BI or Looker Studio, Excel. You will build dashboards, run A/B tests and present insights to stakeholders.";
const realCv = "Skills: SQL, Power BI, Excel, Python, Google Looker Studio. Cleaned data with Python pandas.";
const real: [string, string, string][] = [
  ["Waktu magang saya bikin dash board penjualan pakai sequel dan power bee eye, terus datanya saya bersihin pakai paidon pandas.", "paidon pandas", "Python pandas"],
  ["saya jelaskan insait utamanya ke stek holder", "insait", "insight"],
  ["saya jelaskan insait utamanya ke stek holder", "stek holder", "stakeholder"],
  ["kasih link ke luker studio.", "luker studio", "Looker Studio"],
  ["I ran an a b test on the promo banner", "a b test", "A/B test"],
  ["then I showed it in power b i.", "power b i", "Power BI"],
];
for (const [ans, heard, meant] of real) check(validFixes([{ heard, meant }], ans, [realCv, realJob, ""]).length === 1, `real AI suggestion kept: ${heard} → ${meant}`);

const fixed = applyFixes(answer, [{ heard: "sequel", meant: "SQL" }, { heard: "power bee eye", meant: "Power BI" }]);
check(fixed === "Saya bikin dash board penjualan pakai SQL dan Power BI, datanya dari eksel. Dipakai 5 cabang.", `apply chosen only: "${fixed}"`);
check(applyFixes("sequels and sequel.", [{ heard: "sequel", meant: "SQL" }]) === "sequels and SQL.", "whole words only (sequels untouched)");

// Fix B: the grading prompts are told about dictation only when an answer was dictated
const body = (dictated: boolean, task: string) => ({ task, lang: "id", reason: "ended", mode: "next", remainingSec: 300, job: { title: "Data Analyst", company: "", description: job }, cv, interviewer: { name: "Agus", role: "Recruiter" }, history: [{ question, kind: "behavioral", answer, dictated }] });
for (const task of ["interview-turn", "interview-summary"]) {
  const withNote = buildPrompt(parseTaskInput(body(true, task)) as TaskInput);
  const without = buildPrompt(parseTaskInput(body(false, task)) as TaskInput);
  check(/A1 \(dictated\)/.test(withNote) && /Never lower a score for such a word/.test(withNote), `${task}: dictated answer is marked and the grader is told not to penalise mis-hearings`);
  check(!/DICTATED ANSWERS/.test(without), `${task}: no dictation note for typed answers`);
}
const fixPrompt = buildPrompt(parseTaskInput({ task: "dictation-fix", lang: "id", answer, question, cv, job }) as TaskInput);
check(/Do NOT: rephrase/.test(fixPrompt) && fixPrompt.includes("power bee eye"), "dictation-fix prompt: only mis-hearings, the answer is included");

console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
