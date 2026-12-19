// Customize panel: choices change the preview, survive a reload, land in backup; fit note appears.
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
const src = () => page.$eval("[data-testid=pdf-preview]", (e) => e.src).catch(() => "");
const waitNew = async (old) => { for (let i = 0; i < 60; i++) { const s = await src(); if (s && s !== old) return s; await sleep(250); } return "timeout"; };
const pick = async (row, value) => { const old = await src(); await page.click(`[data-testid=${row}] button[data-value=${value}]`); return (await waitNew(old)) !== "timeout"; };
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState({ lang: "en", template: "boldname" }));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" }); await sleep(2500);
  const rows = await page.$$eval("[data-testid=customize] [role=radiogroup]", (r) => r.map((x) => x.getAttribute("data-testid")));
  console.log("boldname rows:", rows);
  console.log("font serif -> preview changed:", await pick("opt-font", "serif"));
  console.log("side right -> preview changed:", await pick("opt-side", "right"));
  console.log("size l:", await pick("opt-size", "l"), "| density airy:", await pick("opt-density", "airy"));
  await sleep(1500);
  console.log("fit note:", await page.$eval("[data-testid=fit-note]", (e) => e.textContent).catch(() => "none"));
  await page.screenshot({ path: `${out}/v7-boldname.png` });
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1500);
  const kept = await page.$$eval("[data-testid=customize] button.on", (b) => b.map((x) => x.dataset.value));
  console.log("after reload active:", kept);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.customs);
  console.log("stored:", JSON.stringify(saved));
  // ATS template: only the 3 office fonts, name position, no sidebar row
  await page.click('[data-template="classic"]'); await sleep(1500);
  const atsFonts = await page.$$eval("[data-testid=opt-font] button", (b) => b.map((x) => x.dataset.value));
  const atsRows = await page.$$eval("[data-testid=customize] [role=radiogroup]", (r) => r.map((x) => x.getAttribute("data-testid")));
  console.log("classic fonts:", atsFonts, "rows:", atsRows);
  console.log("classic name left:", await pick("opt-name", "left"));
  // section order move
  const before = await page.$$eval("[data-testid=opt-order] li span:first-child", (l) => l.map((x) => x.textContent));
  const old = await src();
  await page.focus("[data-testid=opt-order] li:nth-child(2) .drag-handle");
  await page.keyboard.press("ArrowUp");
  const changed = (await waitNew(old)) !== "timeout";
  const after = await page.$$eval("[data-testid=opt-order] li span:first-child", (l) => l.map((x) => x.textContent));
  console.log("order", before.slice(0, 2), "->", after.slice(0, 2), "preview changed:", changed);
  await page.evaluate(() => window.scrollTo(0, 0));
  const panelTop = await page.$eval("[data-testid=customize]", (e) => e.getBoundingClientRect().top + window.scrollY);
  await page.evaluate((y) => window.scrollTo(0, y - 120), panelTop); await sleep(800);
  await page.screenshot({ path: `${out}/v7-classic.png` });
} finally {
  console.log("console errors:", logs.slice(0, 5));
  await close();
}
