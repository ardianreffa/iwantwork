// Editor 2: the format toolbar (what to format, font, size, bold, alignment, accent, ⋯ Page menu),
// alignment/weight in the program, disabled choices with a reason, ATS = no program, "Change with AI"
// with the new targets. (AI_MOCK server, no AI.) Usage: BASE_URL=http://localhost:3100 node scripts/test-editor2-toolbar.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent).catch(() => "");
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(600);
}
async function load(template, lang = "en") {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang, template });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="format-toolbar"]', { timeout: 30000 });
  await sleep(1500);
}
const tgt = async (k) => { await page.click(`[data-testid="tb-target-${k}"]`); await sleep(150); };
try {
  await load("boldname");
  check(!!(await page.$('[data-testid="tb-target-name"]')) && !!(await page.$('[data-testid="tb-bold"]')) && !!(await page.$('[data-testid="tb-align"]')), "the toolbar has: what to format, font, size, bold, alignment");
  check(!(await page.$('[data-testid="customize"]')), "the long Customize panel is gone");
  // name: centre + bold
  await tgt("name");
  await page.click('[data-testid="tb-align-center"]');
  await sleep(300);
  check(/TextStyle\("name", null, null, null, "center"\)/.test(await code()), `name centred in the program: ${(await code()).match(/TextStyle\("name"[^\n]*/)?.[0]}`);
  await page.click('[data-testid="tb-bold"]');
  await sleep(300);
  check(/TextStyle\("name", null, null, null, "center", "(bold|regular)"\)/.test(await code()), "bold toggled: written as weight");
  const pressed = await page.$eval('[data-testid="tb-bold"]', (e) => e.getAttribute("aria-pressed"));
  check(pressed === "false" && /"regular"\)/.test(await code()), "a name that starts bold → pressing B makes it regular");
  // headings: right
  await tgt("headings");
  await page.click('[data-testid="tb-align-right"]');
  await sleep(300);
  check(/TextStyle\("headings", null, null, null, "right"\)/.test(await code()), "headings right in the program");
  // body: justify, no centre / right / bold
  await tgt("body");
  check(!(await page.$('[data-testid="tb-bold"]')) && !(await page.$('[data-testid="tb-align-center"]')) && !!(await page.$('[data-testid="tb-align-justify"]')), "body text: only left and justified, no bold");
  await page.click('[data-testid="tb-align-justify"]');
  await sleep(300);
  check(/TextStyle\("body", null, null, null, "justify"\)/.test(await code()), "body justified in the program");
  await settled();
  const st = await stored();
  check(/"justify"/.test(st.aiStyle.program) && !/TextStyle\("body".*center/.test(st.aiStyle.program), "saved in the program (cv.order stays in the CV data)");
  // clicking the active one again goes back to the template's own
  await tgt("body");
  await page.click('[data-testid="tb-align-justify"]');
  await sleep(300);
  check(!/TextStyle\("body"/.test(await code()), "pressing the active alignment again removes it");

  // disabled with a reason: minimal's name cannot be centred, sidebar's headings stay left
  await load("minimal");
  await tgt("name");
  const dis = await page.$eval('[data-testid="tb-align-center"]', (e) => ({ d: e.disabled, t: e.title }));
  check(dis.d && /Not possible in this design/.test(dis.t) && /left or right only/.test(dis.t), `minimal: name centre is disabled with the reason: "${dis.t}"`);
  await load("sidebar", "id");
  await tgt("headings");
  const dis2 = await page.$eval('[data-testid="tb-align-center"]', (e) => ({ d: e.disabled, t: e.title }));
  check(dis2.d && /Tidak bisa di desain ini/.test(dis2.t), `sidebar (ID): heading centre is disabled with a reason: "${dis2.t.slice(0, 60)}…"`);

  // ---- ATS: no program, only font, size, the name's place, the Page menu; the section order is in cv.order
  await load("classic");
  check(!(await page.$('[data-testid="tb-target-name"]')) && !(await page.$('[data-testid="tb-bold"]')) && !!(await page.$('[data-testid="tb-font"]')) && !!(await page.$('[data-testid="tb-size-global"]')) && !!(await page.$('[data-testid="opt-name"]')), "ATS: font, size and the name's place only");
  await page.select('[data-testid="tb-font"]', "arimo");
  await sleep(500);
  const ats = await stored();
  check(!ats.aiStyle && ats.customs.classic?.font === "arimo", "ATS: the font is a Customize choice, no design program is written");
  await page.click('[data-testid="tb-menu"]');
  check(!!(await page.$('[data-testid="opt-paper"]')) && !!(await page.$('[data-testid="opt-density"]')) && !!(await page.$('[data-testid="opt-onepage"]')) && !(await page.$('[data-testid="opt-qr"]')), "the ⋯ Page menu: paper, spacing, fit to 1 page (no QR for ATS)");
  await page.keyboard.press("Escape");
  await sleep(200);
  check(!(await page.$('[data-testid="tb-menu-panel"]')), "Escape closes the menu");

  // ---- Change with AI knows the new targets
  await load("boldname");
  await page.type('[data-testid="ai-edit-input"]', "nama rata tengah, judul tebal, teks isi rata kiri-kanan !!extras");
  await page.click('[data-testid="ai-edit-go"]');
  await page.waitForSelector('[data-testid="ai-edit-pending"]', { timeout: 30000 });
  const lines = await page.$$eval('[data-testid="ai-edit-summary"] li', (l) => l.map((x) => x.textContent));
  console.log("   summary:", JSON.stringify(lines));
  check(lines.some((x) => /Name alignment: centre/.test(x)) && lines.some((x) => /headings are bold/.test(x)) && lines.some((x) => /Body text is justified/.test(x)), "the summary names the alignment and the weight");
  check(!lines.some((x) => /colour|warna|ribbon|pita/i.test(x)), "only what was asked is offered (the extras are kept apart)");
  await page.click('[data-testid="ai-edit-use"]');
  await sleep(500);
  const c = await code();
  check(/TextStyle\("name", null, null, null, "center"\)/.test(c) && /TextStyle\("headings", null, null, null, null, "bold"\)/.test(c) && /TextStyle\("body", null, null, null, "justify"\)/.test(c), `applied: ${c.split("\n").filter((l) => /TextStyle/.test(l)).join(" | ")}`);
  await settled();
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor2-toolbar-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
