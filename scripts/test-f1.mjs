import { launch, BASE, sleep, clickText } from "./browser.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch();
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const box = await page.$eval('input[type="checkbox"]', (e) => e.checked);
  // English is the default language
  const startDisabled = await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Start")?.disabled);
  console.log("default title:", await page.$eval(".hero-title", (e) => e.textContent), "| checkbox pre-ticked:", box, "| Start disabled before tick:", startDisabled);
  await page.screenshot({ path: `${out}/f1-landing.png`, fullPage: true });
  // guard: /story without consent goes back to /
  await page.goto(BASE + "/story", { waitUntil: "networkidle0" }); await sleep(800);
  console.log("visit /story without consent ->", new URL(page.url()).pathname);
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  // language switch
  await clickText(page, "ID"); await sleep(200);
  console.log("ID title:", await page.$eval(".hero-title", (e) => e.textContent), "| mini view in ID:", await page.evaluate(() => document.body.textContent.includes("Melayani sekitar 40 nasabah")));
  // consent
  console.log("checkbox pre-ticked:", await page.$eval('input[type="checkbox"]', (e) => e.checked), "| Mulai disabled:", await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mulai").disabled));
  await page.click('input[type="checkbox"]');
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mulai").click()); await sleep(800);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.consentAt);
  console.log("after consent ->", new URL(page.url()).pathname, "| consent stored:", !!stored);
  // wipe
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  page.on("dialog", (d) => d.accept());
  await clickText(page, "Hapus semua data saya"); await sleep(500);
  const after = await page.evaluate(() => { const v = localStorage.getItem("iwantwork-data"); return v ? JSON.parse(v).state.consentAt : "no-key"; });
  console.log("after wipe consent:", after);
  // mobile
  await page.setViewport({ width: 390, height: 844 }); await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  console.log("mobile shows:", await page.evaluate(() => getComputedStyle(document.querySelector(".mobile-block")).display), "| app hidden:", await page.evaluate(() => getComputedStyle(document.querySelector(".app-root")).display));
  await page.screenshot({ path: `${out}/f1-mobile.png` });
} finally {
  console.log("console errors:", logs.filter((l) => !l.includes("Download the React DevTools")).slice(0, 5));
  await close();
}
