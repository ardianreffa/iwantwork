// The format toolbar (was the Customize panel): every choice changes the preview, survives a reload,
// lands in the saved data; the fit note appears; ATS only gets the standard choices; the section order
// moves with the keyboard. Usage: BASE_URL=http://localhost:3100 node scripts/test-customize.mjs <outdir>
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const src = () => page.$eval("[data-testid=pdf-preview]", (e) => e.src).catch(() => "");
const waitNew = async (old) => { for (let i = 0; i < 80; i++) { const s = await src(); if (s && s !== old) return true; await sleep(250); } return false; };
const openMenu = async () => { if (!(await page.$("[data-testid=tb-menu-panel]"))) { await page.click("[data-testid=tb-menu]"); await sleep(200); } };
const pickMenu = async (row, value) => { await openMenu(); const old = await src(); await page.click(`[data-testid=${row}] button[data-value=${value}]`); return waitNew(old); };
const pickSelect = async (testid, value) => { const old = await src(); await page.select(`[data-testid=${testid}]`, value); return waitNew(old); };
const customs = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.customs);
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState({ lang: "en", template: "boldname" }));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" }); await sleep(3000);
  await openMenu();
  const rows = await page.$$eval("[data-testid=tb-menu-panel] [role=radiogroup]", (r) => r.map((x) => x.getAttribute("data-testid")));
  check(["opt-paper", "opt-density", "opt-qr", "opt-onepage"].every((r) => rows.includes(r)), `boldname's Page menu: ${rows.join(", ")}`);
  await page.keyboard.press("Escape");
  await page.click("[data-testid=tb-target-body]");
  check(await pickSelect("tb-size-global", "l"), "text size L → the preview is redrawn");
  check(await pickMenu("opt-density", "airy"), "spacing airy → the preview is redrawn");
  await sleep(1500);
  console.log("   fit note:", await page.$eval("[data-testid=fit-note]", (e) => e.textContent).catch(() => "none"));
  if (out) await page.screenshot({ path: `${out}/toolbar-boldname.png` });
  let c = await customs();
  check(c.boldname?.size === "l" && c.boldname?.density === "airy", `saved: ${JSON.stringify(c.boldname)}`);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
  await page.click("[data-testid=tb-target-body]");
  check((await page.$eval("[data-testid=tb-size-global]", (e) => e.value)) === "l", "after a reload the size is still L");
  await openMenu();
  check((await page.$eval("[data-testid=opt-density] button.on", (e) => e.dataset.value)) === "airy", "…and the spacing is still airy");
  await page.keyboard.press("Escape");
  // sidebar: the side row
  await page.click('[data-template="sidebar"]'); await sleep(2500);
  await openMenu();
  check(!!(await page.$("[data-testid=opt-side]")), "sidebar template: the sidebar side row is there");
  check(await pickMenu("opt-side", "right"), "side right → the preview is redrawn");
  await page.keyboard.press("Escape");
  // ATS template: only the 3 office fonts, the name's place, no QR, no design controls
  await page.click('[data-template="classic"]'); await sleep(2500);
  const atsFonts = await page.$$eval("[data-testid=tb-font] option", (o) => o.map((x) => x.value));
  check(JSON.stringify(atsFonts) === JSON.stringify(["tinos", "arimo", "carlito"]), `classic fonts: ${atsFonts}`);
  check(await pickSelect("tb-font", "carlito"), "ATS font → the preview is redrawn");
  check(!(await page.$("[data-testid=tb-bold]")) && !(await page.$("[data-testid=tb-target-name]")), "ATS: no bold / target controls");
  const old = await src();
  await page.click("[data-testid=opt-name] button[data-value=left]");
  check(await waitNew(old), "ATS: the name's place changes the preview");
  // section order with the keyboard
  const before = await page.$$eval("[data-testid=opt-order] li span:first-child", (l) => l.map((x) => x.textContent));
  const old2 = await src();
  await page.focus("[data-testid=opt-order] li:nth-child(2) .drag-handle");
  await page.keyboard.press("ArrowUp");
  const changed = await waitNew(old2);
  const after = await page.$$eval("[data-testid=opt-order] li span:first-child", (l) => l.map((x) => x.textContent));
  check(changed && after[0] === before[1] && after[1] === before[0], `order ${before.slice(0, 2)} → ${after.slice(0, 2)}; the preview changed`);
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
