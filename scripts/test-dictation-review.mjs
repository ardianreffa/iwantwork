// Fix A in the browser: after the user stops speaking, the AI suggests fixes for misheard words;
// the user ticks some and applies them; a suggestion that adds new words is hidden; the sent
// answer is marked as dictated (Fix B). Speech is faked; run against a server with AI_MOCK=ok.
import { launch } from "./browser.mjs";
import { BASE, JOBS, seedUser, sleep } from "./ask-helpers.mjs";

const out = process.argv[2];
const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const SAID = "Saya membuat dash board untuk pelanggan pakai sequel dan power bee eye, datanya dari eksel";

await page.evaluateOnNewDocument((said) => {
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => new MediaStream() }, configurable: true });
  class FakeRec {
    start() {
      setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: said }], { isFinal: true })] }), 200);
    }
    stop() { setTimeout(() => this.onend?.(), 50); }
    abort() { setTimeout(() => this.onend?.(), 0); }
  }
  window.SpeechRecognition = FakeRec;
  window.webkitSpeechRecognition = FakeRec;
}, SAID);
const bodies = [];
page.on("request", (r) => { if (r.url().endsWith("/api/ai") && r.method() === "POST") bodies.push(JSON.parse(r.postData() || "{}")); });

try {
  await page.setViewport({ width: 1440, height: 1100 });
  await seedUser(page, "saved-jobs", { lang: "en" });
  // the user's CV names the tools they talk about
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("iwantwork-data"));
    for (const cv of [v.state.cv, ...(v.state.tailored ?? []).map((t) => t.cv)]) cv.skills = [...cv.skills, "SQL", "Power BI", "Excel"];
    localStorage.setItem("iwantwork-data", JSON.stringify(v));
  });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click('[data-testid="iv-read-aloud"]');
  await page.click('[data-testid="iv-voice"]');
  await page.click('[data-testid="iv-start"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled, { timeout: 60000, polling: 300 });
  await page.evaluate(() => [...document.querySelectorAll(".chip")].find((b) => /Speak/.test(b.textContent))?.click());
  await page.waitForSelector('[data-testid="iv-mic"]');
  await page.click('[data-testid="iv-mic"]');
  await sleep(600);
  check((await page.$eval('[data-testid="iv-answer"]', (e) => e.value)) === SAID, "dictated text is in the answer box");
  check(!(await page.$('[data-testid="iv-dictation-review"]')), "no review while still speaking");
  await page.click('[data-testid="iv-mic"]'); // stop speaking
  await page.waitForSelector('[data-component="DictationReview"]', { timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="iv-dictation-review"]')?.dataset.streaming === "0", { timeout: 30000 });
  const fixReq = bodies.find((b) => b.task === "dictation-fix");
  check(!!fixReq && fixReq.answer === SAID && /Data|Admin|Customer|\w/.test(fixReq.cv), `one dictation-fix request with the answer, CV and question (${bodies.filter((b) => b.task === "dictation-fix").length} request)`);
  const shown = await page.$$eval("[data-fix]", (els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
  check(shown.length === 4, `4 suggestions shown before → after: ${JSON.stringify(shown)}`);
  check(!shown.some((s) => /pelanggan/.test(s)), "the suggestion that adds new words (pelanggan → enterprise B2B clients) is hidden");
  check(!!(await page.$("[data-dropped='1']")), "the page says 1 suggestion was hidden");
  check((await page.$eval('[data-testid="iv-answer"]', (e) => e.value)) === SAID, "nothing changed before the user chooses");
  if (out) await page.$eval('[data-testid="iv-dictation-review"]', (e) => e.scrollIntoView());
  if (out) await (await page.$('[data-component="DictationReview"]')).screenshot({ path: `${out}/dictation-review.png` });
  // untick "eksel → Excel", apply the other 3
  await page.click("[data-fix='eksel'] input");
  const btn = await page.$eval("[data-apply-fixes]", (b) => b.innerText);
  check(/Apply 3 selected/.test(btn), `button follows the choice: "${btn}"`);
  await page.click("[data-apply-fixes]");
  await sleep(300);
  const after = await page.$eval('[data-testid="iv-answer"]', (e) => e.value);
  check(after === "Saya membuat dashboard untuk pelanggan pakai SQL dan Power BI, datanya dari eksel", `only the ticked fixes applied: "${after}"`);
  check(!(await page.$('[data-component="DictationReview"]')), "the review closes after applying");
  await page.click('[data-testid="iv-send"]');
  await sleep(1500);
  const turn = bodies.filter((b) => b.task === "interview-turn").pop();
  const last = turn?.history?.[turn.history.length - 1];
  check(last?.dictated === true && last.answer === after, "the sent answer is marked dictated for the grader (Fix B)");

  // "Keep my text as is": nothing changes
  await page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled, { timeout: 60000, polling: 300 });
  await page.click('[data-testid="iv-mic"]');
  await sleep(600);
  await page.click('[data-testid="iv-mic"]');
  await page.waitForSelector("[data-keep-text]", { timeout: 30000 });
  const before = await page.$eval('[data-testid="iv-answer"]', (e) => e.value);
  await page.click("[data-keep-text]");
  await sleep(300);
  const kept = await page.$eval('[data-testid="iv-answer"]', (e) => e.value);
  const open = !!(await page.$('[data-component="DictationReview"]'));
  check(kept === SAID && kept === before && !open, `'Keep my text as is' changes nothing and closes the review (review open: ${open}; text: "${kept}")`);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
