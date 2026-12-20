// Design editor in the browser (stage 1; server with AI_MOCK=ok, no AI calls): fonts and colours
// for a creative template rewrite the OpenUI Lang program shown in the code panel, the PDF
// preview follows, a hard-to-read colour is adjusted with a note, the choice survives a reload
// and a backup → restore, and ATS templates show the lock note instead.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-ui.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const src = () => page.$eval("[data-testid=pdf-preview]", (e) => e.src).catch(() => "");
const waitNew = async (old) => {
  for (let i = 0; i < 80; i++) {
    const s = await src();
    if (s && s !== old) return true;
    await sleep(250);
  }
  return false;
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
const setValue = (sel, v) =>
  page.evaluate(
    (sel, v) => {
      const el = document.querySelector(sel);
      const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
      el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    },
    sel,
    v,
  );
const tgt = async (k) => { await page.click(`[data-testid="tb-target-${k}"]`); await sleep(150); };
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState({ lang: "id", template: "boldname" }));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="design-editor"][data-locked="0"]', { timeout: 20000 });
  await sleep(2000);
  check(/StyleCard/.test(await code()) && /SectionStyle\("template"\)/.test(await code()), "the code panel shows the program the editor starts from");

  let old = await src();
  await tgt("name");
  await setValue('[data-testid="tb-font"]', "serif");
  check(await waitNew(old), "name font → the PDF preview is redrawn");
  check(/TextStyle\("name", "serif"/.test(await code()), `program: name font serif`);
  old = await src();
  await setValue('[data-testid="tb-size"]', "48");
  await sleep(600);
  check(/TextStyle\("name", "serif", 48/.test(await code()) && (await waitNew(old)), "name size 48 written into the program");
  await tgt("headings");
  await setValue('[data-testid="tb-font"]', "tinos");
  await tgt("body");
  await setValue('[data-testid="tb-font"]', "arimo");
  await sleep(400);
  old = await src();
  await tgt("headings");
  await setValue('[data-testid="tb-color"]', "#ffee00");
  await sleep(1200);
  const c = await code();
  const hc = /TextStyle\("headings", "tinos", null, "(#[0-9a-f]{6})"\)/.exec(c)?.[1];
  check(hc === "#ffee00", `the user's own light yellow heading colour is kept in the program: ${hc}`);
  check(/kontrasnya di sini hanya/.test(await page.$eval('[data-testid="editor-contrast-note"]', (e) => e.textContent).catch(() => "")), "…and a note warns that it may be hard to read");
  check(/TextStyle\("body", "arimo"\)/.test(c), "body font arimo in the program");
  await setValue('[data-testid="tb-accent"]', "#2f6b3a");
  await sleep(800);
  check(/StyleCard\("", "#2f6b3a"/.test(await code()), "accent colour in the program");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.aiStyle.program);
  check(saved === (await code()), "the saved program = the one shown");

  // reload
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-code"]');
  await sleep(1000);
  check((await code()) === saved && (await page.$eval('[data-testid="tb-font"]', (e) => e.value)) === "serif", "after a reload the edits are still there");

  // backup → wipe → restore
  const backup = await page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith("iwantwork-")) out[k] = localStorage.getItem(k);
    }
    return out;
  });
  check(JSON.parse(backup["iwantwork-data"]).state.aiStyle.program === saved, "the program is part of the backup data");
  await page.evaluate(() => localStorage.clear());
  await page.evaluate((b) => Object.entries(b).forEach(([k, v]) => localStorage.setItem(k, v)), backup);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-code"]');
  check((await code()) === saved, "restored from the backup data: the same program");

  // back to the template's own fonts
  await tgt("name");
  await setValue('[data-testid="tb-font"]', "");
  await sleep(400);
  check(!/TextStyle\("name", "serif"/.test(await code()), "choosing the template font removes it from the program");

  // ATS
  await page.click('[data-template="classic"]');
  await page.waitForSelector('[data-testid="design-editor"][data-locked="1"]', { timeout: 10000 });
  check(!!(await page.$('[data-testid="editor-ats-note"]')), "ATS template: the editor is locked with the reason");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-ui-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
