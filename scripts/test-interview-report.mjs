// Final report (server with AI_MOCK=ok, no AI calls; sessions are written into the browser):
//  - End pressed before the last answer had a score card: the card in the final report counts, the
//    weakest answer is the lowest of ALL answers (here the last), the overall score is the mean of
//    the per-answer scores, one pair of quotes, no empty "weak sentences" box
//  - every answer ≥ 85 → the title changes
// Usage: BASE_URL=http://localhost:3100 node scripts/test-interview-report.mjs
import { launch, BASE } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";

const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const card = (q, s, r, c, weak) => `report = InterviewReportCard(${JSON.stringify(q)}, ${s}, ${r}, ${c}, ["Kalimat kuat."], ${JSON.stringify(weak)}, "Contoh jawaban dengan 120 komponen.")`;
const mk = (program, question, answer) => ({ program, meta: null, question, kind: "behavioral", answer });
const Q = ["Pertanyaan satu?", "Pertanyaan dua?", "Pertanyaan tiga?"];
function session(id, scores, answers) {
  const [a, b, c] = scores;
  const turns = [
    mk(`root = Col([InterviewQuestionCard(${JSON.stringify(Q[0])}, "motivation", 90, "", "cv")])`, Q[0], answers[0]),
    mk(`root = Col([report, InterviewQuestionCard(${JSON.stringify(Q[1])}, "behavioral", 90, "", "cv")])\n${card(Q[0], a, a, a, [])}`, Q[1], answers[1]),
    mk(`root = Col([report, InterviewQuestionCard(${JSON.stringify(Q[2])}, "behavioral", 90, "", "cv")])\n${card(Q[1], b, b, b, ["kalimat lemah dua"])}`, Q[2], answers[2]),
  ];
  // End was pressed: no card for answer three in any turn; only the final report has it
  const summary = `root = Col([InterviewTransition("Terima kasih.", true), report, InterviewSummary(82, 82, 82, 82, ["a", "b", "c"], ["d", "e", "f"], ${JSON.stringify(Q[0])}, "Penjelasan AI."), NextSteps([])])\n${card(Q[2], c, c, c, [])}`;
  return { id, jobId: null, jobTitle: "Customer Service", company: "", cvId: "base", cvLabel: "Main CV", lang: "id", minutes: 5, interviewer: "id-male", interviewerName: "Agus", startedAt: new Date(Date.now() - 600000).toISOString(), endedAt: new Date().toISOString(), turns, summary, summaryMeta: null, scores: null, ttsChars: 0 };
}
async function open(s) {
  await seedUser(page, "has-cv", { lang: "id" });
  await page.evaluate((x) => localStorage.setItem("iwantwork-interviews", JSON.stringify({ state: { sessions: [x] }, version: 3 })), s);
  await page.goto(BASE + "/interview", { waitUntil: "networkidle0" });
  await page.click("[data-open-session]");
  await page.waitForSelector("[data-weakest]", { timeout: 30000 });
  return page.evaluate(() => ({
    title: document.querySelector("[data-weakest-title]").innerText,
    turn: document.querySelector("[data-weakest]").dataset.weakestTurn,
    box: document.querySelector("[data-weakest]").innerText.replace(/\s+/g, " "),
    strong: !!document.querySelector("[data-all-strong]"),
    overall: document.querySelector('[data-score="Keseluruhan"] div')?.textContent,
    page: document.querySelector("main").innerText.replace(/\s+/g, " "),
  }));
}
try {
  await page.setViewport({ width: 1440, height: 1100 });
  // the last answer (60) is lower than the others (92, 88); the AI's own pick (question one) is ignored
  let r = await open(session("r1", [92, 88, 60], ["Jawaban satu.", "Jawaban dua.", '"Jawaban tiga: kami bagi tugas."']));
  check(r.turn === "2" && r.box.includes("Pertanyaan tiga?"), `weakest = the LAST answer (60), not an answer with 92: ${r.box.slice(0, 110)}`);
  check(r.title === "Jawaban paling lemah" && !r.strong, `title: ${r.title}`);
  check(r.overall === "80", `overall = mean of the per-answer scores (92, 88, 60 → 80), not the AI's 82: ${r.overall}`);
  check(/Jawabanmu: “Jawaban tiga: kami bagi tugas\.”/.test(r.box) && !/[“"]{2}/.test(r.box), `one pair of quotes: ${r.box.slice(r.box.indexOf("Jawabanmu"), r.box.indexOf("Jawabanmu") + 60)}`);
  check(r.box.includes("rata-rata 60"), "…with its own average (60)");
  check(r.page.includes("Tidak ada kalimat lemah di jawaban ini.") && !/Kalimat lemah\s*—/.test(r.page), "an empty weak-sentences box says so instead of a bare dash");
  // every answer is strong
  r = await open(session("r2", [95, 90, 88], ["Jawaban satu.", "Jawaban dua.", "Jawaban tiga."]));
  check(r.strong && /masih bisa ditingkatkan/.test(r.title) && !/paling lemah/i.test(r.box) && r.turn === "2", `all ≥ 85: title "${r.title}" + "Semua jawabanmu sudah kuat" (lowest: turn ${+r.turn + 1})`);
  check(r.overall === "91", `overall 91 = mean(95, 90, 88): ${r.overall}`);
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
