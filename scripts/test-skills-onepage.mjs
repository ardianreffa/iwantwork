// Edit warns when the CV has no skills (button goes to the Skills section); Design's "Fit to 1
// page" either fits or says honestly that it cannot. Needs a server with AI_MOCK=ok (no AI used).
// Usage: node scripts/test-skills-onepage.mjs <outdir>
import { launch } from "./browser.mjs";
import { BASE, seedUser, sleep } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const { page, close } = await launch();
const openMenu = async () => { if (!(await page.$("[data-testid=tb-menu-panel]"))) { await page.waitForSelector("[data-testid=tb-menu]", { timeout: 30000 }); await page.click("[data-testid=tb-menu]"); await new Promise((r) => setTimeout(r, 200)); } };
let fails = 0;
const check = (label, ok, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};
const patch = (fn) =>
  page.evaluate((src) => {
    const d = JSON.parse(localStorage.getItem("iwantwork-data"));
    new Function("s", src)(d.state);
    localStorage.setItem("iwantwork-data", JSON.stringify(d));
  }, fn);
try {
  await page.setViewport({ width: 1366, height: 900 });
  await seedUser(page, "saved-jobs");

  // 0. Story: a fresh draft has no skill ticked → warning in the draft and in the bottom bar
  await seedUser(page, "new", { lang: "en" });
  await page.goto(`${BASE}/story`, { waitUntil: "networkidle0" });
  await page.type("#profile-fullName", "Rina Wijaya");
  await page.type("#story", "Saya lulusan S1 Manajemen. Saya magang 3 bulan sebagai customer service di Bank BJB, melayani 40 nasabah per hari, dan biasa memakai Microsoft Excel.");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Draft my CV|Susun CV/.test(b.textContent))?.click());
  await page.waitForSelector('[data-testid="skills-none"]', { timeout: 120000 });
  const bar = await page.$eval('[data-testid="bar-skills-none"]', (e) => e.innerText).catch(() => "");
  check("Story: no-skills warning in the draft and the bar", /No skills selected yet/.test(bar), bar.replace(/\n/g, " | "));

  await page.$eval('[data-testid="bar-skills-none"] button', (b) => b.click());
  await sleep(800);
  const inView = await page.$eval("#draft-skills", (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  check("Story: button scrolls to the skill chips", inView);
  await page.click("#draft-skills label");
  await sleep(300);
  check("Story: warnings gone after ticking a skill", !(await page.$('[data-testid="skills-none"]')) && !(await page.$('[data-testid="bar-skills-none"]')));
  await page.screenshot({ path: `${out}/story-skills.png` });
  await seedUser(page, "saved-jobs");

  // 1. Edit: no skills → warning + button to the Skills section
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  await patch("s.cv.skills = []");
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  const warn = await page.$eval('[data-testid="edit-skills-none"]', (e) => e.innerText).catch(() => "");
  check("Edit: no-skills warning", /no skills yet|Belum ada keahlian/.test(warn), warn.replace(/\n/g, " | "));
  await page.click('[data-testid="edit-skills-none"] button');
  await sleep(800);
  const focused = await page.evaluate(() => !!document.activeElement?.closest('[data-section="skills"]'));
  check("Edit: button goes to the Skills input", focused);
  await page.type('[data-section="skills"] input', "Microsoft Excel");
  await page.keyboard.press("Enter");
  await sleep(300);
  check("Edit: warning gone after adding a skill", !(await page.$('[data-testid="edit-skills-none"]')));

  // 2. Design: Fit to 1 page with a CV far too long for one page → honest note
  await patch(`const e = s.cv.experiences[0];
    s.cv.experiences = [0,1,2,3,4,5].map((i) => ({ ...e, id: "x" + i, role: "Staf Administrasi " + i,
      bullets: Array(5).fill("Menyusun laporan penjualan mingguan untuk tiga cabang dengan Microsoft Excel dan Google Sheets.") }));`);
  await page.goto(`${BASE}/design`, { waitUntil: "networkidle0" });
  await openMenu();
  await page.click('[data-testid="opt-onepage"] [data-value="on"]');
  await page.waitForSelector('[data-testid="onepage-missed"], [data-testid="fit-note"]', { timeout: 60000 });
  const missed = await page.$eval('[data-testid="onepage-missed"]', (e) => e.innerText).catch(() => "");
  check("Design: too long for 1 page → honest note", /9 pt/.test(missed), missed);
  const stored = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("iwantwork-data")).state.customs));
  check("Design: choice saved", /"onePage":true/.test(stored), stored);
  await page.screenshot({ path: `${out}/onepage-missed.png` });

  // 3. A CV just over one page → fits with the small "made smaller" note
  await patch(`s.cv.experiences = s.cv.experiences.slice(0, 2);`);
  await page.goto(`${BASE}/design`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="fit-note"], [data-testid="onepage-missed"]', { timeout: 60000 }).catch(() => null);
  const note = await page.$eval('[data-testid="fit-note"]', (e) => e.innerText).catch(() => "");
  const miss2 = await page.$('[data-testid="onepage-missed"]');
  check("Design: shorter CV fits 1 page (note shown or already 1 page)", !miss2, note || "no shrink needed");
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
