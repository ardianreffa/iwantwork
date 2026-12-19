// Editor 2, part C (AI_MOCK server, no AI): guide lines while dragging (page centre, margins, the
// edges of other elements), Alt switches them off, arrow keys move 1 pt (Shift 10) as one Undo step,
// positions are whole points, and the PDF's QR is where the program says.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor2-guides.mjs
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const W = 595.28;
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
const shape = async (i = 0) => {
  const m = [...(await code()).matchAll(/FreeShape\("([a-z-]+)", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+), "(#[0-9a-f]{6})", ([\d.]+)(, true)?\)/g)][i];
  return m && { kind: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] };
};
const qrPlace = async () => {
  const m = /Place\("qr", ([-\d.]+), ([-\d.]+)\)/.exec(await code());
  return m ? { x: +m[1], y: +m[2] } : null;
};
async function settled() {
  await sleep(600);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(800);
}
const rect = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const kOf = () => page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
async function pdfQr() {
  const b64 = await page.evaluate(async () => {
    const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const doc = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  const pg = await doc.getPage(1);
  const H = pg.getViewport({ scale: 1 }).height;
  const r = (await pg.getAnnotations()).find((a) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40)?.rect;
  return r ? { x: r[0], y: H - r[3] } : null;
}
async function load() {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template: "boldname" });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-editor-zoom"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
}
// drag a handle so that the box's centre lands on page point (px, py) + an offset in screen px; stops before mouse up
async function dragTo(sel, px, py, { alt = false, release = true } = {}) {
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center", inline: "center" }));
  await sleep(150);
  const k = await kOf();
  const stage = await rect(".page-editor-stage");
  const b = await rect(sel);
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + px * k, stage.y + py * k, { steps: 8 });
  await sleep(120);
  const guides = await page.evaluate(() => ({ v: [...document.querySelectorAll('[data-testid="guide-v"]')].map((e) => +e.dataset.at), h: [...document.querySelectorAll('[data-testid="guide-h"]')].map((e) => +e.dataset.at) }));
  if (release) {
    await page.mouse.up();
    if (alt) await page.keyboard.up("Alt");
  }
  return guides;
}
try {
  await load();
  await page.click('[data-testid="add-circle"]');
  await settled();
  // ---- page centre: the circle's centre goes to W/2 (a few px of slack in the drag)
  let g = await dragTo('[data-testid="shape-0"]', W / 2 + 2, 400);
  check(g.v.some((x) => Math.abs(x - W / 2) < 0.1), `while dragging near the middle a vertical guide shows at the page centre (${g.v.join(", ")})`);
  await settled();
  let s = await shape();
  check(Math.abs(s.x + s.w / 2 - W / 2) <= 0.51 && Number.isInteger(s.x), `the circle is centred on the page: x ${s.x}, w ${s.w} → centre ${(s.x + s.w / 2).toFixed(2)} (page centre ${(W / 2).toFixed(2)})`);
  const vis = await rect('[data-testid="shape-vis-0"]');
  const stage = await rect(".page-editor-stage");
  check(Math.abs(vis.x + vis.w / 2 - (stage.x + stage.w / 2)) < 1.2, "on screen too, the shape's centre is the stage's centre");

  // ---- Alt: no guides, back to the 4 pt grid
  g = await dragTo('[data-testid="shape-0"]', W / 2 + 40, 400, { alt: true });
  s = await shape();
  check(g.v.length === 0 && g.h.length === 0 && s.x % 4 === 0, `with Alt held there are no guides (${g.v.length + g.h.length}) and the 4 pt grid applies (x ${s.x})`);
  await settled();

  // ---- the edge of another element
  await page.click('[data-testid="add-line"]');
  await settled();
  const first = await shape(0);
  const second = await shape(1);
  const k = await kOf();
  // drag the line's left edge (its box starts at x) to the circle's right edge
  const target = first.x + first.w;
  g = await dragTo('[data-testid="shape-1"]', target + second.w / 2 + 1, second.y + 200 / k, { release: true });
  await settled();
  const s2 = await shape(1);
  check(s2.x === target || Math.abs(s2.x - target) <= 0, `the line's left edge catches the circle's right edge: ${s2.x} = ${target}`);
  check(g.v.some((x) => Math.abs(x - target) < 0.6), `…with a guide at ${target} (${g.v.join(", ")})`);

  // ---- arrow keys on the selected shape (the line, selected after its drag): 1 pt, Shift 10 pt, one Undo step
  await page.evaluate(() => document.activeElement?.blur?.());
  const before = await shape(1);
  const histBefore = await page.evaluate(() => document.querySelector('[data-testid="undo-page"]')?.disabled);
  void histBefore;
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.down("Shift");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.up("Shift");
  await sleep(1200);
  await settled();
  const moved = await shape(1);
  check(moved.x === before.x + 3 && moved.y === before.y + 10, `3 × → and Shift+↓: (${before.x}, ${before.y}) → (${moved.x}, ${moved.y})`);
  const readout = await page.$eval('[data-testid="pos-readout"]', (e) => e.textContent);
  check(new RegExp(`x ${moved.x} · y ${moved.y} pt`).test(readout), `the position is shown in points: "${readout}"`);
  await page.click('[data-testid="undo-page"]');
  await settled();
  const undone = await shape(1);
  check(undone.x === before.x && undone.y === before.y, `one Undo takes back the whole burst of key presses (${undone.x}, ${undone.y})`);

  // ---- the QR code
  await page.$eval('[data-testid="qr-handle"]', (e) => e.scrollIntoView({ block: "center" }));
  const qh = await rect('[data-testid="qr-handle"]');
  await page.mouse.click(qh.x + qh.w / 2, qh.y + qh.h / 2);
  await sleep(200);
  const box0 = (await page.$eval('[data-testid="qr-handle"]', (e) => e.dataset.box)).split(",").map(Number);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.down("Shift");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.up("Shift");
  await sleep(900);
  await settled();
  const q = await qrPlace();
  check(!!q && q.x === Math.round(box0[0]) - 2 && q.y === Math.round(box0[1]) + 10, `QR: ← ← and Shift+↓ → Place("qr", ${q?.x}, ${q?.y}) from (${Math.round(box0[0])}, ${Math.round(box0[1])})`);
  const pq = await pdfQr();
  check(!!pq && Math.abs(pq.x - q.x) <= 0.6, `the PDF's QR is where the program says to the point (pdf ${pq?.x.toFixed(1)}, ${pq?.y.toFixed(1)} · program ${q.x}, ${q.y + 12})`);
  // the arrow keys do nothing while a form field has the focus
  await page.focus('[data-testid="ai-edit-input"]');
  await page.keyboard.press("ArrowLeft");
  await sleep(300);
  check(JSON.stringify(await qrPlace()) === JSON.stringify(q), "arrow keys in a text field do not move the QR code");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor2-guides-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
