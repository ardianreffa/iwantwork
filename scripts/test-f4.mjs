import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch({ width: 1440, height: 1000 });
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState());
  await page.goto(BASE + "/desain", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="pdf-preview"]', { timeout: 30000 });
  const src1 = await page.$eval('[data-testid="pdf-preview"]', (e) => e.src);
  await page.click('[data-template="creative"]'); await sleep(1200);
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
