// The "Download PDF" button in the header (top right): on the design page it downloads the PDF
// (it used to be a link to the page you are already on, so it did nothing); on other pages it
// still leads to the design page; with no name, or [blanks] left, it shows the export section.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-header-download.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iww-dl-"));
const cdp = await page.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
const files = () => fs.readdirSync(dir).filter((f) => f.endsWith(".pdf"));
async function seed(mut) {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const s = seedState({ lang: "en", template: "boldname" });
  mut?.(s.state);
  await page.evaluate((x) => localStorage.setItem("iwantwork-data", JSON.stringify(x)), s);
}
const noBlanks = (st) => {
  st.cv.experiences[0].period = "2022";
  st.cv.experiences[0].bullets = ["Handled about 40 customers a day at the service desk.", "Raised customer satisfaction by 12%."];
};

try {
  // ---- the design page, nothing left blank: the header button downloads
  await seed(noBlanks);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="header-download"]', { timeout: 20000 });
  check(!(await page.$('[data-testid="header-download-link"]')), "on the design page the header button is a real button, not a link to the same page");
  await page.click('[data-testid="header-download"]');
  for (let i = 0; i < 60 && !files().length; i++) await sleep(500);
  const f = files()[0];
  const bytes = f ? fs.readFileSync(path.join(dir, f)) : Buffer.alloc(0);
  check(!!f && bytes.subarray(0, 5).toString() === "%PDF-" && /^CV-Rina-Wijaya\.pdf$/.test(f), `header "Download PDF" downloads a PDF: ${f ?? "nothing"} (${bytes.length} bytes)`);
  // the same file the button on the left makes
  fs.rmSync(path.join(dir, f ?? "x"), { force: true });
  await page.click('[data-testid="export-ready"] button');
  for (let i = 0; i < 60 && !files().length; i++) await sleep(500);
  const g = files()[0];
  const bytes2 = g ? fs.readFileSync(path.join(dir, g)) : Buffer.alloc(0);
  check(!!g && Math.abs(bytes2.length - bytes.length) < 400, `the button at the bottom left gives the same PDF (${bytes2.length} vs ${bytes.length} bytes)`);
  // two quick clicks do not download twice
  fs.rmSync(path.join(dir, g ?? "x"), { force: true });
  await page.click('[data-testid="header-download"]');
  await page.click('[data-testid="header-download"]');
  await sleep(6000);
  check(files().length === 1, `two quick clicks → one download (${files().length})`);

  // ---- [blanks] left: the header button shows the export section instead of downloading silently
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  await seed();
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="header-download"]', { timeout: 20000 });
  await page.click('[data-testid="header-download"]');
  await sleep(1500);
  check(!files().length && !!(await page.$('[data-testid="export-todo"]')), "with [blanks] left, the header button points to the export section (where the user decides)");

  // ---- no name: blocked, the same
  await seed((st) => (st.profile.fullName = ""));
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="header-download"]', { timeout: 20000 });
  await page.click('[data-testid="header-download"]');
  await sleep(1000);
  check(!files().length && !!(await page.$('[data-testid="export-blocked"]')), "with no name, the header button points to the explanation (no download)");

  // ---- every other page: the button downloads the saved CV, with the saved style
  const styled = ['root = Col([card])', 'card = StyleCard("x", "#2f6b3a", layout, font, section, [], null, [], [f1], [])', 'layout = Layout("boldname")', 'font = FontPair("serif")', 'section = SectionStyle("pill")', 'f1 = FreeShape("band", 0, 0, 595.28, 24, "#2f6b3a", 1)'].join("\n");
  const sizeAfter = async (route) => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    await page.goto(BASE + route, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="header-download"]', { timeout: 30000 });
    await page.click('[data-testid="header-download"]');
    for (let i = 0; i < 80 && !files().length; i++) await sleep(500);
    const f = files()[0];
    return f ? { name: f, bytes: fs.readFileSync(path.join(dir, f)) } : null;
  };
  await seed((st) => (noBlanks(st), (st.aiStyle = { program: styled, wish: "x", at: new Date().toISOString(), from: "boldname" })));
  const ref = await sizeAfter("/design");
  check(!!ref, `reference: the design page's download (${ref?.bytes.length} bytes)`);
  for (const p of ["/story", "/edit", "/jobs", "/interview", "/today", "/result"]) {
    const got = await sizeAfter(p);
    check(!!got && got.bytes.subarray(0, 5).toString() === "%PDF-" && got.name === "CV-Rina-Wijaya.pdf" && Math.abs(got.bytes.length - (ref?.bytes.length ?? 0)) < 400, `${p}: the header button downloads the saved CV with its style (${got?.bytes.length} bytes, same as the design page)`);
  }
  // the style really is in it: the same CV without the style is a different file
  await seed(noBlanks);
  const plain = await sizeAfter("/edit");
  check(!!plain && !!ref && Math.abs(plain.bytes.length - ref.bytes.length) > 300, `without the saved style the file differs (${plain?.bytes.length} vs ${ref?.bytes.length} bytes)`);
  // no name: to the design page, which says what is missing
  await seed((st) => (st.profile.fullName = ""));
  await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="header-download"]');
  await page.click('[data-testid="header-download"]');
  await page.waitForSelector('[data-testid="export-blocked"]', { timeout: 20000 });
  check(true, "no name: the button leads to the design page, which explains it");
  // no CV yet: to the front page
  await seed((st) => (st.cv = null));
  await page.goto(BASE + "/story", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="header-download-link"]', { timeout: 20000 });
  const href = await page.$eval('[data-testid="header-download-link"]', (e) => e.getAttribute("href"));
  check(href === "/", `no CV: the header button leads to the front page (${href})`);
  await page.click('[data-testid="header-download-link"]');
  await page.waitForFunction(() => location.pathname === "/", { timeout: 15000 });
  check(true, "…and it opens the front page");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
