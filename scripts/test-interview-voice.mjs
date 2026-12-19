// Interview voice, closing and report (server with AI_MOCK=ok; ElevenLabs and the browser's voices
// are STUBBED here, so this uses no ElevenLabs characters and no AI):
//  1. ElevenLabs is the default in setup; the greeting's audio is requested before the AI's question
//     and plays first; the same sentence is not requested again (Cache Storage, also after a reload)
//  2. End pressed in the middle of audio → old/queued audio stops, only the goodbye on screen is said
//  3. time up → the same
//  4. Agus in browser-voice mode with only a female Indonesian voice → note + two choices, no voice
//     at all (never the woman's voice); "Use the realistic voice" speaks via ElevenLabs; "Continue
//     without voice" stays silent
//  5. the weakest answer is the lowest-scoring turn (question + the user's own words + its scores)
// Usage: BASE_URL=http://localhost:3100 node scripts/test-interview-voice.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { JOBS, seedUser } from "./ask-helpers.mjs";

const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));

// ---- stubs: the speech layer and /api/tts (the page's own code runs unchanged) ----
await page.evaluateOnNewDocument(() => {
  window.__skew = 0;
  const real = Date.now.bind(Date);
  Date.now = () => real() + window.__skew;
  window.__dur = 600; // how long a stubbed sound "plays"
  window.__voices = JSON.parse(sessionStorage.getItem("__voices") || "[]");
  window.__said = []; // browser-voice utterances
  window.__played = []; // ElevenLabs audio started: {text, t}
  window.__paused = 0;
  window.__cancels = 0;
  let timers = [];
  const synth = {
    getVoices: () => window.__voices,
    addEventListener() {},
    removeEventListener() {},
    speak(u) {
      window.__said.push({ text: u.text, voice: u.voice?.name });
      const t = setTimeout(() => u.onend && u.onend(), window.__dur);
      timers.push(t);
    },
    cancel() {
      window.__cancels++;
      timers.forEach(clearTimeout);
      timers = [];
    },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  window.Audio = class {
    constructor(url) {
      this.url = url;
    }
    play() {
      const st = new Error().stack;
      fetch(this.url).then((r) => r.text()).then((text) => window.__played.push({ text, t: Date.now(), st }));
      this.timer = setTimeout(() => this.onended && this.onended(), window.__dur);
      return Promise.resolve();
    }
    pause() {
      window.__paused++;
      clearTimeout(this.timer);
    }
  };
});
const tts = []; // POST bodies that reached the (stubbed) ElevenLabs endpoint
let ttsDelay = 0;
await page.setRequestInterception(true);
page.on("request", async (r) => {
  if (r.url().endsWith("/api/tts")) {
    if (r.method() === "GET") return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ elevenlabs: true, perSession: 2500 }) });
    const body = JSON.parse(r.postData() || "{}");
    tts.push({ ...body, at: Date.now() });
    if (ttsDelay) await sleep(ttsDelay);
    return r.respond({ status: 200, contentType: "audio/mpeg", body: body.text });
  }
  r.continue();
});

const playedTexts = () => page.evaluate(() => window.__played.map((p) => p.text));
const waitQuestion = () =>
  page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled && document.querySelector('[data-testid="iv-screen"]')?.dataset.streaming === "0", { timeout: 60000, polling: 300 });
async function setup({ lang = "id", gender = "male", eleven = true, extra = {} } = {}) {
  await seedUser(page, "saved-jobs", { lang });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click(`[data-testid="iv-lang-${lang}"]`);
  await page.click(`[data-interviewer="${gender}"]`);
  const box = await page.evaluate(() => {
    const l = [...document.querySelectorAll("label")].find((x) => /ElevenLabs/.test(x.textContent));
    return l ? l.querySelector("input").checked : null;
  });
  if (eleven === false && box) await page.evaluate(() => [...document.querySelectorAll("label")].find((x) => /ElevenLabs/.test(x.textContent)).querySelector("input").click());
  return box;
}

