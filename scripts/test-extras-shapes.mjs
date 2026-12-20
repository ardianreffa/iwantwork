// Extras 2 (AI_MOCK server, no AI): every add-shape button clicked fast and repeatedly (all kinds, up to
// the limit of 8, nothing refused, nothing lost); "Use light text" for a dark Free design shape behind the
// name (TextStyle … on, one Undo step). Usage: BASE_URL=http://localhost:3100 node scripts/test-extras-shapes.mjs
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
async function settled() {
  await sleep(500);
  await page.waitForFunction(() => document.querySelector('[data-testid="pdf-preview-box"]')?.dataset.busy === "0", { timeout: 40000, polling: 200 });
  await sleep(800);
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
