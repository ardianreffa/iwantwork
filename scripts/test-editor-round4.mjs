// Round 4 (AI_MOCK server): the canvas never holds a QR or shapes; shapes stay inside the page;
// selection outline only on hover / selected; the opacity slider shows its limit; the preview column
// is sticky at 1280-1440 px; "Change with AI" changes only what was asked.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-editor-round4.mjs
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
async function load(template = "boldname") {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template });
  seed.state.profile.links = { behance: "behance.net/rina-example" };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
}
// dark pixels of the canvas inside a screen rectangle
const darkIn = (r) =>
  page.evaluate((r) => {
    const c = document.querySelector('[data-testid="editor-canvas"]');
    const cr = c.getBoundingClientRect();
    const sx = c.width / cr.width;
    const d = c.getContext("2d", { willReadFrequently: true }).getImageData(Math.max(0, Math.round((r.x - cr.left) * sx)), Math.max(0, Math.round((r.y - cr.top) * sx)), Math.max(1, Math.round(r.w * sx)), Math.max(1, Math.round(r.h * sx))).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && d[i] < 110 && d[i + 1] < 110 && d[i + 2] < 110) n++;
    return n;
  }, r);
async function drag(sel, dx, dy) {
  const b = await rect(sel);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + dx, b.y + b.h / 2 + dy, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
}

