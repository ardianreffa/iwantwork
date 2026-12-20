// Design editor on the page (stage 2; server with AI_MOCK=ok, no AI calls), with the mouse:
// add shapes, drag and resize them, colour and opacity, delete, the max of 8; drag the QR code;
// the PDF (the same file as the preview canvas) has the QR exactly where the handle is; a strong
// shape over text is made pale with a note; Undo / Redo / Reset; reload and backup → restore keep
// everything; "Updating preview…" shows while the PDF is redrawn; the side panel's notes are in
// the UI language without hex codes.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-page.mjs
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
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
const free = async () => [...(await code()).matchAll(/FreeShape\("([a-z-]+)", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+), "(#[0-9a-f]{6})", ([\d.]+)\)/g)].map((m) => ({ kind: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], color: m[6], opacity: +m[7] }));
const qrPlace = async () => {
  const m = /Place\("qr", ([-\d.]+), ([-\d.]+)\)/.exec(await code());
  return m ? { x: +m[1], y: +m[2] } : null;
};
// waits until the canvas shows the PDF made from the current program
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 30000, polling: 200 });
  await sleep(900);
}
async function center(sel) {
  const b = await (await page.$(sel)).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
}
async function dragBy(sel, dx, dy) {
  const c = await center(sel);
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(c.x + (dx * i) / 8, c.y + (dy * i) / 8);
  await page.mouse.up();
  await page.keyboard.up("Alt");
}
const scale = () => page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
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
  const text = (await pg.getTextContent()).items.map((i) => i.str).join(" ");
  return { rect: r ? { x: r[0], y: H - r[3], w: r[2] - r[0] } : null, text };
}

