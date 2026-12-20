// Extras 4 E (AI_MOCK server, no AI): the name block and the photo move freely in creative layouts
// (Place("name"/"photo", x, y)): instant copy while dragging, refused with a note when they would cover
// text (unless Free design), arrow keys, back to the template's place, the PDF puts them there, the
// rest of the page stays whole; layouts that cannot say why; ATS has none of it.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-extras-place.mjs
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
import { PHOTO } from "./fixtures/photo.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
const place = async (k) => {
  const m = new RegExp(`Place\\("${k}", ([-\\d.]+), ([-\\d.]+)(, true)?\\)`).exec(await code());
  return m ? { x: +m[1], y: +m[2], loose: !!m[3] } : null;
};
async function settled() {
  await sleep(600);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(1200);
}
const box = (sel) => page.$eval(sel, (e) => e.dataset.box.split(",").map(Number)).catch(() => null);
const kOf = () => page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
async function pdf() {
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
  const items = (await pg.getTextContent()).items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: H - i.transform[5] }));
  const links = (await pg.getAnnotations()).filter((a) => a.subtype === "Link").map((a) => a.url ?? "");
  return { items, pages: doc.numPages, links, text: items.map((i) => i.s).join(" ") };
}
const profileWords = ["RINA", "WIJAYA", "CUSTOMER SERVICE"];
async function load(template) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template });
  seed.state.profile.photo = PHOTO;
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-editor-zoom"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-canvas"]', { timeout: 30000 });
  await settled();
}
// drag a handle by page points; returns what was seen mid-drag
async function dragBy(sel, dxPt, dyPt) {
  await page.$eval(sel, (e) => e.scrollIntoView({ block: "center" }));
  await sleep(200);
  const k = await kOf();
  const b = await (await page.$(sel)).boundingBox();
  const sx = b.x + Math.min(20, b.width / 2);
  const sy = b.y + Math.min(14, b.height / 2);
  await page.keyboard.down("Alt"); // the plain drag (no guide lines)
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + dxPt * k, sy + dyPt * k, { steps: 10 });
  await sleep(80);
  const mid = await page.evaluate((w) => ({ ghost: !!document.querySelector(`[data-testid="ghost-${w}"]`), mask: !!document.querySelector(`[data-testid="ghost-mask-${w}"]`) }), sel.includes("name") ? "name" : "photo");
  await page.mouse.up();
  await page.keyboard.up("Alt");
  return mid;
}
try {
  await load("boldname");
  const nb = await box('[data-testid="name-handle"]');
  const pb = await box('[data-testid="photo-handle"]');
  check(!!nb && !!pb, `boldname: the name block and the photo have handles (name ${nb?.map(Math.round)}, photo ${pb?.map(Math.round)})`);
  const before = await pdf();
  check(!before.links.some((l) => /editor#/.test(l)), "the real PDF carries no editor marks (only the editor's view does)");

  // ---- the name to an empty place at the bottom
  const mid = await dragBy('[data-testid="name-handle"]', 150 - nb[0], 715 - nb[1]);
  check(mid.ghost && mid.mask, "while dragging, a copy of the name moves and its old place is blanked (no waiting for the PDF)");
  await settled();
  let p = await place("name");
  check(!!p && Math.abs(p.x - 150) <= 4 && Math.abs(p.y - 715) <= 4 && !(await page.$('[data-testid="place-refused"]')), `the name is placed: Place("name", ${p?.x}, ${p?.y})`);
  const after = await pdf();
  const nameItem = after.items.find((i) => /RINA|Rina/.test(i.s));
  check(!!nameItem && Math.abs(nameItem.x - p.x) < 30 && nameItem.y > p.y - 10 && nameItem.y < p.y + 120, `the downloaded PDF draws the name there (${Math.round(nameItem?.x)}, ${Math.round(nameItem?.y)})`);
  const lost = ["customer service intern", "bank bjb", "universitas padjadjaran"].filter((w) => !after.text.toLowerCase().includes(w));
  check(after.pages === before.pages && !lost.length, `the old place closes up and nothing else is lost (${after.pages} page)`);
  const handle = await box('[data-testid="name-handle"]');
  check(!!handle && Math.abs(handle[0] - p.x) < 2 && Math.abs(handle[1] - p.y) < 2, "the handle is where the program says");
  // ---- arrow keys
  await page.evaluate(() => document.activeElement?.blur?.());
  for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.down("Shift");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.up("Shift");
  await sleep(900);
  await settled();
  const p2 = await place("name");
  check(p2 && p2.x === p.x + 2 && p2.y === p.y - 10, `arrow keys: (${p.x}, ${p.y}) → (${p2?.x}, ${p2?.y})`);
  check(/x \d+ · y \d+ pt/.test(await page.$eval('[data-testid="pos-readout"]', (e) => e.textContent)), "the panel shows the position in points");

  // ---- onto the text: refused, back to the earlier place, with a note
  const nb2 = await box('[data-testid="name-handle"]');
  const exp = after.items.find((i) => /Customer Service Intern/i.test(i.s));
  await dragBy('[data-testid="name-handle"]', exp.x - nb2[0], exp.y - 10 - nb2[1]);
  await settled();
  await settled();
  const p3 = await place("name");
  const note = await page.$eval('[data-testid="place-refused"]', (e) => e.textContent).catch(() => "");
  check(p3 && p3.x === p2.x && p3.y === p2.y && /would cover text/.test(note), `onto the text: refused and back at (${p3?.x}, ${p3?.y}) — "${note.slice(0, 60)}…"`);
  // ---- Free design: allowed
  await page.click('[data-testid="name-handle"]', { offset: { x: 5, y: 5 } }).catch(() => {});
  await page.click('[data-testid="place-free"]');
  await sleep(500);
  await settled();
  const nb3 = await box('[data-testid="name-handle"]');
  await dragBy('[data-testid="name-handle"]', exp.x - nb3[0], exp.y - 10 - nb3[1]);
  await settled();
  await settled();
  const p4 = await place("name");
  check(p4 && p4.loose && Math.abs(p4.y - (exp.y - 10)) <= 6 && !(await page.$('[data-testid="place-refused"]')), `with Free design it may cover text: Place("name", ${p4?.x}, ${p4?.y}, true)`);
  // ---- back to the template's place
  await page.click('[data-testid="name-handle"]', { offset: { x: 5, y: 5 } }).catch(() => {});
  await page.click('[data-testid="place-reset"]');
  await settled();
  check(!(await place("name")), "'Back to the template's place' removes it from the program");

  // ---- the photo
  const pb2 = await box('[data-testid="photo-handle"]');
  await dragBy('[data-testid="photo-handle"]', 480 - pb2[0], 700 - pb2[1]);
  await settled();
  await settled();
  const ph = await place("photo");
  const phb = await box('[data-testid="photo-handle"]');
  check(!!ph && Math.abs(ph.x - 480) <= 4 && Math.abs(ph.y - 700) <= 4 && phb && Math.abs(phb[0] - ph.x) < 2 && Math.abs(phb[1] - ph.y) < 2, `the photo is placed: Place("photo", ${ph?.x}, ${ph?.y}), its handle follows`);

  // ---- Change with AI: "move the name to the bottom left" (mock AI); only that is applied
  await load("boldname");
  await page.type('[data-testid="ai-edit-input"]', "move the name to the bottom left");
  await page.click('[data-testid="ai-edit-go"]');
  await page.waitForSelector('[data-testid="ai-edit-pending"]', { timeout: 30000 });
  const lines = await page.$$eval('[data-testid="ai-edit-summary"] li', (l) => l.map((x) => x.textContent));
  check(lines.length === 1 && /The name block moves to the bottom left/.test(lines[0]), `Change with AI understands it: ${JSON.stringify(lines)}`);
  await page.click('[data-testid="ai-edit-use"]');
  await settled();
  await settled();
  const pa = await place("name");
  const refusedAi = await page.$('[data-testid="place-refused"]');
  check((pa && pa.x === 40 && pa.y === 720 && !refusedAi) || (!pa && !!refusedAi), `applied: ${pa ? `Place("name", ${pa.x}, ${pa.y})` : "refused because it would cover text (back to its place)"}`);
  // a font command for the name does not move it
  await page.$eval('[data-testid="ai-edit-input"]', (e) => (e.value = ""));
  await page.type('[data-testid="ai-edit-input"]', "name in Noto Serif");
  await page.click('[data-testid="ai-edit-go"]');
  await page.waitForSelector('[data-testid="ai-edit-pending"]', { timeout: 30000 });
  const l2 = await page.$$eval('[data-testid="ai-edit-summary"] li', (l) => l.map((x) => x.textContent));
  check(l2.length === 1 && /Name font: Noto Serif/.test(l2[0]), `"name in Noto Serif" only changes the font: ${JSON.stringify(l2)}`);
  await page.click('[data-testid="ai-edit-cancel"]');

  // ---- the other layouts that allow it: placed (and drawn there) or refused with a note, never broken
  for (const tpl of ["grid", "highlight", "swissclean", "accentgrid", "sideprofile"]) {
    await load(tpl);
    const n0 = await box('[data-testid="name-handle"]');
    const photoOk = !!(await box('[data-testid="photo-handle"]'));
    if (!n0) {
      check(false, `${tpl}: the name block has a handle`);
      continue;
    }
    await dragBy('[data-testid="name-handle"]', 42 - n0[0], 790 - n0[3] - n0[1]);
    await settled();
    await settled();
    const pl = await place("name");
    const refusedNow = await page.$('[data-testid="place-refused"]');
    const doc = await pdf();
    const words = profileWords.filter((w) => !doc.text.toUpperCase().includes(w));
    if (pl) {
      const it = doc.items.find((i) => /RINA|Rina/.test(i.s));
      check(!refusedNow && !!it && Math.abs(it.y - pl.y) < 140 && !words.length && doc.pages === 1, `${tpl}: name placed at (${pl.x}, ${pl.y}), the PDF draws it there, nothing lost${photoOk ? "; the photo has a handle too" : ""}`);
    } else check(!!refusedNow && !words.length, `${tpl}: the bottom-left spot has text: refused with a note, nothing lost`);
  }

  // ---- layouts that cannot; ATS
  await page.click('[data-template="sidebar"]');
  await settled();
  check(!(await page.$('[data-testid="name-handle"]')) && /dark side panel/.test(await page.$eval('[data-testid="place-why"]', (e) => e.textContent).catch(() => "")), "sidebar: no name / photo handles, with the reason");
  await page.click('[data-template="classic"]');
  await sleep(2000);
  check(!(await page.$('[data-testid="name-handle"]')) && !(await page.$('[data-testid="page-editor"]')), "ATS: no page editor at all");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/extras-place-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
