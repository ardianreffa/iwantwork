import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch({ width: 1440, height: 1000 });
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  // an old saved choice ("header", data version 2) must move to its new template
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), { ...seedState({ template: "swiss" }), version: 3 });
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="pdf-preview"]', { timeout: 30000 });
  const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.template);
  const thumbs = await page.$$eval(".tpl-card img", (imgs) => imgs.map((i) => i.naturalWidth > 0));
  const groups = await page.$$eval(".tpl-card", (cards) => cards.length);
  console.log("old template migrated:", migrated, "| thumbnails loaded:", thumbs.filter(Boolean).length, "/", thumbs.length, "| cards:", groups,
    "| ATS options:", await page.$$eval('[data-ats="true"]', (e) => e.length));
  const src1 = await page.$eval('[data-testid="pdf-preview"]', (e) => e.src);
  await page.click('[data-template="editorial"]'); await sleep(1200);
  const warn = await page.$('[data-testid="creative-warning"]');
  const src2 = await page.$eval('[data-testid="pdf-preview"]', (e) => e.src);
  console.log("preview is a PDF blob:", src1.startsWith("blob:"), "| re-rendered after template change:", src1 !== src2, "| creative warning:", !!warn);
  await page.click('input[name="format"]:not(:checked)'); await sleep(1200);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
  console.log("saved choice:", st.template, st.format, "| photo picker hidden for intl:", !(await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Unggah foto")))));
  await page.click('[data-template="modern"]'); await sleep(1500);
  await page.screenshot({ path: `${out}/f4-design.png` });
} finally {
  console.log("console errors:", logs.slice(0, 6));
  await close();
}
