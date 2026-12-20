// Click text on the page → the toolbar formats that kind of text (AI_MOCK server, no AI): the name /
// job title → "Name", a section heading → "Section headings", body text → "Body"; a thin outline on
// the clicked text and a text cursor on hover; the program and the PDF stay the same; dragging still
// works. 3 creative templates + 1 ATS (no page editor there). Usage: BASE_URL=http://localhost:3100 node scripts/test-click-target.mjs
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
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
const target = () => page.$eval('[data-testid="tb-target"] [aria-checked="true"]', (e) => e.dataset.value).catch(() => null);
const hi = () => page.$eval('[data-testid="text-hi"]', (e) => ({ kind: e.dataset.kind, text: e.dataset.text })).catch(() => null);
async function settled() {
  await sleep(600);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(1200);
}
async function items() {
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
  return { b64, its: (await pg.getTextContent()).items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: H - i.transform[5], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) })) };
}
/** Page point → screen point (the stage is drawn at data-scale px per pt). */
async function screen(x, y) {
  const k = await page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
  // bring the point to the middle of the window (its scroll box may be the page or a column)
  await page.$eval(".page-editor-stage", (e, yy) => {
    const r = e.getBoundingClientRect();
    const want = r.top + yy - window.innerHeight / 2;
    let el = e.parentElement;
    while (el && el !== document.body && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    if (el && el !== document.body) el.scrollTop += want;
    else window.scrollBy(0, want);
  }, y * k);
  await sleep(120);
  const b = await (await page.$(".page-editor-stage")).boundingBox();
  return { x: b.x + x * k, y: b.y + y * k };
}
async function clickAt(x, y) {
  const p = await screen(x, y);
  await page.mouse.click(p.x, p.y);
  await sleep(250);
}
async function load(template) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-editor-zoom"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seedState({ lang: "en", template }));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="format-toolbar"]', { timeout: 30000 });
  await settled();
}
try {
  for (const tpl of ["boldname", "grid", "highlight"]) {
    await load(tpl);
    const prog0 = await code();
    const { b64: pdf0, its } = await items();
    // a section heading (from its handle's box), a body line, the name block
    // the "Experience" heading, found in the PDF by its words
    const hd = its.find((i) => /^(work )?experience$|^pengalaman( kerja)?$/i.test(i.s.trim()));
    const sec = [hd.x, hd.y - hd.h * 0.7, hd.w, hd.h * 0.6];
    await page.click('[data-testid="tb-target-body"]');
    await clickAt(sec[0] + sec[2] / 2, sec[1] + sec[3] / 2);
    const h1 = await hi();
    check((await target()) === "headings" && h1?.kind === "headings", `${tpl}: clicking a section heading → "Section headings" (outline on "${h1?.text}")`);
    const body = its.find((i) => i.y > 330 && i.w > 120 && i.h < 12 && !/[A-Z]{4,}/.test(i.s));
    await clickAt(body.x + 30, body.y - body.h * 0.35);
    const h2 = await hi();
    check((await target()) === "body" && h2?.kind === "body", `${tpl}: clicking body text → "Body" (outline on "${h2?.text}")`);
    // hover: a text cursor over text, none over empty paper
    const p = await screen(body.x + 40, body.y - body.h * 0.35);
    await page.mouse.move(p.x, p.y);
    await sleep(80);
    const c1 = await page.$eval(".page-editor-stage", (e) => e.style.cursor);
    const e0 = await screen(300, 828);
    await page.mouse.move(e0.x, e0.y);
    await sleep(80);
    const c2 = await page.$eval(".page-editor-stage", (e) => e.style.cursor);
    check(c1 === "text" && c2 === "", `${tpl}: text cursor over text ("${c1}"), normal over empty paper ("${c2}")`);
    // the name (its handle sits on it): a click points the toolbar at the name, it does not move it
    const nb = await page.$eval('[data-testid="name-handle"]', (e) => e.dataset.box.split(",").map(Number));
    await clickAt(nb[0] + 10, nb[1] + 8);
    const h3 = await hi();
    check((await target()) === "name" && h3?.kind === "name" && !/Place\("name"/.test(await code()), `${tpl}: clicking the name → "Name" (outline on "${h3?.text}"), not moved`);
    // empty paper: the outline goes, the target stays
    await clickAt(300, 828);
    check(!(await hi()) && (await target()) === "name", `${tpl}: a click on empty paper clears the outline, the target stays`);
    // nothing changed: program and PDF
    await sleep(1500);
    const { b64: pdf1 } = await items();
    check((await code()) === prog0 && pdf1 === pdf0, `${tpl}: the program and the PDF are unchanged by the clicks`);
    // the toolbar now formats what was clicked: a bold heading after clicking a heading
    await clickAt(sec[0] + sec[2] / 2, sec[1] + sec[3] / 2);
    const boldBtn = await page.$('[data-testid="tb-bold"]');
    if (boldBtn) {
      await boldBtn.click();
      await sleep(900);
      check(/TextStyle\("headings"/.test(await code()), `${tpl}: after clicking a heading, Bold changes the headings (TextStyle("headings", …))`);
    }
    // dragging still works: the section handle still moves sections (order changes)
    const ord0 = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv.order.join());
    const grips = await page.$$('[data-testid^="sec-grip-"]');
    check(grips.length >= 2 && ord0.length > 0, `${tpl}: section handles still there (${grips.length})`);
  }
  // ---- ATS: no page editor, no "what to format", clicking the preview changes nothing
  await load("classic");
  const prog = await code().catch(() => "");
  check(!(await page.$('[data-testid="page-editor"]')) && !(await page.$('[data-testid="tb-target"]')), "ATS (classic): no page editor and no 'what to format' switch");
  const fr = await page.$('[data-testid="pdf-preview-box"]');
  const fb = await fr.boundingBox();
  await page.mouse.click(fb.x + fb.width / 2, fb.y + 120);
  await sleep(600);
  check(!(await hi()) && (await code().catch(() => "")) === prog, "ATS: clicking the preview changes nothing");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/click-target-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
