// Camera and microphone are switched off: after "End interview", after time up, when leaving the
// page (setup and room), when the tab is closed (pagehide), and when the page is left while the
// camera is still opening. Media is faked in the page (canvas / audio tracks, a fake speech
// recognizer), so every track's readyState can be checked. Run against a server with AI_MOCK=ok.
import { launch } from "./browser.mjs";
import { BASE, JOBS, seedUser, sleep } from "./ask-helpers.mjs";

const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };

await page.evaluateOnNewDocument(() => {
  const real = Date.now.bind(Date);
  window.__skew = 0;
  Date.now = () => real() + window.__skew;
  window.__tracks = [];
  window.__recs = [];
  window.__gumDelay = 0;
  const fake = async (c) => {
    await new Promise((r) => setTimeout(r, window.__gumDelay));
    const s = new MediaStream();
    if (c.video) {
      const cv = Object.assign(document.createElement("canvas"), { width: 64, height: 48 });
      cv.getContext("2d").fillRect(0, 0, 64, 48);
      s.addTrack(cv.captureStream(5).getVideoTracks()[0]);
    }
    if (c.audio) {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const dest = ac.createMediaStreamDestination();
      osc.connect(dest);
      s.addTrack(dest.stream.getAudioTracks()[0]);
    }
    window.__tracks.push(...s.getTracks());
    return s;
  };
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: fake }, configurable: true });
  class FakeRec {
    constructor() { this.state = "new"; window.__recs.push(this); }
    start() { this.state = "running"; }
    stop() { this.state = "stopped"; setTimeout(() => this.onend?.(), 0); }
    abort() { this.state = "aborted"; setTimeout(() => this.onend?.(), 0); }
  }
  window.SpeechRecognition = FakeRec;
  window.webkitSpeechRecognition = FakeRec;
});
const media = () => page.evaluate(() => ({ live: window.__tracks.filter((t) => t.readyState === "live").length, all: window.__tracks.length, recs: window.__recs.filter((r) => r.state === "running").length }));
const waitOff = async () => {
  for (let i = 0; i < 40; i++) {
    const m = await media();
    if (!m.live && !m.recs) return m;
    await sleep(100);
  }
  return media();
};

async function room({ voice = true } = {}) {
  await seedUser(page, "saved-jobs", { lang: "en" });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click('[data-testid="iv-read-aloud"]');
  if (voice) await page.click('[data-testid="iv-voice"]');
  await page.click('[data-testid="iv-camera"]');
  await page.waitForFunction(() => document.querySelector(".iv-mirror")?.style.display === "block", { timeout: 10000 });
  await page.click('[data-testid="iv-start"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled, { timeout: 60000, polling: 300 });
  await sleep(500);
  if (voice) {
    await page.evaluate(() => [...document.querySelectorAll(".chip")].find((b) => /Speak|Bicara/.test(b.textContent))?.click());
    await page.waitForSelector('[data-testid="iv-mic"]');
    await page.click('[data-testid="iv-mic"]');
  }
  await page.type('[data-testid="iv-answer"]', "I handled about 40 customers a day at the bank front desk.");
}

try {
  await page.setViewport({ width: 1440, height: 1000 });

  // 1. setup: camera test on, then leave by the menu
  await seedUser(page, "saved-jobs", { lang: "en" });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click('[data-testid="iv-camera"]');
  await sleep(600);
  let m = await media();
  check(m.live === 1, `setup: camera on (${m.live} live track)`);
  await page.click('[data-testid="nav-today"]');
  m = await waitOff();
  check(m.live === 0, `setup → another page: camera off (${m.live} live of ${m.all})`);

  // 2. room: End interview
  await room();
  m = await media();
  check(m.live >= 1 && m.recs === 1, `room: camera on and dictation listening (${m.live} track, ${m.recs} recognizer)`);
  await page.click('[data-testid="iv-end"]');
  m = await waitOff();
  check(m.live === 0 && m.recs === 0, `End interview: camera, mic and dictation off (${m.live} live, ${m.recs} listening)`);

  // 3. room: time up
  await room();
  await page.evaluate(() => (window.__skew = 30 * 60 * 1000));
  await page.waitForSelector('[data-testid="iv-summary"]', { timeout: 30000 });
  m = await waitOff();
  check(m.live === 0 && m.recs === 0, `time up: camera, mic and dictation off (${m.live} live, ${m.recs} listening)`);

  // 4. room: leave by the menu in the middle of the interview
  await room();
  await page.click('[data-testid="nav-today"]');
  m = await waitOff();
  check(m.live === 0 && m.recs === 0, `room → another page: all off (${m.live} live, ${m.recs} listening)`);

  // 5. room: tab closed / page hidden for good
  await room();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
  m = await waitOff();
  check(m.live === 0 && m.recs === 0, `tab closed (pagehide): all off (${m.live} live, ${m.recs} listening)`);

  // 6. leaving while the camera is still opening (slow permission)
  await seedUser(page, "saved-jobs", { lang: "en" });
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.evaluate(() => (window.__gumDelay = 1200));
  await page.click('[data-testid="iv-camera"]');
  await sleep(100);
  await page.click('[data-testid="nav-today"]');
  await sleep(2000);
  m = await waitOff();
  check(m.live === 0, `left while the camera was opening: it is closed on arrival (${m.live} live of ${m.all})`);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