try {
  await load();
  // ---- no QR in the canvas, at any time
  const q = await rect('[data-testid="qr-vis"]');
  const code0 = { x: q.x, y: q.y + 14, w: q.w, h: q.h - 14 };
  check((await darkIn(code0)) === 0, "the canvas holds no QR code at the template place (only the HTML copy shows it)");
  const k = await page.$eval(".page-editor-stage", (e) => Number(e.dataset.scale));
  // move it; sample the old and the new place all through the redraw
  await drag('[data-testid="qr-handle"]', -250, -150);
  let worst = 0;
  const t0 = Date.now();
  const q2 = await rect('[data-testid="qr-vis"]');
  const newCode = { x: q2.x, y: q2.y + 14, w: q2.w, h: q2.h - 14 };
  while (Date.now() - t0 < 5000) {
    worst = Math.max(worst, await darkIn(newCode));
    await sleep(40);
  }
  check(worst === 0, `during and after the redraw the canvas never shows the QR at its new place (max dark pixels ${worst})`);
  await settled();
  const dup = await page.$$eval('[data-testid="qr-vis"]', (e) => e.length);
  check(dup === 1, "one QR code on the page");

  // ---- shapes stay inside the page
  await page.click('[data-testid="add-band"]');
  await settled();
  const sv = '[data-testid="shape-vis-0"]';
  const stage = await rect(".page-editor-stage");
  await drag('[data-testid="shape-0"]', 220, 0);
  let b = await rect(sv);
  check(b.x >= stage.x - 0.5 && b.x + b.w <= stage.x + stage.w + 0.5, `dragging a full-width band right: it stays inside the page (${(b.x - stage.x).toFixed(1)} … ${(b.x + b.w - stage.x - stage.w).toFixed(1)} px beyond the edges)`);
  await settled();
  const m = /FreeShape\("band", ([-\d.]+), ([-\d.]+), ([\d.]+), ([\d.]+)/.exec(await code());
  check(!!m && +m[1] >= 0 && +m[1] + +m[3] <= 595.29 && +m[2] + +m[4] <= 841.9, `the program keeps it inside: ${m?.slice(1, 5).join(", ")}`);
  await page.click('[data-testid="add-circle"]');
  await settled();
  await page.click('[data-testid="shape-1"]');
  const sb = await rect('[data-testid="shape-1-size"]');
  await page.mouse.move(sb.x + sb.w / 2, sb.y + sb.h / 2);
  await page.keyboard.down("Alt"); // Alt: no guide lines, the plain drag is measured
  await page.mouse.down();
  await page.mouse.move(sb.x + 600, sb.y + 1500, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const c1 = await rect('[data-testid="shape-vis-1"]');
  const st2 = await rect(".page-editor-stage");
  check(c1.x + c1.w <= st2.x + st2.w + 0.5 && c1.y + c1.h <= st2.y + st2.h + 0.5, "resizing a shape past the page edge is stopped at the edge");
  await settled();

  // ---- outlines only on hover / selected
  const bc = (sel) => page.$eval(sel, (e) => getComputedStyle(e).borderTopColor);
  await page.mouse.move(2, 2);
  await page.click('[data-testid="shape-0"]');
  await page.mouse.move(2, 2);
  const sel = await bc('[data-testid="shape-0"]');
  const unsel = await bc('[data-testid="shape-1"]');
  check(unsel === "rgba(0, 0, 0, 0)" && sel !== "rgba(0, 0, 0, 0)", `an unselected shape has no outline (${unsel}); the selected one has (${sel})`);
  await page.click('[data-testid="shape-1"]');
  await page.mouse.move(2, 2);
  await page.$eval('[data-testid="shape-0"]', (e) => e.scrollIntoView({ block: "center" }));
  await sleep(200);
  const hb = await rect('[data-testid="shape-0"]');
  await page.mouse.move(hb.x + 6, hb.y + hb.h / 2);
  await sleep(150);
  console.log("   hover target:", await page.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e?.dataset?.testid || e?.className || e?.tagName; }, hb.x + 6, hb.y + hb.h / 2), JSON.stringify(hb));
  check((await bc('[data-testid="shape-0"]')) !== "rgba(0, 0, 0, 0)", "hovering a shape shows its outline");

  // ---- the opacity slider shows its limit
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="qr-handle"]', { timeout: 30000 });
  await settled();
  await page.click('[data-testid="shape-1"]');
  await drag('[data-testid="shape-1"]', -300, 380); // onto the text
  await settled();
  await page.click('[data-testid="shape-1"]');
  const cap = await page.$eval('[data-testid="shape-opacity"]', (e) => +e.dataset.cap);
  const note = await page.$eval('[data-testid="opacity-cap-note"]', (e) => e.textContent).catch(() => "");
  check(cap < 100 && new RegExp(`Max ${cap}% for this colour`).test(note) && /Move it into the margin/.test(note) && !!(await page.$('[data-testid="opacity-blocked"]')), `over text the slider is limited to ${cap}% with a note and a greyed part: "${note}"`);
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="shape-opacity"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "100");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(700);
  const shown = await page.$eval('[data-testid="shape-panel"] .mono', (e) => e.textContent);
  check(shown === `${cap}%`, `asking for 100% does not jump back later: it stays at the limit (${shown})`);
  await settled();
  // into the margin: free up to 100%
  await page.click('[data-testid="shape-0"]'); // the ribbon in the top margin
  const cap2 = await page.$eval('[data-testid="shape-opacity"]', (e) => +e.dataset.cap);
  check(cap2 === 100 && !(await page.$('[data-testid="opacity-blocked"]')), `in the margin the slider is free up to ${cap2}%`);

  // ---- the preview column is sticky (1280 and 1440 px)
  for (const [w, h] of [[1440, 900], [1280, 800]]) {
    await page.setViewport({ width: w, height: h });
    await sleep(500);
    await page.$eval('[data-testid="left-column"]', (e) => (e.scrollTop = 1500));
    await sleep(300);
    const col = await rect(".split-design > .sticky");
    const left = await page.$eval('[data-testid="left-column"]', (e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
    check(col.y >= 0 && col.y + col.h <= h, `${w}px: the preview column stays in view after scrolling (top ${col.y.toFixed(0)}, height ${col.h.toFixed(0)} ≤ ${h})`);
    check(left.sh > left.ch, `${w}px: the left panel scrolls by itself (${left.sh} > ${left.ch})`);
  }
  await page.setViewport({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));

  // ---- Change with AI: only what was asked
  await load();
  const before = await code();
  await page.$eval('[data-testid="ai-edit-input"]', (e) => e.scrollIntoView());
  await page.type('[data-testid="ai-edit-input"]', "add a green circle at the top left !!extras");
  await page.click('[data-testid="ai-edit-go"]');
  await page.waitForSelector('[data-testid="ai-edit-pending"]', { timeout: 30000 });
  const lines = await page.$$eval('[data-testid="ai-edit-summary"] li', (l) => l.map((x) => x.textContent));
  const sugg = await page.$$eval('[data-testid="ai-edit-suggested"] li', (l) => l.map((x) => x.textContent));
  console.log("   applied:", JSON.stringify(lines), "\n   suggested:", JSON.stringify(sugg));
  check(lines.length === 1 && /Added a circle at the top left/.test(lines[0]), "the summary has only the circle");
  check(sugg.length >= 2 && sugg.some((x) => /ribbon/i.test(x)), "what the AI also wrote is listed apart as a suggestion (not applied)");
  const proposed = await page.$eval('[data-testid="ai-edit-code"]', (e) => e.textContent);
  check(/FreeShape\("circle"/.test(proposed) && !/FreeShape\("band"/.test(proposed) && !/TextStyle/.test(proposed), "the proposed program has the circle and nothing else new");
  await page.click('[data-testid="ai-edit-use"]');
  await settled();
  const after = await code();
  const strip = (s) => s.split("\n").filter((l) => !/^card = |FreeShape\("circle"/.test(l)).join("\n");
  check(strip(after) === strip(before) && (after.match(/FreeShape\(/g) ?? []).length === 1, "after Use every other line of the program is identical");
  // the preview is in view right after Use
  const col = await rect(".split-design > .sticky");
  check(col.y >= 0 && col.y + 200 < 900, "the preview is visible right after Use (no scrolling needed)");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/editor-round4-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
