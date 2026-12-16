import { launch, BASE, sleep, clickText } from "./browser.mjs";
import { seedState } from "./seed.mjs";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const out = process.argv[2];
const dl = path.join(out, "downloads"); fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
const { page, browser, logs, close } = await launch({ width: 1440, height: 1000 });
try {
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  // 1) CV with placeholders -> blocked
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState());
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="export-todo"]');
  const items = await page.$$eval('[data-testid="export-todo"] li', (els) => els.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
  const disabled = await page.$eval('[data-testid="export-todo"] [data-testid="export-anyway"]', (b) => b.disabled);
  console.log("blocked list:", items, "| download disabled:", disabled);
  await page.screenshot({ path: `${out}/f5-blocked.png` });
  // "Perbaiki" link opens the sentence in the editor
  const href = await page.$eval('[data-testid="export-todo"] li:last-child a', (a) => a.getAttribute("href"));
  await page.goto(BASE + href, { waitUntil: "networkidle0" }); await sleep(400);
  console.log("fix link:", href, "-> selected:", await page.$eval(".sentence.selected", (e) => e.textContent).catch(() => "none"));
  // 2) fill placeholders -> ready -> download
  const s = seedState();
  s.state.cv.experiences[0].period = "Jan - Mar 2023";
  s.state.cv.experiences[0].bullets[1] = "Membantu nasabah membuka rekening tabungan.";
  await page.evaluate((st) => localStorage.setItem("iwantwork-data", JSON.stringify(st)), s);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="export-ready"]');
  await clickText(page, "Unduh PDF", '[data-testid="export-ready"] button');
  let file;
  for (let i = 0; i < 40 && !file; i++) { await sleep(250); file = fs.readdirSync(dl).find((f) => f.endsWith(".pdf")); }
  console.log("downloaded:", file);
  const buf = fs.readFileSync(path.join(dl, file));
  const pdf = await getDocument({ data: new Uint8Array(buf) }).promise;
  const p1 = await pdf.getPage(1);
  const text = (await p1.getTextContent()).items.map((i) => i.str).join(" ").replace(/\s+/g, " ");
  console.log("PDF header:", buf.subarray(0, 8).toString(), "| pages:", pdf.numPages, "| text chars:", text.length);
  console.log("text sample:", text.slice(0, 220));
  console.log("no placeholders left in PDF:", !/\[[^\]]+\]/.test(text));
  // 3) select & copy in Chrome's own renderer: open the PDF's text via the page and select it
  await page.goto("file://" + path.join(dl, file)); await sleep(1500);
  await page.screenshot({ path: `${out}/f5-pdf-in-chrome.png` });
} finally {
  console.log("console errors:", logs.slice(0, 6));
  await close();
}
