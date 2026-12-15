import { launch, BASE, sleep, clickText } from "./browser.mjs";
import { seedState } from "./seed.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch();
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState());
  await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
  console.log("placeholder banner:", await page.$eval('[data-testid="placeholder-count"]', (e) => e.textContent));
  // select the first experience bullet
  await page.evaluate(() => [...document.querySelectorAll(".sentence")].find((e) => e.textContent.includes("40 nasabah per hari di meja")).click());
  await page.waitForSelector('[data-testid="sentence-editor"]');
  const t0 = Date.now();
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="sentence-editor"] button')].find((b) => b.textContent.trim() === "Minta saran AI").click());
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="rewrite-option"]').length >= 3 && !document.querySelector('[data-testid="sentence-editor"] .btn-accent[disabled]'), { timeout: 60000 });
  console.log("3 options in", Date.now() - t0, "ms");
  const options = await page.$$eval('[data-testid="rewrite-option"]', (els) => els.map((e) => ({ kind: e.querySelector(".badge").textContent, text: e.querySelector("div[style*='line-height']").textContent, flags: [...e.querySelectorAll("mark.honesty")].map((m) => m.textContent) })));
  console.log(JSON.stringify(options, null, 1));
  await page.screenshot({ path: `${out}/f3-edit.png`, fullPage: false });
  // apply the "shorter" option
  const chosen = options.find((o) => o.kind === "Persingkat") ?? options[0];
  await page.evaluate((txt) => { const card = [...document.querySelectorAll('[data-testid="rewrite-option"]')].find((e) => e.textContent.includes(txt)); [...card.querySelectorAll("button")].find((b) => b.textContent.trim() === "Pakai").click(); }, chosen.text);
  await sleep(200);
  const asked = await page.evaluate(() => { const pop = document.querySelector('[data-testid="rewrite-option"] .confirm-pop'); if (!pop) return null; const q = pop.textContent; [...pop.querySelectorAll("button")].find((b) => /Ya, benar/.test(b.textContent)).click(); return q; });
  console.log("confirm before use:", asked ?? "not needed (no highlights)");
  await sleep(400);
  const cv1 = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv);
  console.log("bullet now:", JSON.stringify(cv1.experiences[0].bullets[0]), "| matches chosen:", cv1.experiences[0].bullets[0] === chosen.text.trim());
  // manual edit of the placeholder bullet
  await page.evaluate(() => [...document.querySelectorAll(".sentence")].find((e) => e.textContent.includes("[persentase]")).click());
  await sleep(200);
  await page.evaluate(() => { const ta = document.querySelector('[data-testid="sentence-editor"] textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set; set.call(ta, "Membantu nasabah membuka rekening dan menjawab pertanyaan produk tabungan."); ta.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickText(page, "Simpan", '[data-testid="sentence-editor"] button'); await sleep(300);
  // move "education" above "experience"
  await page.evaluate(() => document.querySelector('[data-section="education"] button[aria-label="Naikkan bagian"]').click());
  await sleep(300);
  const cv2 = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
  console.log("bullet 2:", cv2.cv.experiences[0].bullets[1], "| userTexts:", cv2.userTexts.length, "| order:", cv2.cv.order.join(","));
  console.log("banner now:", await page.$eval('[data-testid="placeholder-count"]', (e) => e.textContent).catch(() => "none"));
} finally {
  console.log("console errors:", logs.slice(0, 6));
  await close();
}
