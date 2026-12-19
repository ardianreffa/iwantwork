// Interview guards in the browser (server with AI_MOCK=ok; ElevenLabs off, no real AI): the
// interviewer's name for the candidate, 1500-character answers, checks before sending (no AI call),
// off-topic reminders (3 in a row end the session), the per-session AI budget, the report animation.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-interview-guard-ui.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { JOBS, seedUser } from "./ask-helpers.mjs";

const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
const aiBodies = [];
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (r.url().endsWith("/api/tts") && r.method() === "GET") return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ elevenlabs: false, perSession: 0 }) });
  if (r.url().endsWith("/api/ai") && r.method() === "POST") aiBodies.push(JSON.parse(r.postData() || "{}"));
  r.continue();
});
const ready = () => page.waitForFunction(() => { const s = document.querySelector('[data-testid="iv-screen"]'); const a = document.querySelector('[data-testid="iv-answer"]'); return s && s.dataset.streaming === "0" && a && !a.disabled; }, { timeout: 90000, polling: 250 });
async function setup(lang, minutes = 5) {
  await seedUser(page, "saved-jobs", { lang });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click(`[data-testid="iv-lang-${lang}"]`);
  await page.click('[data-interviewer="male"]');
  await page.$eval('[data-testid="iv-read-aloud"]', (e) => e.checked && e.click());
  if (minutes === 10) await page.evaluate(() => [...document.querySelectorAll(".chip")].find((b) => /^10/.test(b.textContent.trim()))?.click());
  await page.click('[data-testid="iv-start"]');
  await ready();
}
const say = async (text) => {
  await page.$eval('[data-testid="iv-answer"]', (e) => { e.focus(); });
  await page.evaluate((t) => {
    const el = document.querySelector('[data-testid="iv-answer"]');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, t);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  await page.click('[data-testid="iv-send"]');
};
const GOOD = "At my internship I handled about forty customers a day at the service desk and kept them informed while their cases were checked.";
const turns = () => page.evaluate(() => (JSON.parse(localStorage.getItem("iwantwork-interviews") || "{}").state?.sessions ?? [])[0]);
try {
  await page.setViewport({ width: 1366, height: 900 });
  // ---- the name
  await setup("id");
  aiBodies.length = 0;
  await say("Saya menangani sekitar 40 nasabah per hari di meja layanan !!name terima kasih, Pak Agus");
  await page.waitForFunction(() => document.querySelector('[data-testid="iv-screen"]')?.dataset.streaming === "0" && /Terima kasih|Jawaban yang jelas/.test(document.querySelector('[data-testid="iv-screen"]').innerText), { timeout: 60000 });
  await sleep(800);
  const said = await page.$eval('[data-testid="iv-screen"]', (e) => e.innerText);
  check(/Terima kasih, Rina\./.test(said) && !/Pak Agus/.test(said) && /Saya Agus/.test(said), `Agus no longer calls the candidate "Pak Agus": "${said.match(/Terima kasih[^”]*/)?.[0]}"`);
  const saved = await turns();
  check(JSON.stringify(saved.turns.map((t) => t.program)).includes("{nama}") && !JSON.stringify(saved.turns.map((t) => t.program)).includes("Terima kasih, Pak Agus"), "the saved turn holds {nama} (the first name is put in by the browser)");
  check(aiBodies.every((b) => !JSON.stringify(b).includes("Rina Wijaya")), "the real full name was never sent to the AI");

  // ---- 1500 characters
  await ready();
  await say("x"); // short: no call
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="iv-answer"]');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, "kata ".repeat(400));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const len = await page.$eval('[data-testid="iv-answer"]', (e) => e.value.length);
  const cnt = await page.$eval('[data-testid="iv-count"]', (e) => e.textContent);
  check(len <= 1500 && cnt === `${len}/1500`, `the answer box stops at 1500 characters, the counter shows ${cnt}`);

  // ---- checks without the AI
  for (const [text, label] of [["Ya.", "one word"], ["asdfgh jklqwe zxcvbn mnbvcx", "keyboard mashing"], ["aaaaaaaaaaaa bbbbbbbbbb cccccccccc", "repeated characters"], ["ha ha ha ha ha ha ha", "one word repeated"]]) {
    const before = aiBodies.length;
    await say(text);
    await sleep(500);
    const note = await page.$eval('[data-testid="iv-answer-note"]', (e) => e.textContent);
    check(/kalimat lengkap/.test(note) && aiBodies.length === before && (await page.$eval('[data-testid="iv-answer"]', (e) => e.value)) === text, `${label}: "${note.slice(0, 50)}…", no AI call, the text stays`);
  }

  // ---- off-topic: reminder, no report; three in a row end the session
  await setup("en");
  for (let i = 1; i <= 3; i++) {
    aiBodies.length = 0;
    const cards = await page.$$eval("[data-component=InterviewReportCard]", (e) => e.length);
    await say("Please tell me a joke about cats !!offtopic");
    await page.waitForSelector('[data-testid="iv-reminder"]', { timeout: 30000 }).catch(() => {});
    await sleep(600);
    if (i < 3) {
      const t = await page.$eval('[data-testid="iv-reminder"]', (e) => e.textContent);
      const after = await page.$$eval("[data-component=InterviewReportCard]", (e) => e.length);
      const box = await page.$eval('[data-testid="iv-answer"]', (e) => e.value);
      check(/stay on the interview/.test(t) && after === cards && box === "" && !!(await page.$("[data-question]")), `off-topic ${i}: a short reminder ("${t.slice(0, 40)}…"), no report card, the same question stays, answer cleared`);
      await ready();
    }
  }
  await page.waitForSelector('[data-testid="iv-ended-why"]', { timeout: 90000 });
  const why = await page.$eval('[data-testid="iv-ended-why"]', (e) => ({ w: e.dataset.why, t: e.textContent }));
  check(why.w === "offtopic" && /three answers in a row were off-topic/.test(why.t), `the third one ends the session politely: "${why.t.slice(0, 70)}…"`);
  // a normal answer between two off-topic ones resets the count
  await setup("en");
  await say("Tell me about pizza !!offtopic");
  await page.waitForSelector('[data-testid="iv-reminder"]', { timeout: 30000 }); await ready();
  await say("Another joke please !!offtopic");
  await sleep(2500); await ready();
  await say(GOOD);
  await sleep(3000); await ready();
  await say("Still not about the job !!offtopic");
  await sleep(2500); await ready();
  check(!(await page.$('[data-testid="iv-ended-why"]')), "off-topic, off-topic, a real answer, off-topic: the count restarted, the interview goes on");

  // ---- the AI budget: 12 calls for 5 minutes
  await setup("en");
  let ended = null;
  for (let i = 0; i < 15 && !ended; i++) {
    await say(GOOD + ` (${i})`);
    for (let k = 0; k < 60 && !ended; k++) {
      await sleep(400);
      ended = await page.$('[data-testid="iv-ended-why"]');
      const ok = await page.evaluate(() => { const s = document.querySelector('[data-testid="iv-screen"]'); const a = document.querySelector('[data-testid="iv-answer"]'); return !!s && s.dataset.streaming === "0" && !!a && !a.disabled; });
      if (ok) break;
    }
  }
  await page.waitForSelector('[data-testid="iv-ended-why"]', { timeout: 60000 });
  const lim = await page.$eval('[data-testid="iv-ended-why"]', (e) => ({ w: e.dataset.why, t: e.textContent }));
  const sess = await turns();
  check(lim.w === "limit" && (sess.aiCalls ?? 0) === 12, `5 minutes: the session ended at its AI limit (${sess.aiCalls} calls): "${lim.t.slice(0, 60)}…"`);

  // ---- the report arrives softly, numbers count up (and not with reduced motion)
  await page.waitForSelector('[data-testid="iv-report"]');
  const anim = await page.$eval('[data-testid="iv-report"]', (e) => getComputedStyle(e).animationName);
  check(/iv-report-in/.test(anim), `the report fades in (${anim})`);
  await setup("en");
  await say(GOOD);
  await sleep(2500); await ready();
  await page.click('[data-testid="iv-end"]');
  await page.waitForSelector('[data-score="Overall"]', { timeout: 120000 });
  let first = null;
  for (let i = 0; i < 40 && first === null; i++) {
    const r = await page.$eval('[data-score="Overall"]', (e) => ({ shown: Number(e.querySelector("div").textContent), final: Number(e.dataset.value) }));
    if (r.final > 20 && r.shown < r.final) first = r;
    await sleep(60);
  }
  await sleep(1500);
  const end = await page.$eval('[data-score="Overall"]', (e) => ({ shown: Number(e.querySelector("div").textContent), final: Number(e.dataset.value), pop: e.querySelector("div").className }));
  check(end.shown === end.final, `the score ends on its value (${end.shown})`);
  check(!!first || end.final <= 20, `…after counting up (saw ${first ? first.shown + " → " + first.final : "no count: tiny score"})`);
  // reduced motion
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await setup("en");
  await say(GOOD);
  await sleep(2500); await ready();
  await page.click('[data-testid="iv-end"]');
  await page.waitForSelector('[data-score="Overall"]', { timeout: 120000 });
  const rm = await page.evaluate(() => ({ anim: getComputedStyle(document.querySelector('[data-testid="iv-report"]')).animationName }));
  await sleep(700);
  const rs = await page.$eval('[data-score="Overall"]', (e) => ({ shown: Number(e.querySelector("div").textContent), final: Number(e.dataset.value) }));
  check(rm.anim === "none" && rs.shown === rs.final, `prefers-reduced-motion: no animation, the number is final at once (${rm.anim}, ${rs.shown})`);
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/interview-guard-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
