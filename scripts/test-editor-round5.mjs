// Round 5 (AI_MOCK server, no AI calls): the opacity limit follows the colour; "Free design" lifts it
// with a computed warning; the toolbar floats while the preview scrolls; zoom 50-200% / fit / full width
// keeps drag and resize exact (and the PDF = the preview); the zoom choice is saved.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-round5.mjs
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 900 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(1200);
}
const rect = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const kOf = () => page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
const shape = async (i = 0) => {
  const m = [...(await code()).matchAll(/FreeShape\("([a-z-]+)", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+), "(#[0-9a-f]{6})", ([\d.]+)(, true)?\)/g)][i];
  return m && { kind: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], color: m[6], opacity: +m[7], loose: !!m[8] };
};
const qrPlace = async () => {
  const m = /Place\("qr", ([-\d.]+), ([-\d.]+)\)/.exec(await code());
  return m ? { x: +m[1], y: +m[2] } : null;
};
const view = (sel) => page.$eval(sel, (e) => e.scrollIntoView({ block: "center", inline: "center" }));
async function drag(sel, dx, dy) {
  await view(sel);
  await sleep(150);
  const b = await rect(sel);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + dx, b.y + b.h / 2 + dy, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
}
const setInput = (sel, v) =>
  page.evaluate((sel, v) => {
    const el = document.querySelector(sel);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, sel, v);
async function pdfInfo() {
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
async function load() {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template: "boldname" });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-editor-zoom"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
}

