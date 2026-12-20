// Customize → "QR code to portfolio: Show / Hide": only in creative templates, it removes the QR
// from the real PDF, is saved per template, and the QR returns when set back to Show.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-qr-ui.mjs
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { BASE, launch, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
const openMenu = async () => { if (!(await page.$("[data-testid=tb-menu-panel]"))) { await page.waitForSelector("[data-testid=tb-menu]", { timeout: 30000 }); await page.click("[data-testid=tb-menu]"); await new Promise((r) => setTimeout(r, 200)); } };
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const src = () => page.$eval("[data-testid=pdf-preview]", (e) => e.src).catch(() => "");
const waitNew = async (old) => {
  for (let i = 0; i < 80; i++) {
    const s = await src();
    if (s && s !== old) return s;
    await sleep(250);
  }
  return "";
};
async function qrCount() {
  const b64 = await page.evaluate(async () => {
    const u = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(u)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const pdf = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  const ann = (await (await pdf.getPage(1)).getAnnotations()).filter((a) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40);
  return ann.length;
}
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template: "swissclean" });
  seed.state.profile.links = { behance: "behance.net/rina-example", dribbble: "dribbble.com/rina-example" };
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await sleep(2500);
  await openMenu();
  check(!!(await page.$("[data-testid=opt-qr]")), "creative template: the QR row is there");
  await openMenu();
  const label = await page.$eval("[data-testid=opt-qr]", (e) => e.innerText.replace(/\s+/g, " "));
  check(/QR code to portfolio/.test(label) && /Show/.test(label) && /Hide/.test(label), `row: ${label}`);
  check((await qrCount()) === 1, "Show → the PDF has the QR");
  let old = await src();
  await openMenu();
  await page.click("[data-testid=opt-qr] button[data-value=off]");
  check(!!(await waitNew(old)), "Hide → the preview is redrawn");
  check((await qrCount()) === 0, "Hide → no QR in the PDF");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.customs);
  check(saved.swissclean?.qr === false, `saved per template: ${JSON.stringify(saved)}`);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(2500);
  await openMenu();
  check((await page.$eval("[data-testid=opt-qr] button.on", (e) => e.dataset.value)) === "off", "still Hide after a reload");
  old = await src();
  await openMenu();
  await page.click("[data-testid=opt-qr] button[data-value=on]");
  await waitNew(old);
  check((await qrCount()) === 1, "Show again → the QR is back");
  await page.click('[data-template="classic"]');
  await sleep(1800);
  await openMenu();
  check(!(await page.$("[data-testid=opt-qr]")), "ATS template (Classic): no QR row");
  check((await qrCount()) === 0, "ATS template: no QR in the PDF");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|Download the React DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 2) : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
