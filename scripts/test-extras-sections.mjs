// Extras 4 F (AI_MOCK server, no AI): drag a section by the handle on its heading, right on the page
// preview: a line shows where it lands; it moves within its own column only; the order (cv.order) and
// the PDF follow; the Section order list agrees. Usage: BASE_URL=http://localhost:3100 node scripts/test-extras-sections.mjs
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
async function settled() {
  await sleep(600);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(1200);
}
const grips = () => page.$$eval('[data-testid^="sec-grip-"]', (g) => g.map((e) => ({ key: e.dataset.testid.slice(9), box: e.dataset.box.split(",").map(Number) })));
async function load(template) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-editor-zoom"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seedState({ lang: "en", template }));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid^="sec-grip-"]', { timeout: 30000 });
  await settled();
}
async function dragGrip(key, toKey, before = true) {
  const g = await page.$(`[data-testid="sec-grip-${key}"]`);
  await page.$eval(`[data-testid="sec-grip-${key}"]`, (e) => e.scrollIntoView({ block: "center" }));
  await sleep(200);
  const a = await g.boundingBox();
  const t = await (await page.$(`[data-testid="sec-grip-${toKey}"]`)).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, t.y + (before ? -2 : t.height + 2), { steps: 8 });
  await sleep(120);
  const line = !!(await page.$('[data-testid="sec-drop-line"]'));
  await page.mouse.up();
  return line;
}
try {
  for (const tpl of ["boldname", "grid", "sideprofile", "highlight"]) {
    await load(tpl);
    const gs = await grips();
    // two headings in one column
    const cols = {};
    for (const g of gs) (cols[Math.round(g.box[0] / 40)] ??= []).push(g);
    const col = Object.values(cols).find((c) => c.length >= 2);
    if (!col) {
      check(false, `${tpl}: two section headings in one column on page 1 (${gs.map((g) => g.key).join(",")})`);
      continue;
    }
    col.sort((a, b) => a.box[1] - b.box[1]);
    const [first, second] = col;
    const before = await order();
    const line = await dragGrip(second.key, first.key, true);
    await settled();
    const after = await order();
    check(line && after.indexOf(second.key) < after.indexOf(first.key) && before.indexOf(second.key) > before.indexOf(first.key), `${tpl}: dragging "${second.key}" above "${first.key}" (drop line shown): ${before.join(",")} → ${after.join(",")}`);
    const gs2 = await grips();
    const y = (k) => gs2.find((g) => g.key === k)?.box[1];
    check(y(second.key) < y(first.key), `${tpl}: the redrawn page has "${second.key}" above "${first.key}"`);
    // the list: the locked sections first, then the others in the data's order
    const lis = await page.$$eval("[data-testid=opt-order] li", (l) => l.map((x) => ({ k: x.dataset.section, lock: x.dataset.locked === "1" })));
    const lockedHere = lis.filter((x) => x.lock).map((x) => x.k);
    const want = [...lockedHere, ...after.filter((k) => !lockedHere.includes(k))];
    check(JSON.stringify(lis.map((x) => x.k)) === JSON.stringify(want), `${tpl}: the Section order list agrees${lockedHere.length ? ` (locked first: ${lockedHere})` : ""}`);
    // dropped over another column: it still only moves within its own column (the other column's order stays)
    const other = Object.values(cols).find((c) => c !== col && c.length >= 1);
    if (other) {
      const o0 = await order();
      const keys = col.map((g) => g.key);
      const rel = (o) => o.filter((k) => keys.includes(k)).join(",");
      await dragGrip(other[0].key, col[0].key, true);
      await settled();
      const o1 = await order();
      check(rel(o1) === rel(o0), `${tpl}: dropping "${other[0].key}" over the other column leaves that column's order as it was (${rel(o0)})`);
    }
  }
  // ---- locked sections: first in the list with a lock and a note, no handle in the list or on the page
  for (const [tpl, locked, note] of [["swissclean", ["summary"], /Di template ini Ringkasan selalu di atas\./], ["accentgrid", ["summary", "experience", "education"], /Ringkasan, Pengalaman, dan Pendidikan selalu di tempatnya/], ["sideprofile", ["summary", "skills"], /Keahlian selalu di kolom kiri/], ["minimal", ["education", "skills"], /Pendidikan dan Keahlian selalu di kolom kiri/]]) {
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    const seed = seedState({ lang: "id", template: tpl });
    seed.state.cv.order = ["experience", "education", "skills", "summary", "projects", "activities", "extras"];
    await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
    await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid=opt-order] li", { timeout: 30000 });
    await settled().catch(() => {});
    const list = await page.$$eval("[data-testid=opt-order] li", (l) => l.map((x) => ({ k: x.dataset.section, lock: x.dataset.locked === "1", handle: !!x.querySelector(".drag-handle") })));
    const present = locked.filter((k) => list.some((x) => x.k === k));
    const head = list.slice(0, present.length);
    const okList = head.every((x, i) => x.k === present[i] && x.lock && !x.handle) && list.slice(present.length).every((x) => !x.lock && x.handle);
    const n = await page.$eval('[data-testid="order-lock-note"]', (e) => e.textContent).catch(() => "");
    const grips = await page.$$eval('[data-testid^="sec-grip-"]', (g) => g.map((e) => e.dataset.testid.slice(9)));
    check(okList && note.test(n) && !grips.some((g) => locked.includes(g)), `${tpl}: ${present.join(", ")} first with a lock, no handle; note "${n.trim()}"; page handles: ${grips.join(",")}`);
    // moving a movable one keeps the locked ones where they were in cv.order
    const before = await order();
    const movable = list.filter((x) => !x.lock).map((x) => x.k);
    await page.focus(`[data-testid="order-handle-${movable[1]}"]`);
    await page.keyboard.press("ArrowUp");
    await sleep(500);
    const after = await order();
    const keptIdx = locked.every((k) => before.indexOf(k) === after.indexOf(k));
    const mv = after.filter((k) => !locked.includes(k));
    check(keptIdx && mv[0] === movable[1] && mv[1] === movable[0], `${tpl}: moving "${movable[1]}" up swaps it with "${movable[0]}"; locked ones keep their place in the data (${after.join(",")})`);
    await page.focus(`[data-testid="order-handle-${movable[0] === mv[0] ? mv[0] : mv[0]}"]`);
    await page.keyboard.press("Home");
    await sleep(300);
    check((await order()).filter((k) => !locked.includes(k))[0] === mv[0], `${tpl}: Home cannot pass the locked sections`);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/extras-sections-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
