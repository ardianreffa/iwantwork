import { launch, BASE, sleep, clickText } from "./browser.mjs";
import { seedState } from "./seed.mjs";
import fs from "node:fs";
import path from "node:path";
const out = process.argv[2];
const dl = path.join(out, "backup-dl"); fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
const { page, logs, close } = await launch();
try {
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState());
  await page.reload({ waitUntil: "networkidle0" });
  page.on("dialog", (d) => d.accept());
  await clickText(page, "Unduh cadangan data");
  let file; for (let i = 0; i < 20 && !file; i++) { await sleep(200); file = fs.readdirSync(dl).find((f) => f.endsWith(".json")); }
  const backup = JSON.parse(fs.readFileSync(path.join(dl, file), "utf8"));
  console.log("backup file:", file, "| keys:", Object.keys(backup.data), "| has CV:", !!backup.data["iwantwork-data"].state.cv);
  // wipe, then restore
  await clickText(page, "Hapus semua data saya"); await sleep(400);
  console.log("after wipe has CV:", await page.evaluate(() => !!JSON.parse(localStorage.getItem("iwantwork-data") || "{}").state?.cv));
  const input = await page.$('[data-testid="backup-input"]');
  await input.uploadFile(path.join(dl, file));
  await sleep(2000);
  console.log("after restore has CV:", await page.evaluate(() => !!JSON.parse(localStorage.getItem("iwantwork-data") || "{}").state?.cv), "| name:", await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.profile.fullName));
  // invalid file
  fs.writeFileSync(path.join(dl, "bad.json"), JSON.stringify({ hello: 1 }));
  await (await page.$('[data-testid="backup-input"]')).uploadFile(path.join(dl, "bad.json")); await sleep(500);
  console.log("invalid file message:", await page.$eval('[data-testid="backup-panel"] .notice', (e) => e.textContent).catch(() => "none"));
} finally {
  console.log("console errors:", logs.slice(0, 5));
  await close();
}
