// Interview setup: honest browser info (AI_MOCK server, no AI). In Chrome/Edge the dictation choice
// works; where it cannot (Brave sets navigator.brave; Firefox has no speech API; a browser that is
// not Chrome/Edge) the choice is disabled with the reason (when ElevenLabs dictation is not available), Type is chosen, and the ElevenLabs
// option has the new plain wording. Usage: BASE_URL=http://localhost:3100 node scripts/test-interview-browser.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { JOBS, seedUser } from "./ask-helpers.mjs";

let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
async function run(name, init, expectOk) {
  const { page, close } = await launch();
  await page.evaluateOnNewDocument(init);
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().endsWith("/api/tts") && r.method() === "GET") return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ elevenlabs: true, perSession: 2500 }) });
    // this test is about the browser's own dictation: ElevenLabs dictation is off here (test-scribe covers it)
    if (r.url().endsWith("/api/stt") && r.method() === "GET") return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ available: false }) });
    r.continue();
  });
  await seedUser(page, "saved-jobs", { lang: "id" });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="iv-voice"]');
  await sleep(500);
  const st = await page.evaluate(() => ({
    disabled: document.querySelector('[data-testid="iv-voice"]').disabled,
    hint: document.querySelector('[data-testid="iv-voice-browser"]')?.textContent,
    notice: document.querySelector('[data-testid="iv-voice-unsupported"]')?.textContent ?? null,
    typeOn: /\bon\b|active|seg-on|primary/.test(document.querySelector('[data-testid="iv-type"]').className),
    eleven: [...document.querySelectorAll("label")].find((l) => /ElevenLabs/.test(l.textContent))?.textContent.trim(),
  }));
  check(st.disabled === !expectOk, `${name}: dictation choice ${expectOk ? "enabled" : "disabled"}`);
  check(/Butuh Google Chrome atau Microsoft Edge\./.test(st.hint ?? ""), `${name}: small label "${st.hint}"`);
  check(expectOk ? st.notice === null : /Dikte suara butuh Google Chrome atau Microsoft Edge\. Di browser ini, pakai Ketik\./.test(st.notice ?? ""), `${name}: ${expectOk ? "no warning" : "warning: " + st.notice}`);
  if (!expectOk) check(st.typeOn, `${name}: Type is chosen`);
  check(st.eleven === "Suara realistis (ElevenLabs), disarankan. Hilangkan centang untuk suara bawaan browser.", `${name}: ElevenLabs wording: ${st.eleven}`);
  await close();
}
const speech = () => {
  window.webkitSpeechRecognition = function () {};
};
await run("Chrome", speech, true);
await run("Brave", () => {
  window.webkitSpeechRecognition = function () {};
  Object.defineProperty(navigator, "brave", { value: { isBrave: async () => true } });
}, false);
await run("Firefox (no speech API)", () => {
  delete window.webkitSpeechRecognition;
  delete window.SpeechRecognition;
}, false);
await run("Other Chromium (Opera)", () => {
  window.webkitSpeechRecognition = function () {};
  Object.defineProperty(navigator, "userAgent", { value: navigator.userAgent + " OPR/100.0" });
}, false);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
