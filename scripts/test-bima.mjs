// The tester's long CV "Bima" in the app (no AI calls): skill categories in Edit, the optional
// "shorten older jobs" suggestion in Design (before → after, nothing changes without consent),
// and the [blank] warning before download that still lets the user download.
// Needs a server (AI_MOCK=ok). Usage: node scripts/test-bima.mjs <outdir>
import fs from "node:fs";
import path from "node:path";

import { launch } from "./browser.mjs";
import { BASE, sleep } from "./ask-helpers.mjs";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";
import { seedState } from "./seed.mjs";

const out = process.argv[2] || ".test-build";
const dl = path.join(out, "bima-dl");
fs.rmSync(dl, { recursive: true, force: true });
fs.mkdirSync(dl, { recursive: true });
const { page, close } = await launch();
let fails = 0;
const check = (label, ok, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv);
try {
  await page.setViewport({ width: 1366, height: 900 });
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: path.resolve(dl) });
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const st = seedState({ cv: bimaCv, profile: { ...bimaProfile, photo: "" }, userTexts: ["Bima"], lang: "id" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), st);

  // Edit: grouped skills, rename a category, move a skill
  await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
  const groups = await page.$$eval("[data-skill-group]", (g) => g.map((x) => x.dataset.skillGroup));
  check("Edit: skills shown by category", groups.join("|") === "Iklan digital|Analitik & data|Konten", groups.join("|"));
  const name = await page.$('[data-skill-group="Konten"] [data-testid="skill-cat-name"]');
  await name.evaluate((e) => { e.focus(); e.select(); });
  await page.keyboard.type("Konten & desain");
  await page.keyboard.press("Enter");
  await sleep(300);
  let cv = await stored();
  check("Edit: rename a category", cv.skillCats.Canva === "Konten & desain" && cv.skillCats.Copywriting === "Konten & desain", JSON.stringify(cv.skillCats.Canva));
  await page.select('[data-skill="SEO"] select', "Iklan digital");
  await sleep(300);
  cv = await stored();
  check("Edit: move a skill to another category", cv.skillCats.SEO === "Iklan digital");
  await page.screenshot({ path: `${out}/bima-edit-skills.png` });

  // Design: 2 pages → optional suggestion, before → after, nothing changes until "Ya, ringkas"
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="condense"]', { timeout: 60000 });
  const before = (await stored()).experiences.map((e) => e.bullets.length);
  await page.click('[data-testid="condense-preview"]');
  await sleep(200);
  const jobs = await page.$$eval("[data-condense-job]", (j) => j.map((x) => [x.dataset.condenseJob, x.querySelectorAll("[data-removed]").length]));
  check("Design: preview lists only older jobs (not the 2 newest)", jobs.length === 2 && jobs.every(([, n]) => n > 0), JSON.stringify(jobs));
  check("Design: nothing changed before consent", JSON.stringify((await stored()).experiences.map((e) => e.bullets.length)) === JSON.stringify(before), before.join(","));
  await page.screenshot({ path: `${out}/bima-condense.png` });
  await page.click('[data-testid="condense-apply"]');
  await sleep(400);
  const after = (await stored()).experiences.map((e) => e.bullets.length);
  check("Design: older jobs cut to 2 points, newest 2 untouched", after[0] === before[0] && after[1] === before[1] && after[2] === 2 && after[3] === 2, `${before} → ${after}`);

  // Download: [blank] left → warning + Edit button, download still allowed
  const warn = await page.$eval('[data-testid="export-todo"]', (e) => e.innerText).catch(() => "");
  check("Download: warning about [blanks]", /Masih ada bagian yang perlu kamu isi/.test(warn), warn.split("\n")[0]);
  const editHref = await page.$eval('[data-testid="export-to-edit"]', (a) => a.getAttribute("href"));
  check("Download: button to Edit", /^\/edit/.test(editHref), editHref);
  await page.click('[data-testid="export-anyway"]');
  let file;
  for (let i = 0; i < 60 && !file; i++) {
    await sleep(250);
    file = fs.readdirSync(dl).find((f) => f.endsWith(".pdf"));
  }
  check("Download: still possible", !!file, file);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
