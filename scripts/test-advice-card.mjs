// Design → template advice card at laptop widths (1280, 1366, 1440): the reason text must get a
// wide column (not a thin strip) and stay at most 3 lines. Needs a server with AI_MOCK=ok.
// Usage: node scripts/test-advice-card.mjs <outdir>
import { launch } from "./browser.mjs";
import { BASE, seedUser } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const { page, close } = await launch();
let fails = 0;
const check = (label, ok, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};
try {
  await page.setViewport({ width: 1440, height: 1000 });
  await seedUser(page, "saved-jobs");
  for (const width of [1280, 1366, 1440]) {
    await page.setViewport({ width, height: 900 });
    await page.goto(`${BASE}/design`, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-component="TemplateAdvice"] [data-pick]', { timeout: 120000 });
    const m = await page.$$eval('[data-component="TemplateAdvice"] [data-pick]', (rows) =>
      rows.map((r) => {
        const text = r.querySelector("[data-reason]");
        const cs = getComputedStyle(text);
        const lines = Math.round(text.getBoundingClientRect().height / parseFloat(cs.lineHeight));
        return { id: r.dataset.pick, textW: Math.round(text.getBoundingClientRect().width), rowW: Math.round(r.getBoundingClientRect().width), lines, name: r.querySelector("[data-name]")?.textContent };
      }),
    );
    for (const r of m) check(`${width}px ${r.id}: reason column wide, ≤3 lines`, r.textW >= 180 && r.lines <= 3, `text ${r.textW}px of row ${r.rowW}px, ${r.lines} lines, name "${r.name}"`);
    const card = await page.$('[data-component="TemplateAdvice"]');
    await card.screenshot({ path: `${out}/advice-${width}.png` });
  }
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
