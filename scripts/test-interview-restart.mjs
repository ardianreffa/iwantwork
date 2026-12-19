// Interview: "Start over" in the room, "Repeat the interview" in the report, and the dictation help
// (steps, red "Done speaking" + recording indicator with seconds, the message when it stops by itself).
// Server with AI_MOCK=ok; speech recognition and ElevenLabs are stubbed. Usage: BASE_URL=http://localhost:3100 node scripts/test-interview-restart.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { JOBS, seedUser } from "./ask-helpers.mjs";

const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
await page.evaluateOnNewDocument(() => {
  // a fake recognizer: ends by itself 1.5 s after start unless stopped (silence)
  window.__recs = 0;
  window.__cancelled = 0;
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      window.__recs++;
      this.t = setTimeout(() => this.onend && this.onend(), 1500 + (window.__recMs || 0));
    }
    stop() {
      clearTimeout(this.t);
      setTimeout(() => this.onend && this.onend(), 30);
    }
    abort() {
      window.__cancelled++;
      clearTimeout(this.t);
      setTimeout(() => this.onend && this.onend(), 30);
    }
  };
  window.__confirms = [];
  window.confirm = (m) => (window.__confirms.push(m), window.__confirmAnswer !== false);
});
await page.setRequestInterception(true);
page.on("request", (r) => (r.url().endsWith("/api/tts") && r.method() === "GET" ? r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ elevenlabs: false, perSession: 0 }) }) : r.continue()));
const sessions = () => page.evaluate(() => { const d = JSON.parse(localStorage.getItem("iwantwork-interviews") || "{}"); return d.state?.sessions ?? []; });
const ready = () => page.waitForFunction(() => { const s = document.querySelector('[data-testid="iv-screen"]'); const a = document.querySelector('[data-testid="iv-answer"]'); return s && s.dataset.streaming === "0" && a && !a.disabled; }, { timeout: 90000, polling: 300 });
async function setup(lang, input) {
  await seedUser(page, "saved-jobs", { lang });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click(`[data-testid="iv-lang-${lang}"]`);
  await page.click('[data-interviewer="male"]');
  await page.$eval('[data-testid="iv-read-aloud"]', (e) => e.checked && e.click());
  await page.click(`[data-testid="iv-${input}"]`);
  await page.click('[data-testid="iv-start"]');
  await ready();
}
try {
  await page.setViewport({ width: 1366, height: 900 });
  // ---- Start over in the room
  await setup("en", "type");
  const [a] = await sessions();
  await page.type('[data-testid="iv-answer"]', "A draft answer that will not be kept.");
  await page.evaluate(() => (window.__confirmAnswer = false));
  await page.click('[data-testid="iv-restart"]');
  check((await page.evaluate(() => window.__confirms.at(-1))) === "Start over? The answers of this session are not saved." && (await sessions()).length === 1 && (await sessions())[0].id === a.id, "Start over asks first; answering No changes nothing");
  await page.evaluate(() => (window.__confirmAnswer = true));
  await page.click('[data-testid="iv-restart"]');
  await sleep(500);
  await ready();
  const after = await sessions();
  const b = after[0];
  check(after.length === 1 && b.id !== a.id && b.turns.length <= 1 && !b.turns.some((t) => t.answer), `Yes: a new session, the old one is not kept (${after.length} session, new id)`);
  check(["jobId", "jobTitle", "company", "cvId", "lang", "minutes", "interviewer"].every((k) => b[k] === a[k]), `same settings: ${b.jobTitle} · ${b.lang} · ${b.minutes} min · ${b.interviewerName}`);
  check((await page.$eval('[data-testid="iv-answer"]', (e) => e.value)) === "", "the answer box is empty again");
  check(!!(await page.$('[data-testid="iv-greeting"]')) || !!(await page.$('[data-testid="iv-screen"]')), "the interview runs again from its first question");

  // ---- Repeat the interview in the report
  await page.type('[data-testid="iv-answer"]', "At my internship I handled about forty customers a day at the service desk and kept them informed while their cases were checked, and the supervisor said the queue was shorter.");
  await page.click('[data-testid="iv-send"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="iv-screen"]')?.dataset.streaming === "0" && document.querySelectorAll("[data-question]").length >= 1, { timeout: 90000 });
  await ready();
  await page.click('[data-testid="iv-end"]');
  await page.waitForSelector('[data-testid="iv-repeat"]', { timeout: 120000 });
  const order = await page.evaluate(() => { const r = document.querySelector('[data-testid="iv-repeat"]'); const s = document.querySelector('[data-testid="iv-summary"]'); return !!r && !!s && !!(r.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING); });
  check(order, "the report has a clear 'Repeat the interview' button above the summary");
  const before = (await sessions()).length;
  await page.click('[data-testid="iv-repeat"]');
  await ready();
  const s2 = await sessions();
  check(s2.length === before + 1 && s2[0].id !== b.id && s2.some((x) => x.id === b.id) && s2[0].jobId === b.jobId && s2[0].interviewer === b.interviewer, `Repeat: a new session with the same settings; the report of the first one is kept (${before} → ${s2.length})`);

  // ---- dictation help (Indonesian text too)
  await setup("id", "voice");
  await page.click('[data-testid="iv-voice"]').catch(() => {});
  const steps = await page.$eval('[data-testid="iv-dictation-steps"]', (e) => e.textContent).catch(() => null);
  check(steps === "1. Klik Mulai bicara. 2. Bicaralah. 3. Klik Selesai bicara saat jawabanmu selesai. Lalu cek teksnya dan klik Kirim jawaban.", `the steps are above the button: ${steps?.slice(0, 50)}`);
  await page.evaluate(() => (window.__recMs = 4000));
  await page.click('[data-testid="iv-mic"]');
  await page.waitForSelector('[data-testid="iv-recording"]');
  await sleep(500); // the button colour fades in
  const red = await page.$eval('[data-testid="iv-mic"]', (e) => ({ txt: e.textContent.trim(), cls: e.className, bg: getComputedStyle(e).backgroundColor, on: e.dataset.listening }));
  check(/Selesai bicara/.test(red.txt) && /btn-rec/.test(red.cls) && /^rgb\((217, 45, 32|180, 35, 24)\)$/.test(red.bg) && red.on === "1", `recording: the button says "${red.txt}" and is red (${red.bg})`);
  const dot = await page.$eval(".rec-dot", (e) => ({ anim: getComputedStyle(e).animationName, bg: getComputedStyle(e).backgroundColor }));
  check(/rec-blink/.test(dot.anim), `a blinking dot (${dot.anim})`);
  await sleep(2300);
  const secs = await page.$eval('[data-testid="iv-rec-secs"]', (e) => e.textContent);
  check(/^0:0[2-3]$/.test(secs), `the counter runs (${secs})`);
  await page.click('[data-testid="iv-mic"]');
  await sleep(400);
  check(!(await page.$('[data-testid="iv-recording"]')) && !(await page.$('[data-testid="iv-dictation-silent"]')), "pressing Selesai bicara stops it, with no 'stopped by itself' message");
  check(/Mulai bicara/.test(await page.$eval('[data-testid="iv-mic"]', (e) => e.textContent)), "the button is Mulai bicara again");
  await page.evaluate(() => (window.__recMs = 0));
  await page.click('[data-testid="iv-mic"]');
  await page.waitForSelector('[data-testid="iv-dictation-silent"]', { timeout: 8000 });
  const msg = await page.$eval('[data-testid="iv-dictation-silent"]', (e) => e.textContent);
  check(msg === "Dikte berhenti karena tidak ada suara. Klik Mulai bicara lagi untuk melanjutkan.", `silence: "${msg}"`);
  // Start over while listening stops the microphone first
  await page.click('[data-testid="iv-mic"]');
  await page.evaluate(() => (window.__recMs = 8000, (window.__cancelled = 0)));
  await sleep(200);
  await page.click('[data-testid="iv-restart"]');
  await sleep(600);
  check((await page.evaluate(() => window.__cancelled)) >= 1, "Start over while recording stops the dictation");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/interview-restart-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
