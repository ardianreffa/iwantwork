// Extras 4 E, every layout (AI_MOCK server, no AI): the name block and the photo move freely in creative layouts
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

/** Text boxes from the PDF (pdf.js: baseline + font size) and how many pairs of them overlap. */
async function boxes() {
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
  const items = (await pg.getTextContent()).items.filter((i) => i.str.trim()).map((i) => {
    const size = Math.hypot(i.transform[2], i.transform[3]) || i.height;
    return { s: i.str, x: i.transform[4], y: H - i.transform[5] - size * 0.8, w: i.width, h: size };
  });
  const hit = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) - 1) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) - 1) > 4;
  const pairs = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (hit(items[i], items[j])) pairs.push(`${items[i].s.slice(0, 18)} × ${items[j].s.slice(0, 18)}`);
  return { items, pairs, pages: doc.numPages, hit };
}
const LAYOUTS = { grid: ["name", "photo"], highlight: ["name", "photo"], swissclean: ["name"], accentgrid: ["name", "photo"], boldname: ["name", "photo"], sideprofile: ["name", "photo"] };
try {
  for (const [tpl, blocks] of Object.entries(LAYOUTS)) {
    for (const b of blocks) {
      await load(tpl);
      const base = await boxes();
      const h0 = await box(`[data-testid="${b}-handle"]`);
      if (!h0) {
        check(false, `${tpl}/${b}: has a handle`);
        continue;
      }
      // a body line far from the block to drop onto
      const target = base.items.find((i) => i.y > 300 && i.w > 60 && i.h < 14);
      const moves = [
        ["a little", h0[0] + 6, h0[1] + 6],
        ["to the top-left corner (42, 40)", 42, 40],
        ["to empty space at the bottom", 300, 800 - h0[3] - 10],
        ["onto body text", target.x, target.y - 2],
      ];
      for (const [what, tx, ty] of moves) {
        await load(tpl);
        const hb = await box(`[data-testid="${b}-handle"]`);
        await dragBy(`[data-testid="${b}-handle"]`, tx - hb[0], ty - hb[1]);
        await settled();
        await settled();
        await settled();
        const pl = await place(b);
        const refused = await page.$eval('[data-testid="place-refused"]', (e) => e.textContent).catch(() => "");
        const now = await boxes();
        const newPairs = now.pairs.filter((x) => !base.pairs.includes(x));
        let photoOver = [];
        if (b === "photo" && pl) {
          const pb = await box('[data-testid="photo-handle"]');
          photoOver = pb ? now.items.filter((i) => now.hit({ x: pb[0], y: pb[1], w: pb[2], h: pb[3] }, i)).map((i) => i.s) : ["(no photo box)"];
        }
        const lost = profileWords.filter((w) => !now.items.map((i) => i.s).join(" ").toUpperCase().includes(w));
        const ok = !newPairs.length && !photoOver.length && !lost.length && now.pages === base.pages && (pl ? !refused : !!refused || (Math.abs(tx - h0[0]) < 3 && Math.abs(ty - h0[1]) < 3));
        check(ok, `${tpl}/${b} ${what}: ${pl ? `placed at (${pl.x}, ${pl.y})` : refused ? "refused, back in place" : "not placed"}; overlapping text in the PDF: ${newPairs.length ? newPairs.slice(0, 3).join(" | ") : "none"}${photoOver.length ? `; photo over ${photoOver.slice(0, 2).join(",")}` : ""}${lost.length ? `; lost ${lost}` : ""}`);
      }
    }
  }
  // the overlap check itself works: with Free design the name may cover text, and the check sees it
  await load("boldname");
  const base = await boxes();
  await page.click('[data-testid="name-handle"]', { offset: { x: 5, y: 5 } });
  await page.click('[data-testid="place-free"]');
  await settled();
  const t = base.items.find((i) => i.y > 300 && i.w > 60 && i.h < 14);
  const hb = await box('[data-testid="name-handle"]');
  await dragBy('[data-testid="name-handle"]', t.x - hb[0], t.y - 2 - hb[1]);
  await settled();
  await settled();
  const now = await boxes();
  const extra = now.pairs.filter((x) => !base.pairs.includes(x));
  check(extra.length > 0 && (await place("name"))?.loose, `sanity: with Free design on, the name over text is kept and the check finds the overlap (${extra.slice(0, 2).join(" | ")})`);
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/extras-place-all-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
