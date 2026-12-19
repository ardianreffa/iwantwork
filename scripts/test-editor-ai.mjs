// "Change with AI" in the design editor (stage 3), with the mock AI (server started with AI_MOCK=ok:
// no real AI calls): command (EN and ID) → summary of changes + the new program → Use / Cancel;
// nothing changes before Use; Use is one Undo step; the reader's rules still apply.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-ai.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1100 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(500);
}
async function load(lang, template = "boldname", ready = '[data-testid="ai-edit-input"]') {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang, template });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector(ready);
  await sleep(500);
}
async function ask(text) {
  await page.$eval('[data-testid="ai-edit-input"]', (e) => (e.value = ""));
  await page.type('[data-testid="ai-edit-input"]', text);
  await page.click('[data-testid="ai-edit-go"]');
  await page.waitForSelector('[data-testid="ai-edit-pending"], [data-testid="ai-edit-error"]', { timeout: 30000 });
}
const lines = () => page.$$eval('[data-testid="ai-edit-summary"] li', (l) => l.map((x) => x.textContent));
const aiCalls = () => fetch(BASE + "/api/health").then(() => 0).catch(() => 0);
void aiCalls;

try {
  // ---- English command
  await load("en");
  check(!!(await page.$('[data-testid="ai-edit"]')), "the editor has a 'Change with AI' box");
  const before = await code();
  await ask("move the QR to the bottom right, add a green circle at the top left, headings in Noto Serif");
  const sum = await lines();
  console.log("   summary:", JSON.stringify(sum));
  check(sum.some((x) => /QR code moves to the bottom right/.test(x)) && sum.some((x) => /Added a circle at the top left/.test(x)) && sum.some((x) => /Heading font: Noto Serif/.test(x)), "the summary (written by code) names all three changes");
  const newCode = await page.$eval('[data-testid="ai-edit-code"]', (e) => e.textContent);
  check(/Place\("qr", \d+, \d+\)/.test(newCode) && /FreeShape\("circle"/.test(newCode) && /TextStyle\("headings", "serif"/.test(newCode), "the new program is shown (Place, FreeShape, TextStyle)");
  check((await code()) === before && (await page.$eval('[data-testid="shape-count"]', (e) => e.textContent).catch(() => "0/8")) !== "1/8", "nothing is applied before 'Use'");
  // Cancel
  await page.click('[data-testid="ai-edit-cancel"]');
  await sleep(200);
  check(!(await page.$('[data-testid="ai-edit-pending"]')) && (await code()) === before, "Cancel → nothing changed");
  // again, then Use
  await ask("move the QR to the bottom right, add a green circle at the top left, headings in Noto Serif");
  await page.click('[data-testid="ai-edit-use"]');
  await settled();
  const after = await code();
  check(after.replace(/\s/g, "") === newCode.replace(/\s/g, ""), "Use → the code panel shows exactly the program that was proposed");
  check(!(await page.$('[data-testid="ai-edit-pending"]')), "the proposal closes after Use");
  // the reader's rules: the green circle's colour is kept, the QR is inside the margin and on the 4 pt grid
  const qr = /Place\("qr", (\d+), (\d+)\)/.exec(after);
  check(!!qr && +qr[1] % 4 === 0 && +qr[2] % 4 === 0 && +qr[2] > 500, `the QR code is at the bottom (${qr?.[1]}, ${qr?.[2]}), on the grid`);
  const g = /FreeShape\("circle", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+), "(#[0-9a-f]{6})", ([\d.]+)\)/.exec(after);
  check(!!g && g[5] === "#2f6b3a" && +g[1] < 100 && +g[2] < 100, `a green circle at the top left: ${g?.slice(1, 7).join(", ")}`);
  await page.click('[data-testid="mode-edit-page"]');
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
  const cnt = await page.$eval('[data-testid="shape-count"]', (e) => e.textContent);
  check(cnt === "1/8", `the page editor counts it: ${cnt}`);
  const hb = (await page.$eval('[data-testid="qr-handle"]', (e) => e.dataset.box)).split(",").map(Number);
  check(hb[0] === +qr[1] && hb[1] === +qr[2], "the QR handle on the page is where the AI put it");
  // Undo: one step
  await page.click('[data-testid="undo-page"]');
  await settled();
  check((await code()) === before, "Undo → the design from before (one step)");
  await page.click('[data-testid="redo-page"]');
  await settled();
  check(/FreeShape\("circle"/.test(await code()), "Redo → the AI's change again");

  // ---- Indonesian command, Indonesian text
  await load("id");
  await ask("pindahkan QR ke kanan bawah, tambah lingkaran hijau di pojok kiri atas, judul pakai Noto Serif");
  const sumId = await lines();
  console.log("   ringkasan:", JSON.stringify(sumId));
  check(sumId.some((x) => /QR dipindah ke kanan bawah/.test(x)) && sumId.some((x) => /Ditambahkan lingkaran di kiri atas/.test(x)) && sumId.some((x) => /Huruf judul: Noto Serif/.test(x)), "the Indonesian command gives an Indonesian summary");
  const labels = await page.$eval('[data-testid="ai-edit-pending"]', (e) => e.innerText);
  check(/Ini yang akan berubah/.test(labels) && /Pakai/.test(labels) && /Batal/.test(labels), "buttons 'Pakai' and 'Batal'");
  await page.click('[data-testid="ai-edit-use"]');
  await settled();
  check(/Place\("qr"/.test(await code()), "Pakai → applied");

  // ---- a command that changes nothing; an answer the reader cannot use
  await load("en");
  await ask("make it prettier please");
  check(!!(await page.$('[data-testid="ai-edit-pending"]')) && !(await page.$('[data-testid="ai-edit-use"]')) && /changed nothing/.test(await page.$eval('[data-testid="ai-edit-pending"]', (e) => e.innerText)), "a command that changes nothing → 'The AI changed nothing', no Use button");
  await page.click('[data-testid="ai-edit-cancel"]');
  await ask("!!invalid");
  const kind = await page.$eval('[data-testid="ai-edit-error"]', (e) => e.dataset.kind);
  check(kind === "invalid" && !/FreeShape/.test(await code()), "an answer that is not a design → a message, nothing changed");

  // a shape the AI wrote but did not attach to the card (seen with a real model): said out loud, not silently lost
  await page.click('[data-testid="ai-edit-cancel"]').catch(() => {});
  await ask("!!dangling");
  check(!!(await page.$('[data-testid="ai-edit-unattached"]')), "a FreeShape the AI forgot to list in the card → a warning that it is ignored");
  await page.click('[data-testid="ai-edit-cancel"]').catch(() => {});

  // ---- a hand edit while a proposal waits: the proposal is not offered any more
  await load("en");
  await ask("add a blue circle at the top right");
  check(!!(await page.$('[data-testid="ai-edit-use"]')), "a proposal is waiting");
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="editor-accent"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "#8a2236");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await sleep(900);
  check(!(await page.$('[data-testid="ai-edit-pending"]')), "after a hand edit the old proposal is gone (it was made for another design)");

  // ---- ATS templates: no editor, no AI box
  await load("en", "classic", '[data-testid="design-editor"]');
  check(!(await page.$('[data-testid="ai-edit"]')), "ATS templates: no 'Change with AI' (they stay plain)");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-ai-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
