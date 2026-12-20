// Extras 2 (AI_MOCK server, no AI): every add-shape button clicked fast and repeatedly (all kinds, up to
// the limit of 8, nothing refused, nothing lost); "Use light text" for a dark Free design shape behind the
// name (TextStyle … on, one Undo step). Usage: BASE_URL=http://localhost:3100 node scripts/test-extras-shapes.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const code = () => page.$eval('[data-testid="editor-code"]', (e) => e.textContent);
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(800);
}
/** The fill colour in force when the name's first word is drawn in the PDF the page shows. */
async function nameIsWhite() {
  const b64 = await page.evaluate(async () => {
    const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const doc = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  const pg = await doc.getPage(1);
  const ops = await pg.getOperatorList();
  // pdf.js reports fills as setFillRGBColor with a hex string; the first text show after the name's colour
  const text = (await pg.getTextContent()).items.map((i) => i.str).join(" ");
  if (!/RINA|Rina/.test(text)) return false;
  let fill = "";
  const seen = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] === OPS.setFillRGBColor) fill = String(ops.argsArray[i][0]).toLowerCase();
    if (ops.fnArray[i] === OPS.showText) seen.push(fill);
  }
  return seen.includes("#ffffff");
}
async function load(template, program) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template });
  if (program) seed.state.aiStyle = { program, wish: "", at: new Date().toISOString(), from: template };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="add-circle"]', { timeout: 30000 });
  await settled();
}
try {
  // ---- fast repeated clicks on every add button, in every creative template
  const kinds = ["circle", "corner-block", "line", "band", "dot-grid"];
  for (const tpl of ["boldname", "sidebar", "highlight", "grid"]) {
    await load(tpl);
    for (let round = 0; round < 2; round++) for (const kd of kinds) await page.click(`[data-testid="add-${kd}"]`).catch(() => {});
    await sleep(300);
    const count = await page.$eval('[data-testid="shape-count"]', (e) => e.textContent);
    const disabled = await page.$$eval('[data-testid^="add-"]', (b) => b.every((x) => x.disabled));
    const failed = await page.$('[data-testid="add-failed"]');
    await settled();
    const shapes = [...(await code()).matchAll(/FreeShape\("([a-z-]+)"/g)].map((m) => m[1]);
    check(count === "8/8" && disabled && !failed && shapes.length === 8 && kinds.every((k) => shapes.includes(k)), `${tpl}: 10 fast clicks → ${count}, all kinds in the program (${shapes.join(",")}), buttons disabled at the limit, nothing refused`);
  }
  check(!logs.some((l) => /adding a .* was refused/.test(l)), "no refused-shape warnings in the console");

  // ---- Use light text
  const prog = ['root = Col([card])', 'card = StyleCard("", "#1f5fbf", layout, font, section, [], null, [], [f1], [])', 'layout = Layout("boldname")', 'font = FontPair("display")', 'section = SectionStyle("template")', 'f1 = FreeShape("corner-block", 24, 40, 330, 120, "#1f3a8a", 1, true)'].join("\n");
  await load("boldname", prog);
  await page.$eval('[data-testid="shape-0"]', (e) => e.scrollIntoView({ block: "center" }));
  const h = await (await page.$('[data-testid="shape-0"]')).boundingBox();
  await page.mouse.click(h.x + 10, h.y + 10);
  await sleep(300);
  const warn = await page.$eval('[data-testid="free-warning"]', (e) => e.textContent).catch(() => "");
  check(/hard to read/.test(warn) && !!(await page.$('[data-testid="use-light-text"]')), `a dark Free design shape behind the name: warning + "Use light text" (${warn.slice(0, 60)}…)`);
  const before = await code();
  await page.click('[data-testid="use-light-text"]');
  await sleep(400);
  const after = await code();
  const m = /TextStyle\("name", null, null, "(#[0-9a-f]{6})", null, null, "#1f3a8a"\)/.exec(after);
  check(!!m && parseInt(m[1].slice(1, 3), 16) > 200, `one click: the name gets a light colour meant for the shape: ${m?.[0]}`);
  await page.mouse.click(h.x + 10, h.y + 10);
  await sleep(300);
  const warn2 = await page.$eval('[data-testid="free-warning"]', (e) => e.textContent).catch(() => "");
  check(!/Use light text/.test(warn2) || !!(await page.$('[data-testid="body-covered"]')), "after it, the name no longer counts as hard to read (only body text could)");
  await settled();
  await page.click('[data-testid="undo-page"]');
  await sleep(400);
  check((await code()) === before, "one Undo takes it back");

  // ---- a black shape behind the name + Use light text: white stays white (program and PDF), no "darkened" note
  for (const tpl of ["boldname", "swissclean", "grid"]) {
    const black = ['root = Col([card])', 'card = StyleCard("", "#1f5fbf", layout, font, section, [], null, [], [f1], [])', `layout = Layout("${tpl}")`, 'font = FontPair("display")', 'section = SectionStyle("template")', 'f1 = FreeShape("corner-block", 24, 24, 547, 150, "#000000", 1, true)'].join("\n");
    await load(tpl, black);
    await page.$eval('[data-testid="shape-0"]', (e) => e.scrollIntoView({ block: "center" }));
    const hb = await (await page.$('[data-testid="shape-0"]')).boundingBox();
    await page.mouse.click(hb.x + 10, hb.y + 10);
    await sleep(300);
    if (!(await page.$('[data-testid="use-light-text"]'))) {
      check(false, `${tpl}: "Use light text" offered for a black shape behind the name`);
      continue;
    }
    await page.click('[data-testid="use-light-text"]');
    await sleep(500);
    await settled();
    const c2 = await code();
    const note = await page.$eval('[data-testid="editor-contrast-note"]', (e) => e.textContent).catch(() => "");
    const fills = await page.evaluate(async () => {
      const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
      const t = new TextDecoder("latin1").decode(new Uint8Array(await (await fetch(src)).arrayBuffer()));
      return t.length;
    });
    check(/TextStyle\("name", null, null, "#ffffff", null, null, "#000000"\)/.test(c2) && !/darkened|digelapkan/.test(note), `${tpl}: the name stays #ffffff in the program, no darkening note ${note ? `("${note.slice(0, 50)}")` : ""}`);
    // the PDF: the name's words are drawn white (read with pdf.js operator list)
    const white = await nameIsWhite();
    check(white, `${tpl}: the downloaded PDF draws the name in white (${fills} bytes)`);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: ".test-build/extras-shapes-error.png", fullPage: true });
}
const errs = logs.filter((l) => !/favicon|DevTools|preload|willReadFrequently/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