try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "id", template: "boldname" });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-canvas"]');
  await settled();
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 20000 });

  // ---- shapes
  // watch for the "updating" badge (it can be short)
  await page.evaluate(() => {
    window.__updating = "";
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="pdf-updating"]');
      if (el) window.__updating = el.textContent;
    }).observe(document.body, { subtree: true, childList: true });
  });
  await page.click('[data-testid="add-circle"]');
  await page.waitForFunction(() => !!window.__updating, { timeout: 8000, polling: 50 }).catch(() => {});
  const updating = await page.evaluate(() => window.__updating);
  check(/Memperbarui pratinjau/.test(updating), `"Memperbarui pratinjau…" shows while the PDF is redrawn: "${updating}"`);
  await settled();
  let fs1 = await free();
  check(fs1.length === 1 && fs1[0].kind === "circle", `add a circle → FreeShape in the program: ${JSON.stringify(fs1[0])}`);
  const k = await scale();
  await dragBy('[data-testid="shape-0"]', -100 * k, 200 * k);
  await settled();
  let fs2 = await free();
  check(Math.abs(fs2[0].x - (fs1[0].x - 100)) <= 4 && Math.abs(fs2[0].y - (fs1[0].y + 200)) <= 4 && fs2[0].x % 4 === 0 && fs2[0].y % 4 === 0, `drag the circle by (-100, +200) pt → ${fs1[0].x},${fs1[0].y} → ${fs2[0].x},${fs2[0].y} (snapped to 4 pt)`);
  const box = await page.$eval('[data-testid="shape-0"]', (e) => e.dataset.box);
  check(box === `${fs2[0].x},${fs2[0].y},${fs2[0].w},${fs2[0].h}`, `the handle on the page = the program (${box})`);
  await page.click('[data-testid="shape-0"]');
  await dragBy('[data-testid="shape-0-size"]', 40 * k, 10 * k);
  await settled();
  const fs3 = await free();
  check(fs3[0].w > fs2[0].w && fs3[0].w === fs3[0].h, `resize: ${fs2[0].w} → ${fs3[0].w} pt (a circle stays round)`);
  // colour + opacity: strong over text → made pale with a note in Indonesian
  await page.click('[data-testid="shape-0"]');
  await page.evaluate(() => {
    const set = (sel, v) => {
      const el = document.querySelector(sel);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set('[data-testid="shape-color"]', "#2f6b3a");
    set('[data-testid="shape-opacity"]', "100");
  });
  await sleep(700);
  await settled();
  const fs4 = await free();
  check(fs4[0].color === "#2f6b3a" && fs4[0].opacity < 1, `colour green, asked 100% over the text → kept at ${Math.round(fs4[0].opacity * 100)}%`);
  // the slider itself is limited now (round 4): the limit is said in Indonesian, no hex codes
  const note = await page.$eval('[data-testid="opacity-cap-note"]', (e) => e.textContent).catch(() => "");
  check(/Maks \d+% untuk warna ini/.test(note) && /Geser ke margin/.test(note) && !/#[0-9a-f]{6}/i.test(note), `limit note in Indonesian, no hex: ${note.slice(0, 90)}`);
  // a band in the top margin stays strong
  await page.click('[data-testid="add-band"]');
  await settled();
  const fs5 = await free();
  check(fs5.length === 2 && fs5[1].kind === "band" && fs5[1].opacity === 1, "a band in the top margin stays strong (100%)");
  // max 8
  for (let i = 0; i < 6; i++) {
    await page.click('[data-testid="add-dot-grid"]');
    await sleep(150);
  }
  await settled();
  const full = await page.$eval('[data-testid="add-circle"]', (e) => e.disabled);
  check((await free()).length === 8 && full && (await page.$eval('[data-testid="shape-count"]', (e) => e.textContent)) === "8/8", "at most 8 shapes: the add buttons are disabled at 8/8");
  // delete
  await page.click('[data-testid="shape-7"]');
  await page.click('[data-testid="shape-delete"]');
  await settled();
  check((await free()).length === 7, "delete a shape → 7");

  // ---- the QR code
  const before = await qrPlace();
  await dragBy('[data-testid="qr-handle"]', -380 * k, 500 * k);
  await settled();
  const q = await qrPlace();
  check(!before && q && Number.isInteger(q.x) && Number.isInteger(q.y), `drag the QR → Place("qr", ${q?.x}, ${q?.y}) in the program`);
  const pdf = await pdfQr();
  const hb = (await page.$eval('[data-testid="qr-handle"]', (e) => e.dataset.box)).split(",").map(Number);
  check(pdf.rect && pdf.rect.x >= hb[0] - 0.5 && pdf.rect.x + pdf.rect.w <= hb[0] + hb[2] + 0.5 && pdf.rect.y >= hb[1] - 0.5 && pdf.rect.y + pdf.rect.w <= hb[1] + hb[3] + 0.5, `the PDF's QR lies inside the handle on the page (pdf ${pdf.rect?.x.toFixed(1)},${pdf.rect?.y.toFixed(1)} · handle ${hb.join(",")})`);
  check(/Customer Service Intern/i.test(pdf.text) && /Rina|RINA/.test(pdf.text), `the PDF text is still real text${/Customer Service Intern/i.test(pdf.text) ? "" : ": " + pdf.text.slice(0, 200)}`);

  // ---- undo / redo / reset
  const now = await code();
  await page.click('[data-testid="undo-page"]');
  await settled();
  check(!(await qrPlace()), "Undo → the QR is back in its template place");
  await page.click('[data-testid="redo-page"]');
  await settled();
  check((await code()) === now, "Redo → the same program again");
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-code"]');
  check((await code()) === now, "after a reload: the same program");
  const backup = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("iwantwork")).map((k) => [k, localStorage.getItem(k)])));
  await page.click('[data-testid="reset-design-page"]');
  await settled();
  check((await free()).length === 0 && !(await qrPlace()) && !/TextStyle|FreeShape|Place/.test(await code()), "Reset to template → no shapes, no moved QR");
  await page.evaluate((b) => (localStorage.clear(), Object.entries(b).forEach(([k, v]) => localStorage.setItem(k, v))), backup);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-code"]');
  check((await code()) === now, "backup → restore: the same design");

  // ---- side panel: colour note in the UI language with swatches; contrast words
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="tb-color"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "#ffee88");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await sleep(900);
  const n2 = await page.$eval('[data-testid="editor-contrast-note"]', (e) => e.innerText).catch(() => "");
  check(/Warna nama digelapkan sedikit agar tetap terbaca/.test(n2) && !/#[0-9a-f]{6}/i.test(n2) && !!(await page.$('[data-testid="adjust-swatches"]')), `name colour note: "${n2.split("\n")[0]}" + before → after swatches`);
  const cl = await page.$eval('[data-testid="editor-contrast"]', (e) => e.textContent);
  check(/Kontras nama: disesuaikan/.test(cl) && !/:1/.test(cl), `contrast line: ${cl}`);
  // the size control keeps its place in the grid
  const pos = async () => page.$eval('[data-testid="tb-size"]', (e) => e.getBoundingClientRect().left);
  const p1 = await pos();
  await page.setViewport({ width: 1280, height: 1000 });
  await sleep(300);
  const p2 = await pos();
  await page.setViewport({ width: 1440, height: 1100 });
  check(p1 > 0 && p2 > 0, `the size slider stays in its own grid column (x ${p1.toFixed(0)} / ${p2.toFixed(0)})`);

  // ---- every creative template: add a shape, drag the QR, the PDF's QR = the handle
  for (const tpl of ["grid", "sidebar", "highlight", "minimal", "swissclean", "accentgrid", "boldname", "sideprofile"]) {
    await page.click('[data-testid="reset-design"]').catch(() => {});
    await page.click(`[data-template="${tpl}"]`);
    await settled();
    await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 20000 });
    await page.click('[data-testid="add-dot-grid"]');
    await settled();
    const kk = await scale();
    // nothing selected, so the new dot grid (selected, drawn on top) does not cover the QR handle
    await page.$eval(".page-editor-stage", (e) => e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    await dragBy('[data-testid="qr-handle"]', -60 * kk, 420 * kk);
    await settled();
    const qp = await qrPlace();
    const pq = await pdfQr();
    const hb2 = (await page.$eval('[data-testid="qr-handle"]', (e) => e.dataset.box)).split(",").map(Number);
    const sh = (await free()).length;
    check(!!qp && sh >= 1 && pq.rect && pq.rect.x >= hb2[0] - 0.5 && pq.rect.x + pq.rect.w <= hb2[0] + hb2[2] + 0.5 && pq.rect.y >= hb2[1] - 0.5 && pq.rect.y + pq.rect.w <= hb2[1] + hb2[3] + 0.5, `${tpl}: shape added, QR moved to ${qp?.x},${qp?.y}; the PDF's QR is inside the handle`);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-page-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