try {
  await load();
  // ---- the limit follows the colour
  await page.click('[data-testid="add-circle"]');
  await settled();
  await drag('[data-testid="shape-0"]', -300, 380); // onto the text
  await settled();
  await page.click('[data-testid="shape-0"]');
  const capFor = async (hex) => {
    await setInput('[data-testid="shape-color"]', hex);
    await sleep(700);
    await page.click('[data-testid="shape-0"]');
    return { cap: await page.$eval('[data-testid="shape-opacity"]', (e) => +e.dataset.cap), note: await page.$eval('[data-testid="opacity-cap-note"]', (e) => e.textContent) };
  };
  const light = await capFor("#ffee88");
  check(light.cap === 100 && /light enough/.test(light.note) && !(await page.$('[data-testid="opacity-blocked"]')), `light yellow behind text: up to ${light.cap}% ("${light.note}")`);
  await setInput('[data-testid="shape-opacity"]', "100");
  await sleep(700);
  await settled();
  const lf = await shape();
  check(lf.opacity === 1 && lf.color === "#ffee88", `a light yellow shape stays solid behind text (${lf.opacity})`);
  const dark = await capFor("#1f3a8a");
  check(dark.cap < 50 && new RegExp(`Max ${dark.cap}% for this colour`).test(dark.note) && /4\.5:1/.test(dark.note) && !!(await page.$('[data-testid="opacity-blocked"]')), `dark blue: limited to ${dark.cap}% with the reason ("${dark.note.slice(0, 80)}…")`);
  await settled();
  check((await shape()).opacity <= dark.cap / 100 + 0.001, `…and the shape was made pale (${(await shape()).opacity})`);
  // free design
  await page.click('[data-testid="shape-0"]');
  await page.click('[data-testid="shape-free"]');
  await sleep(400);
  const cap2 = await page.$eval('[data-testid="shape-opacity"]', (e) => +e.dataset.cap);
  check(cap2 === 100, "Free design: the slider is free up to 100%");
  await setInput('[data-testid="shape-opacity"]', "100");
  await sleep(700);
  await settled();
  const fs = await shape();
  check(fs.opacity === 1 && fs.loose && /, 1, true\)/.test(await code()), `100% behind text is allowed and saved in the program: ${JSON.stringify(fs)}`);
  await page.click('[data-testid="shape-0"]');
  const warn = await page.$eval('[data-testid="free-warning"]', (e) => e.textContent).catch(() => "");
  check(/may be hard to read \(contrast \d+\.\d:1/.test(warn), `a clear warning with the computed contrast: "${warn.slice(0, 110)}…"`);
  const pdf = await pdfInfo();
  check(/Customer Service Intern/i.test(pdf.text) && /Rina|RINA/.test(pdf.text), "the PDF text is still real text");
  // switch off: the reader limits it again
  await page.click('[data-testid="shape-free"]');
  await settled();
  const back = await shape();
  check(!back.loose && back.opacity <= dark.cap / 100 + 0.001, `switching Free design off limits it again (${back.opacity})`);
  await page.click('[data-testid="shape-delete"]');
  await settled();

  // ---- the toolbar floats while the preview scrolls
  await page.click('[data-testid="zoom-in"]');
  for (let i = 0; i < 4; i++) await page.click('[data-testid="zoom-in"]').catch(() => {});
  await sleep(800);
  await page.$eval(".split-design > .sticky", (e) => (e.scrollTop = 700));
  await sleep(300);
  const col = await rect(".split-design > .sticky");
  const tb = await rect('[data-testid="pe-toolbar"]');
  const stage = await rect(".page-editor-stage");
  check(Math.abs(tb.y - col.y) < 4 && stage.y < col.y - 100, `after scrolling the preview the toolbar stays at the top (toolbar ${tb.y.toFixed(0)} vs column ${col.y.toFixed(0)}; the page's top is ${(col.y - stage.y).toFixed(0)} px above)`);
  check(!!(await page.$eval('[data-testid="add-circle"]', (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })), "the add-shape buttons are still visible");

  // ---- zoom: drag / resize / QR stay exact
  await page.$eval(".split-design > .sticky", (e) => (e.scrollTop = 0));
  await page.click('[data-testid="add-circle"]');
  await settled();
  for (const target of ["50", "100", "200", "fit"]) {
    if (target === "fit") await page.click('[data-testid="zoom-fit"]');
    else {
      // step with − / + to the wanted percent
      for (let i = 0; i < 8 && (await page.$eval('[data-testid="zoom-pct"]', (e) => e.textContent)) !== `${target}%`; i++) {
        const now = parseInt(await page.$eval('[data-testid="zoom-pct"]', (e) => e.textContent), 10);
        await page.click(`[data-testid="${now > +target ? "zoom-out" : "zoom-in"}"]`);
        await sleep(150);
      }
    }
    await sleep(1500);
    const k = await kOf();
    const z = await page.$eval(".page-editor-stage", (e) => +e.dataset.zoom);
    check(target === "fit" ? z >= 25 && z <= 100 : z === +target, `zoom ${target}${target === "fit" ? "" : "%"}: the page is shown at ${z}% (${k.toFixed(3)} px per pt)`);
    if (target === "fit") {
      const c = await page.$eval(".split-design > .sticky", (e) => e.clientHeight);
      const t = await rect('[data-testid="pe-toolbar"]');
      const st = await rect(".page-editor-stage");
      check(st.h <= c - t.h + 1, `Fit page: the whole page is visible (page ${st.h.toFixed(0)} px ≤ room ${(c - t.h).toFixed(0)} px)`);
    }
    // move
    const s0 = await shape();
    await drag('[data-testid="shape-0"]', -60, 40); // left: away from the page's right edge
    await settled();
    const s1 = await shape();
    const ex = -60 / k;
    const ey = 40 / k;
    check(Math.abs(s1.x - s0.x - ex) <= 2.5 && Math.abs(s1.y - s0.y - ey) <= 2.5 && s1.x % 4 === 0 && s1.y % 4 === 0, `zoom ${target}: moved by ${(s1.x - s0.x).toFixed(0)}, ${(s1.y - s0.y).toFixed(0)} pt (asked ${ex.toFixed(1)}, ${ey.toFixed(1)}; snapped to 4 pt)`);
    const vb = (await page.$eval('[data-testid="shape-vis-0"]', (e) => e.dataset.box)).split(",").map(Number);
    check(vb[0] === s1.x && vb[1] === s1.y, `zoom ${target}: the HTML shape = the program's box (${vb.slice(0, 2)})`);
    // resize
    await drag('[data-testid="shape-0-size"]', 30, 30);
    await settled();
    const s2 = await shape();
    check(Math.abs(s2.w - s1.w - 30 / k) <= 4.5 && s2.w === s2.h, `zoom ${target}: resized ${s1.w} → ${s2.w} pt (asked +${(30 / k).toFixed(1)}; a circle stays round)`);
    // QR: the PDF's QR lies where the handle is
    // nothing selected (a click on empty paper), so no shape sits above the QR handle
    await page.$eval(".page-editor-stage", (e) => e.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
    const before = await qrPlace();
    await drag('[data-testid="qr-handle"]', -50, 40);
    await settled();
    const q = await qrPlace();
    const pq = await pdfInfo();
    const hb = (await page.$eval('[data-testid="qr-handle"]', (e) => e.dataset.box)).split(",").map(Number);
    check(!!q && (!before || q.x !== before.x || q.y !== before.y) && pq.rect && pq.rect.x >= hb[0] - 0.5 && pq.rect.x + pq.rect.w <= hb[0] + hb[2] + 0.5 && pq.rect.y >= hb[1] - 0.5 && pq.rect.y + pq.rect.w <= hb[1] + hb[3] + 0.5, `zoom ${target}: the PDF's QR is inside the handle (pdf ${pq.rect?.x.toFixed(1)},${pq.rect?.y.toFixed(1)} · handle ${hb.slice(0, 2)})`);
  }

  // ---- the choice is saved
  await page.click('[data-testid="zoom-width"]');
  await page.click('[data-testid="zoom-in"]');
  await sleep(500);
  const picked = await page.$eval('[data-testid="zoom-pct"]', (e) => e.textContent);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="zoom-pct"]', { timeout: 30000 });
  await sleep(1200);
  check((await page.$eval('[data-testid="zoom-pct"]', (e) => e.textContent)) === picked, `after a reload the zoom is the same (${picked})`);
  await page.click('[data-testid="zoom-fit"]');
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="zoom-fit"]', { timeout: 30000 });
  check(/\bon\b/.test(await page.$eval('[data-testid="zoom-fit"]', (e) => e.className)), "Fit page is remembered as a mode");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-round5-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
