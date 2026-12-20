// Editor 2, part A: the section order is dragged (or moved with the keyboard); the PDF follows; the
// order stays in cv.order. (AI_MOCK server, no AI.) Usage: BASE_URL=http://localhost:3100 node scripts/test-editor2-order.mjs
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1100 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const order = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv.order);
const labels = () => page.$$eval("[data-testid=opt-order] li span:first-child", (l) => l.map((x) => x.textContent));
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(600);
}
async function pdfText() {
  const b64 = await page.evaluate(async () => {
    const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const doc = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  let t = "";
  for (let n = 1; n <= doc.numPages; n++) t += (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(" ") + " ";
  return t;
}
async function load(template) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid=opt-order]");
  await settled();
}
const drag = async (fromKey, toKey, after = false) => {
  await page.$eval("[data-testid=opt-order]", (e) => e.scrollIntoView({ block: "center" }));
  await sleep(300);
  const h = await (await page.$(`[data-testid="order-handle-${fromKey}"]`)).boundingBox();
  const t = await (await page.$(`[data-section="${toKey}"]`)).boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2, (h.y + t.y) / 2, { steps: 4 });
  await page.mouse.move(h.x + h.width / 2, t.y + (after ? t.height * 0.8 : t.height * 0.2), { steps: 6 });
  await sleep(100);
  const line = await page.evaluate(() => !!document.querySelector(".order-list li.drop-before, .order-list li.drop-after"));
  await page.mouse.up();
  return line;
};
try {
  for (const tpl of ["classic", "boldname", "sidebar"]) {
    await load(tpl);
    const before = await order();
    check(!(await page.$("[data-testid=opt-order] .icon-btn")), `${tpl}: the one-step arrow buttons are gone`);
    const last = before[before.length - 1];
    const line = await drag(last, before[0]);
    await sleep(300);
    const after = await order();
    check(after[0] === last && after.length === before.length && [...after].sort().join() === [...before].sort().join(), `${tpl}: dragging "${last}" to the top: ${before.join(",")} → ${after.join(",")}`);
    check(line, `${tpl}: a line shows where it will land while dragging`);
    check((await labels())[0] === (await page.$eval(`[data-section="${last}"] span`, (e) => e.textContent)), `${tpl}: the list shows the new order`);
    await settled();
    const text = await pdfText();
    const names = { summary: /Summary|Profile/i, experience: /Work Experience|Experience/i, education: /Education/i, skills: /Skills/i, extras: /Organi[sz]ation|Extras|Activities/i };
    const firstPos = (k) => (names[k] ? text.search(names[k]) : -1);
    const p0 = firstPos(after[0]);
    const p1 = firstPos(after[1]);
    check(p0 < 0 || p1 < 0 || p0 < p1 || tpl === "sidebar", `${tpl}: the PDF shows "${after[0]}" before "${after[1]}"`);
    // keyboard: ↓ on the first handle moves it one down; Home goes to the top again
    await page.focus(`[data-testid="order-handle-${after[0]}"]`);
    await page.keyboard.press("ArrowDown");
    await sleep(300);
    const kb = await order();
    check(kb[1] === after[0] && kb[0] === after[1], `${tpl}: ArrowDown moves one place`);
    await page.keyboard.press("Home");
    await sleep(300);
    check((await order())[0] === after[0], `${tpl}: Home moves it to the top`);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor2-order-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
