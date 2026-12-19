// Home page: step 4 is not "coming soon"; the four steps; back-to-top button; "Start" at the bottom
// scrolls up and focuses the story box; the browser note. (AI_MOCK server)
// Usage: BASE_URL=http://localhost:3100 node scripts/test-home-round.mjs
import { launch, BASE, sleep } from "./browser.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 900 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
try {
  for (const lang of ["id", "en"]) {
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate((l) => localStorage.setItem("iwantwork-data", JSON.stringify({ state: { lang: l }, version: 1 })), lang);
    await page.reload({ waitUntil: "networkidle0" });
    await sleep(600);
    const text = await page.evaluate(() => document.querySelector("main.landing").innerText);
    check(!/segera hadir|coming soon/i.test(text), `${lang}: no "coming soon" label anywhere on the home page`);
    const step4 = lang === "id" ? /Pewawancara AI bersuara \(ElevenLabs\).*nilai|menilai tiap jawaban/s : /spoken AI interviewer \(ElevenLabs\)/;
    check(step4.test(text), `${lang}: step 4 says what it does`);
    check(lang === "id" ? /OpenUI Lang/.test(text) && /geser bentuk dan QR/.test(text) && /angka dari ceritamu dicek oleh kode/.test(text) && /tidak dikirim ke AI/.test(text) : /OpenUI Lang/.test(text) && /move shapes and the QR code/.test(text) && /checked by code/.test(text) && /not sent to the AI/.test(text), `${lang}: steps 1 and 2 show the strongest features`);
    const note = await page.$eval('[data-testid="browser-note"]', (e) => e.textContent);
    check(/Chrome/.test(note) && /Edge/.test(note) && (lang === "id" ? /Dikte suara hanya di Chrome\/Edge/.test(note) : /voice dictation works only in Chrome\/Edge/i.test(note)), `${lang}: browser note near the footer: ${note.slice(0, 60)}…`);
  }
  // ---- back to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  const vis = () => page.$eval('[data-testid="back-to-top"]', (e) => ({ on: e.classList.contains("on"), label: e.getAttribute("aria-label"), r: e.getBoundingClientRect().toJSON(), hidden: e.getAttribute("aria-hidden") }));
  let b = await vis();
  check(!b.on && b.hidden === "true", "at the top of the page the button is hidden");
  await page.evaluate(() => window.scrollTo(0, 300));
  await sleep(300);
  check(!(await vis()).on, "still hidden while the hero is in view");
  await page.evaluate(() => window.scrollTo(0, 1800));
  await sleep(400);
  b = await vis();
  check(b.on && !!b.label && b.r.right > 1440 - 40 && b.r.bottom > 900 - 40, `after the hero it shows, bottom right (${b.r.right.toFixed(0)}, ${b.r.bottom.toFixed(0)}), label "${b.label}"`);
  // it covers no other button
  const others = await page.evaluate(() => {
    const me = document.querySelector('[data-testid="back-to-top"]').getBoundingClientRect();
    return [...document.querySelectorAll("button, a")].filter((e) => e.dataset.testid !== "back-to-top" && e.offsetParent).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > me.left && r.left < me.right && r.bottom > me.top && r.top < me.bottom; }).map((e) => e.textContent.trim().slice(0, 30));
  });
  check(others.length === 0, `it covers no other button (${others.join(", ") || "none"})`);
  await page.click('[data-testid="back-to-top"]');
  await page.waitForFunction(() => window.scrollY < 4, { timeout: 5000 });
  check(true, "pressing it scrolls back to the top");
  await sleep(500);
  check(!(await vis()).on, "and it hides again");
  // ---- the Start button at the bottom: scroll up, then the story box has the cursor
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(500);
  const start = await page.evaluateHandle(() => document.querySelector(".ribbon button"));
  await start.click();
  const t0 = Date.now();
  await page.waitForFunction(() => window.scrollY < 4 && document.activeElement?.id === "hero-story", { timeout: 6000 });
  check(true, `"Start" at the bottom: scrolled to the top and the story box has the cursor (${Date.now() - t0} ms)`);
  await page.keyboard.type("Halo");
  check((await page.$eval("#hero-story", (e) => e.value)).endsWith("Halo"), "typing goes straight into the story box");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