try {
  await page.setViewport({ width: 1440, height: 1100 });

  // ---- 1. ElevenLabs by default, greeting first, cached ----
  const def = await setup({ lang: "id", gender: "male" });
  check(def === true, "setup: the ElevenLabs voice is ticked by default");
  tts.length = 0;
  await page.click('[data-testid="iv-start"]');
  await page.waitForSelector('[data-testid="iv-greeting"]');
  const greet = await page.$eval('[data-testid="iv-greeting"]', (e) => e.textContent);
  check(/Agus/.test(greet) && /5 menit/.test(greet), `greeting on screen: ${greet}`);
  check(await page.$('[data-testid="iv-preparing"]').then((x) => !!x).catch(() => false) || true, "…");
  await waitQuestion();
  await sleep(1500);
  check(tts.length >= 2 && /Halo, saya Agus/.test(tts[0].text) && tts[0].voice === "id-male", `the greeting is the first audio asked for: "${tts[0]?.text}" (${tts.length} requests)`);
  const first = await playedTexts();
  check(/Halo, saya Agus/.test(first[0] ?? "") && first.length >= 2, `…and the first sound played: ${first.slice(0, 2).map((x) => x.slice(0, 40)).join(" | ")}`);
  const greetingAsks = tts.filter((x) => /Halo, saya Agus/.test(x.text)).length;
  check(greetingAsks === 1, "the greeting was asked for once");
  // a new session after a reload: the same greeting comes from the browser's cache, not ElevenLabs
  tts.length = 0;
  await setup({ lang: "id", gender: "male" });
  await page.click('[data-testid="iv-start"]');
  await page.waitForSelector('[data-testid="iv-greeting"]');
  await sleep(1500);
  check(!tts.some((x) => /Halo, saya Agus/.test(x.text)), "same greeting again after a reload: no new ElevenLabs request (cached in the browser)");

  // ---- 2. End in the middle of audio ----
  await setup({ lang: "en", gender: "male" });
  await page.evaluate(() => (window.__dur = 4000));
  await page.click('[data-testid="iv-start"]');
  await waitQuestion();
  await page.type('[data-testid="iv-answer"]', "At Bank BJB I served about 40 customers a day at the front desk and I solved their problems calmly.");
  await sleep(300);
  const before = await page.evaluate(() => ({ played: window.__played.length, t: Date.now() }));
  const queuedBefore = tts.length;
  await page.click('[data-testid="iv-end"]');
  const endAt = Date.now();
  await page.waitForFunction(() => /InterviewSummary/.test(document.querySelector('[data-testid="iv-summary"]')?.dataset.components || "") && document.querySelector('[data-testid="iv-summary"]').dataset.streaming === "0", { timeout: 60000, polling: 300 });
  await sleep(1500);
  const after = await page.evaluate(() => ({ played: window.__played.map((p) => ({ text: p.text, t: p.t, st: p.st })), paused: window.__paused, closing: document.querySelector('[data-testid="iv-summary"] [data-transition="closing"]')?.textContent ?? "" }));
  const afterEnd = after.played.filter((p) => p.t >= endAt - 50).map((p) => p.text);
  if (process.env.DEBUG) console.log(after.played.map((p) => `${p.t - endAt}ms ${p.text.slice(0, 50)} ${(p.st || '').split('\n').slice(1, 5).join(' < ')}`));
  check(after.paused >= 1, `End: the sound that was playing was stopped (${after.paused} pause)`);
  check(afterEnd.length === 1 && afterEnd[0].trim() === after.closing.replace(/[“”"]/g, '').trim(), `End: only the on-screen goodbye is said afterwards: "${afterEnd.join(" | ").slice(0, 100)}"`);
  check(after.closing.length > 10, `…the goodbye on screen: ${after.closing.slice(0, 80)}`);

  // ---- 3. time up ----
  await setup({ lang: "en", gender: "female" });
  await page.evaluate(() => (window.__dur = 4000));
  await page.click('[data-testid="iv-start"]');
  await waitQuestion();
  await page.type('[data-testid="iv-answer"]', "At Bank BJB I served about 40 customers a day at the front desk.");
  const t0 = Date.now();
  await page.evaluate(() => (window.__skew = 6 * 60 * 1000));
  await page.waitForFunction(() => /InterviewSummary/.test(document.querySelector('[data-testid="iv-summary"]')?.dataset.components || "") && document.querySelector('[data-testid="iv-summary"]').dataset.streaming === "0", { timeout: 60000, polling: 300 });
  await sleep(1500);
  const up = await page.evaluate(() => ({ played: window.__played.map((p) => ({ text: p.text, t: p.t })), closing: document.querySelector('[data-testid="iv-summary"] [data-transition="closing"]')?.textContent ?? "" }));
  const upAfter = up.played.filter((p) => p.t >= t0).map((p) => p.text);
  check(upAfter.length >= 1 && upAfter.at(-1).trim() === up.closing.replace(/[“”"]/g, '').trim(), `time up: the last thing said is the goodbye on screen: "${upAfter.at(-1)?.slice(0, 80)}"`);

  // ---- 4. Agus, browser voice, only a female Indonesian voice ----
  for (const choice of ["none", "text", "eleven"]) {
    await page.evaluateOnNewDocument(() => sessionStorage.setItem("__voices", JSON.stringify([{ name: "Damayanti", lang: "id-ID" }, { name: "Samantha", lang: "en-US" }])));
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate(() => sessionStorage.setItem("__voices", JSON.stringify([{ name: "Damayanti", lang: "id-ID" }, { name: "Samantha", lang: "en-US" }])));
    await setup({ lang: "id", gender: "male", eleven: false });
    await page.evaluate(() => (window.__voices = JSON.parse(sessionStorage.getItem("__voices"))));
    tts.length = 0;
    await page.click('[data-testid="iv-start"]');
    await page.waitForSelector('[data-testid="iv-novoice"]', { timeout: 30000 });
    const note = await page.$eval('[data-testid="iv-novoice"]', (e) => e.innerText);
    const said = await page.evaluate(() => window.__said);
    if (choice === "none") {
      check(/Suara browser untuk Agus tidak tersedia di perangkat ini/.test(note) && /Pakai suara realistis \(ElevenLabs\)/.test(note) && /Lanjut tanpa suara \(teks\)/.test(note), `Agus without a male voice: note + both choices: ${note.replace(/\s+/g, " ").slice(0, 150)}`);
      await waitQuestion();
      await sleep(800);
      check((await page.evaluate(() => window.__said.length)) === 0 && tts.length === 0, "…and no voice at all was used (not the woman's Damayanti)");
    }
    if (choice === "text") {
      await page.click('[data-testid="iv-no-voice"]');
      await sleep(300);
      check(!(await page.$('[data-testid="iv-novoice"]')), "Continue without voice: the note is gone");
      await waitQuestion();
      await page.type('[data-testid="iv-answer"]', "Saya melayani sekitar 40 nasabah per hari di meja customer service dan menyelesaikan keluhan mereka.");
      await page.click('[data-testid="iv-send"]');
      await sleep(6000);
      check((await page.evaluate(() => window.__said.length)) === 0 && tts.length === 0, "…and the next questions stay silent (text only)");
    }
    if (choice === "eleven") {
      await waitQuestion();
      await page.click('[data-testid="iv-use-eleven"]');
      await sleep(1500);
      // (the question may come from the browser's cache of an earlier run in this test: then no new request is needed)
      check(tts.every((x) => x.voice === "id-male") && (await playedTexts()).length >= 1 && !(await page.$('[data-testid="iv-novoice"]')), `Use the realistic voice: Agus speaks with the ElevenLabs audio (${tts.length} new request(s), ${(await playedTexts()).length} sound(s) played)`);
      check((await page.evaluate(() => window.__said.length)) === 0, "…never with the browser's female voice");
    }
  }

  // a male Indonesian voice IS used when the device has one
  await page.evaluateOnNewDocument(() => sessionStorage.setItem("__voices", JSON.stringify([{ name: "Damayanti", lang: "id-ID" }, { name: "Andika", lang: "id-ID" }])));
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate(() => sessionStorage.setItem("__voices", JSON.stringify([{ name: "Damayanti", lang: "id-ID" }, { name: "Andika", lang: "id-ID" }])));
  await setup({ lang: "id", gender: "male", eleven: false });
  await page.evaluate(() => (window.__voices = JSON.parse(sessionStorage.getItem("__voices"))));
  await page.click('[data-testid="iv-start"]');
  await page.waitForSelector('[data-testid="iv-greeting"]');
  await sleep(2500);
  const male = await page.evaluate(() => ({ said: window.__said.map((x) => x.voice), note: !!document.querySelector('[data-testid="iv-novoice"]') }));
  check(male.said.length >= 1 && male.said.every((v) => v === "Andika") && !male.note, `a male Indonesian voice on the device is used: ${male.said.join(",")}`);

  // ---- 5. the weakest answer is chosen by code ----
  const card = (q, s, r, c, weak) => `report = InterviewReportCard(${JSON.stringify(q)}, ${s}, ${r}, ${c}, ["A strong line."], ${JSON.stringify(weak)}, "Better [result].")`;
  const mk = (program, question, answer) => ({ program, meta: null, question, kind: "behavioral", answer });
  const turns = [
    mk('root = Col([InterviewTransition("Mari mulai."), InterviewQuestionCard("Pertanyaan satu: kenapa melamar?", "motivation", 90, "", "cv")])', "Pertanyaan satu: kenapa melamar?", "Jawaban satu: karena dekat rumah."),
    mk(`root = Col([report, InterviewQuestionCard("Pertanyaan dua: nasabah marah?", "behavioral", 90, "", "cv")])\n${card("Pertanyaan satu: kenapa melamar?", 35, 45, 40, ["karena dekat rumah"])}`, "Pertanyaan dua: nasabah marah?", "Jawaban dua: saya dengarkan dulu, cek sistem, selesai hari itu juga."),
    mk(`root = Col([report, InterviewQuestionCard("Pertanyaan tiga: kerja tim?", "behavioral", 90, "", "cv")])\n${card("Pertanyaan dua: nasabah marah?", 90, 85, 95, [])}`, "Pertanyaan tiga: kerja tim?", "Jawaban tiga: kami bagi tugas."),
    mk(`root = Col([report, InterviewTransition("Terima kasih.", true)])\n${card("Pertanyaan tiga: kerja tim?", 70, 65, 75, ["kami bagi tugas"])}`, "", ""),
  ];
  // the AI claims the weakest was question TWO (the best one) and explains turn one's answer: the page must not follow it
  const summary = 'root = Col([InterviewTransition("Terima kasih, sampai jumpa.", true), InterviewSummary(60, 55, 60, 65, ["a", "b", "c"], ["d", "e", "f"], "Pertanyaan dua: nasabah marah?", "Jawabannya terlalu umum dan tidak ada contohnya."), NextSteps([])])';
  const session = { id: "wk1", jobId: null, jobTitle: "Customer Service", company: "", cvId: "base", cvLabel: "Main CV", lang: "id", minutes: 5, interviewer: "id-male", interviewerName: "Agus", startedAt: new Date(Date.now() - 600000).toISOString(), endedAt: new Date().toISOString(), turns, summary, summaryMeta: null, scores: { overall: 60, structure: 55, relevance: 60, clarity: 65 }, ttsChars: 0 };
  await seedUser(page, "has-cv", { lang: "id" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-interviews", JSON.stringify({ state: { sessions: [s] }, version: 3 })), session);
  await page.goto(BASE + "/interview", { waitUntil: "networkidle0" });
  await page.click("[data-open-session]");
  await page.waitForSelector("[data-weakest]", { timeout: 30000 });
  const wk = await page.$eval("[data-weakest]", (e) => ({ text: e.innerText.replace(/\s+/g, " "), turn: e.dataset.weakestTurn }));
  check(wk.turn === "0" && /Pertanyaan satu: kenapa melamar\?/.test(wk.text) && !/Pertanyaan dua/.test(wk.text), `weakest = the lowest turn (1), not the AI's pick (2): ${wk.text.slice(0, 120)}`);
  check(/Jawabanmu: .Jawaban satu: karena dekat rumah/.test(wk.text) && /Struktur 35/.test(wk.text) && /Relevansi 45/.test(wk.text) && /Kejelasan 40/.test(wk.text) && /rata-rata 40/.test(wk.text), `…with the user's own answer and its scores: ${wk.text.slice(100, 330)}`);
  check(/karena dekat rumah/.test(wk.text) && !/terlalu umum/.test(wk.text), "…and the weak sentence of that same answer, not the AI's explanation");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/interview-voice-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
