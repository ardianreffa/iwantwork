// Design editor on the page: shapes and the QR code are HTML over / under the canvas, so moving is
// instant and leaves no "shadow" (the PDF canvas is drawn WITHOUT them and is redrawn only after
// the drop). Also: every kind of shape can be added in every creative template. (AI_MOCK server)
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-instant.mjs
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
const busy = () => page.$eval('[data-testid="pdf-preview-box"]', (e) => e.dataset.busy).catch(() => "?");
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(900);
}
const rect = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const canvasHash = () =>
  page.$eval('[data-testid="editor-canvas"]', (c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 97) h = (Math.imul(h, 31) + d[i]) | 0;
    return `${c.width}x${c.height}:${h}`;
  });
// the canvas picture once it has stopped changing (pdf.js draws a moment after the PDF is ready)
async function stableHash() {
  let prev = await canvasHash();
  for (let i = 0; i < 20; i++) {
    await sleep(700);
    const now = await canvasHash();
    if (now === prev) return now;
    prev = now;
  }
  return prev;
}
async function load(template, aiProgram) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  if (aiProgram) seed.state.aiStyle = { program: aiProgram, wish: "x", at: new Date().toISOString(), from: template };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="editor-canvas"]');
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
}

try {
  await load("boldname");
  const k = await page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));

  // ---- the add buttons carry an icon of their shape (one size) and a tooltip with the name
  const btns = await page.$$eval('[data-testid^="add-"]', (els) => els.map((e) => ({ id: e.dataset.testid, title: e.title, icon: e.querySelector("svg")?.dataset.icon, w: e.querySelector("svg")?.getBoundingClientRect().width, h: e.querySelector("svg")?.getBoundingClientRect().height })));
  check(btns.length === 5 && btns.every((b) => b.icon === b.id.slice(4) && b.w === 16 && b.h === 16 && b.title.length > 2), `Add a shape: ${btns.map((b) => `${b.icon}:${b.title}`).join(", ")} (all icons 16 px)`);

  // ---- the canvas has no shapes and no QR; the paper is transparent; the shapes lie UNDER it
  await page.click('[data-testid="add-circle"]'); // the first edit writes the program (template → its checked style)
  await settled();
  const bare0 = await stableHash();
  await page.click('[data-testid="add-dot-grid"]');
  await settled();
  check((await stableHash()) === bare0, "adding a shape does not change the canvas (the shape is HTML, not painted into the PDF picture)");
  await page.click('[data-testid="shape-1"]');
  await page.click('[data-testid="shape-delete"]');
  await settled();
  const order = await page.evaluate(() => {
    const stage = document.querySelector(".page-editor-stage");
    const kids = [...stage.children];
    return { layer: kids.indexOf(stage.querySelector('[data-testid="shape-layer"]')), canvas: kids.indexOf(stage.querySelector("canvas")), handle: kids.findIndex((e) => e.querySelector?.('[data-testid="shape-0"]') || e.dataset?.testid === "shape-0") };
  });
  check(order.layer >= 0 && order.layer < order.canvas, "the shape layer is under the canvas (as in the PDF: shapes first, text on top)");
  const alpha = await page.$eval('[data-testid="editor-canvas"]', (c) => c.getContext("2d").getImageData(2, 2, 1, 1).data[3]);
  check(alpha === 0, "the paper corner of the canvas is transparent (alpha 0)");
  check(!!(await page.$('[data-testid="qr-vis"]')), "the QR code is drawn as HTML too");

  // ---- drag a shape: the HTML moves with the pointer, with no PDF work at all
  const hash1 = await stableHash();
  const v0 = await rect('[data-testid="shape-vis-0"]');
  const h0 = await rect('[data-testid="shape-0"]');
  await page.mouse.move(h0.x + h0.w / 2, h0.y + h0.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  let lastErr = 0;
  const seen = [];
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(h0.x + h0.w / 2 - 25 * i, h0.y + h0.h / 2 + 30 * i);
    await sleep(40); // well under a frame budget for a PDF; a redraw would take ~1 s
    const v = await rect('[data-testid="shape-vis-0"]');
    seen.push(v);
    lastErr = Math.max(lastErr, Math.abs(v.x - (v0.x - 25 * i)) + Math.abs(v.y - (v0.y + 30 * i)));
  }
  check(lastErr < 1.5, `during the drag the HTML shape follows the pointer within ${lastErr.toFixed(2)} px at every step`);
  check((await busy()) === "0" && !(await page.$('[data-testid="pdf-updating"]')), "while dragging, no PDF is being made (no 'Updating preview')");
  check((await canvasHash()) === hash1, "while dragging, the canvas is untouched (no shadow, no flicker)");
  const hmid = await rect('[data-testid="shape-0"]');
  check(Math.abs(hmid.x - (h0.x - 150)) < 1.5 && Math.abs(hmid.y - (h0.y + 180)) < 1.5, "the handle moves with it");
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const vEnd = await rect('[data-testid="shape-vis-0"]');
  const prog = await code();
  const m = /FreeShape\("circle", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+)/.exec(prog);
  check(Math.abs(vEnd.x - seen[5].x) < 4 * k + 1 && Math.abs(vEnd.y - seen[5].y) < 4 * k + 1, `after the drop it only snaps to the 4 pt grid (${(vEnd.x - seen[5].x).toFixed(1)}, ${(vEnd.y - seen[5].y).toFixed(1)} px)`);
  check(!!m && (await page.$eval('[data-testid="shape-vis-0"]', (e) => e.dataset.box)) === `${m[1]},${m[2]},${m[3]},${m[4]}`, "the HTML shape = the box in the program (the PDF draws that same box)");
  await settled();
  check((await stableHash()) === hash1, "after the PDF is redrawn the picture is the same (no shape in it)");

  // ---- resize: instant as well
  await page.click('[data-testid="shape-0"]');
  const s0 = await rect('[data-testid="shape-vis-0"]');
  const grip = await rect('[data-testid="shape-0-size"]');
  await page.mouse.move(grip.x + grip.w / 2, grip.y + grip.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.w / 2 + 40, grip.y + grip.h / 2 + 40, { steps: 4 });
  await sleep(40);
  const s1 = await rect('[data-testid="shape-vis-0"]');
  check(s1.w > s0.w + 30 && s1.h > s0.h + 30 && (await busy()) === "0", `resizing is instant too (${s0.w.toFixed(0)} → ${s1.w.toFixed(0)} px wide, still no PDF)`);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await settled();

  // ---- colour and opacity show at once
  await page.click('[data-testid="shape-0"]');
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="shape-color"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "#b3263e");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(60);
  const bg = await page.$eval('[data-testid="shape-vis-0"] > div', (e) => getComputedStyle(e).backgroundColor);
  check(bg === "rgb(179, 38, 62)", `a new colour shows at once on the page (${bg})`);
  await settled();

  // ---- the QR code: HTML follows the pointer, no PDF work
  const qr0 = await rect('[data-testid="qr-vis"]');
  const qh = await rect('[data-testid="qr-handle"]');
  await page.mouse.move(qh.x + qh.w / 2, qh.y + qh.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  await page.mouse.move(qh.x + qh.w / 2 - 80, qh.y + qh.h / 2 - 100, { steps: 6 });
  await sleep(40);
  const qr1 = await rect('[data-testid="qr-vis"]');
  check(Math.abs(qr1.x - (qr0.x - 80)) < 1.5 && Math.abs(qr1.y - (qr0.y - 100)) < 1.5 && (await busy()) === "0", `the QR code follows the pointer instantly (${(qr1.x - qr0.x).toFixed(1)}, ${(qr1.y - qr0.y).toFixed(1)} px), no PDF work`);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await settled();
  const qr2 = await rect('[data-testid="qr-vis"]');
  const qh2 = await rect('[data-testid="qr-handle"]');
  check(Math.abs(qr2.x - qh2.x) < 1.5 && Math.abs(qr2.y - qh2.y) < 1.5, "after the redraw the QR code and its handle still coincide");

  // ---- every kind of shape can be added, in every creative template
  const kinds = ["circle", "corner-block", "line", "band", "dot-grid"];
  for (const tpl of ["grid", "sidebar", "highlight", "minimal", "swissclean", "accentgrid", "boldname", "sideprofile"]) {
    await load(tpl);
    const counts = [];
    for (const kd of kinds) {
      await page.click(`[data-testid="add-${kd}"]`);
      counts.push(await page.$eval('[data-testid="shape-count"]', (e) => e.textContent));
    }
    const failed = await page.$('[data-testid="add-failed"]');
    await settled();
    const p = await code();
    const got = kinds.filter((kd) => p.includes(`FreeShape("${kd}"`));
    const vis = await page.$$eval('[data-testid^="shape-vis-"]', (els) => els.length);
    check(counts.join(" ") === "1/8 2/8 3/8 4/8 5/8" && got.length === 5 && !failed && vis === 5, `${tpl}: Circle, Block, Line, Ribbon and Dots all added → ${counts.join(" ")}; ${vis} shapes on the page`);
  }
  // an AI style that already has shapes and a band, then every kind again (and Ribbon twice)
  const withAi = ['root = Col([card])', 'card = StyleCard("bold", "#1f5fbf", layout, font, section, [s1, s2], band)', 'layout = Layout("boldname")', 'font = FontPair("serif")', 'section = SectionStyle("pill")', 'band = AccentBand("top", "thin")', 's1 = Shape("circle", "top-right", "soft", "m")', 's2 = Shape("dot-grid", "bottom", "soft", "s")'].join("\n");
  await load("boldname", withAi);
  const start = await page.$eval('[data-testid="shape-count"]', (e) => e.textContent);
  for (const kd of [...kinds, "band"]) await page.click(`[data-testid="add-${kd}"]`);
  const after = await page.$eval('[data-testid="shape-count"]', (e) => e.textContent);
  await settled();
  check(start === "2/8" && after === "8/8" && !(await page.$('[data-testid="add-failed"]')), `with an AI style (2 shapes + band): ${start} → ${after}, every kind added`);
  await page.screenshot({ path: ".test-build/editor-instant.png" });
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-instant-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
