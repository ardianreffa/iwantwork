// Extras 3: ElevenLabs dictation (Scribe) in the interview, with the mock server (AI_MOCK=ok: /api/stt
// answers a fixed text, no ElevenLabs call). The microphone is a fake tone (Web Audio), recorded by the
// browser's real MediaRecorder. Checks: the choice in the setup (default in Brave, optional in Chrome),
// the privacy text, recording with a counter and time left, the text lands in the answer box (not sent),
// only the audio and the session id go to our own route, the 60-second cap, the session budget.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-scribe.mjs   (server: AI_MOCK=ok LIMIT_STT_MINUTE=1000)
import { launch, BASE, sleep } from "./browser.mjs";
import { JOBS, seedUser } from "./ask-helpers.mjs";

let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
async function open(brave, lang = "en") {
  const { page, logs, close } = await launch();
  await page.setViewport({ width: 1366, height: 900 });
  await page.evaluateOnNewDocument((brave) => {
    if (brave) Object.defineProperty(navigator, "brave", { value: { isBrave: async () => true } });
    window.SpeechRecognition = window.webkitSpeechRecognition = function () {};
    // a fake microphone: a 440 Hz tone the real MediaRecorder can record
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    };
  }, brave);
  const posts = [];
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().endsWith("/api/tts") && r.method() === "GET") return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ elevenlabs: false, perSession: 0 }) });
    if (r.url().endsWith("/api/stt") && r.method() === "POST") posts.push({ headers: r.headers(), size: (r.postDataBuffer?.() ?? Buffer.alloc(0)).length });
    r.continue();
  });
  await seedUser(page, "saved-jobs", { lang });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="iv-voice"]');
  await sleep(800);
  return { page, logs, close, posts };
}
const ready = (page) => page.waitForFunction(() => { const s = document.querySelector('[data-testid="iv-screen"]'); const a = document.querySelector('[data-testid="iv-answer"]'); return s && s.dataset.streaming === "0" && a && !a.disabled; }, { timeout: 90000, polling: 300 });
try {
  // ---- Brave: Chrome dictation cannot work, ElevenLabs dictation is the default
  {
    const { page, logs, close, posts } = await open(true, "id");
    check(!(await page.$eval('[data-testid="iv-voice"]', (e) => e.disabled)), "Brave: Bicara (dikte) is available (ElevenLabs)");
    await page.click('[data-testid="iv-voice"]');
    await sleep(200);
    const st = await page.evaluate(() => ({ chrome: document.querySelector('[data-testid="iv-engine-browser"]').disabled, eleven: document.querySelector('[data-testid="iv-engine-eleven"]').checked, priv: document.querySelector('[data-testid="iv-eleven-privacy"]').textContent }));
    check(st.chrome && st.eleven, "Brave: Dikte Chrome/Edge is disabled, Dikte ElevenLabs is chosen");
    check(/Suaramu dikirim ke ElevenLabs untuk diubah jadi teks, tidak disimpan oleh iwantwork\./.test(st.priv) && /60 detik/.test(st.priv), `the privacy text is on the option: "${st.priv}"`);
    await page.$eval('[data-testid="iv-read-aloud"]', (e) => e.checked && e.click());
    await page.click('[data-testid="iv-start"]');
    await ready(page);
    await page.waitForSelector('[data-testid="iv-scribe"]');
    const steps = await page.$eval('[data-testid="iv-dictation-steps"]', (e) => e.textContent);
    check(/maks 60 detik/.test(steps), `the steps say the 60-second limit: ${steps.slice(0, 60)}…`);
    await page.click('[data-testid="iv-mic"]');
    await page.waitForSelector('[data-testid="iv-recording"]');
    await sleep(2300);
    const rec = await page.evaluate(() => ({ secs: document.querySelector('[data-testid="iv-rec-secs"]').textContent, left: document.querySelector('[data-testid="iv-rec-left"]').textContent, red: document.querySelector('[data-testid="iv-mic"]').className }));
    check(/0:0[2-3]/.test(rec.secs) && /0:5[7-8]/.test(rec.left) && /btn-rec/.test(rec.red), `recording: ${rec.secs} done, ${rec.left} left, red button`);
    await page.click('[data-testid="iv-mic"]');
    await page.waitForFunction(() => /forty customers/.test(document.querySelector('[data-testid="iv-answer"]').value), { timeout: 20000 });
    check(true, "the text lands in the answer box");
    const sent = await page.evaluate(() => (JSON.parse(localStorage.getItem("iwantwork-interviews")).state.sessions[0].turns ?? []).filter((t) => t.answer).length);
    check(sent === 0, "…and is NOT sent: the person checks it first");
    const p = posts[0];
    check(posts.length === 1 && /^audio\//.test(p.headers["content-type"]) && !!p.headers["x-session"] && /^[1-9]\d?$/.test(p.headers["x-seconds"]), `one upload to our own route: ${p?.headers["content-type"]}, ${p?.headers["x-seconds"]} s, session id only (the byte size is in the server log)`);
    const budget1 = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-interviews")).state.sessions[0].aiCalls);
    check(budget1 === 2, `the recording counts in the session's AI budget (${budget1} = first question + 1 recording)`);
    // ---- the 60-second cap
    await page.click('[data-testid="iv-mic"]');
    await page.waitForSelector('[data-testid="iv-recording"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="iv-recording"]'), { timeout: 70000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="iv-scribe-busy"]'), { timeout: 20000 });
    check(posts.length === 2 && Number(posts[1].headers["x-seconds"]) === 60, `a recording stops by itself at 60 s (sent ${posts[1]?.headers["x-seconds"]} s)`);
    // ---- the session budget: 12 calls for 5 minutes
    for (let i = 0; i < 12; i++) {
      const dis = await page.$eval('[data-testid="iv-mic"]', (e) => e.disabled);
      if (dis) break;
      await page.click('[data-testid="iv-mic"]');
      await sleep(1100);
      await page.click('[data-testid="iv-mic"]').catch(() => {});
      await page.waitForFunction(() => !document.querySelector('[data-testid="iv-scribe-busy"]') && !document.querySelector('[data-testid="iv-recording"]'), { timeout: 20000 });
    }
    const end = await page.evaluate(() => ({ dis: document.querySelector('[data-testid="iv-mic"]').disabled, note: document.querySelector('[data-testid="iv-scribe-limit"]')?.textContent ?? "", calls: JSON.parse(localStorage.getItem("iwantwork-interviews")).state.sessions[0].aiCalls }));
    check(end.dis && end.calls === 12 && /jatah AI/.test(end.note), `at the session budget (${end.calls} calls) dictation is off with a note: "${end.note.slice(0, 60)}…"`);
    const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
    check(!errs.length, `Brave run: no console errors${errs.length ? ": " + errs.slice(0, 2).join(" | ") : ""}`);
    await close();
  }
  // ---- Chrome: the free Chrome dictation stays the default, ElevenLabs can be chosen
  {
    const { page, close } = await open(false, "en");
    await page.click('[data-testid="iv-voice"]');
    await sleep(200);
    const st = await page.evaluate(() => ({ chrome: document.querySelector('[data-testid="iv-engine-browser"]').checked, eleven: !!document.querySelector('[data-testid="iv-engine-eleven"]'), priv: document.querySelector('[data-testid="iv-eleven-privacy"]')?.textContent ?? "" }));
    check(st.chrome && st.eleven && /Your voice is sent to ElevenLabs to turn it into text; it is not stored by iwantwork\./.test(st.priv), "Chrome: Chrome/Edge dictation (free) is the default; ElevenLabs dictation can be chosen (English privacy text)");
    await close();
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
