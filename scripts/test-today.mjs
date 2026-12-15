// O7: the Today page for three users: new (no CV), with a CV, with saved jobs. The AI composes
// each screen; they must differ. Also checks a reload does not ask the AI again.
// Uses the AI (3 calls), no job API. Needs a running server (BASE_URL).
import fs from "node:fs";

import { launch } from "./browser.mjs";
import { BASE, countRequests, screenInfo, seedUser, sleep, storedPrograms, waitForScreen } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const ROOT = '[data-testid="today"]';
const all = [];
for (const stage of ["new", "has-cv", "saved-jobs"]) {
  const { page, logs, close } = await launch();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
  const n = countRequests(page);
  try {
    await page.setViewport({ width: 1440, height: 1100 });
    await seedUser(page, stage);
    await page.goto(`${BASE}/today`, { waitUntil: "networkidle0" });
    await waitForScreen(page, ROOT, 0);
    const info = await screenInfo(page, ROOT);
    const links = await page.$$eval(`${ROOT} [data-next-step]`, (b) => b.map((x) => `${x.dataset.nextStep}${x.getAttribute("href") ? " → " + x.getAttribute("href") : ""}`));
    const shownStage = await page.$eval(ROOT, (e) => e.dataset.stage);
    await page.screenshot({ path: `${out}/o5-today-${stage}.png`, fullPage: true });
    const calls = n.ai;
    await page.reload({ waitUntil: "networkidle0" });
    await sleep(2500);
    console.log(`${stage} (page says ${shownStage}): ${info.components.join(", ")}`);
    console.log(`   next steps: ${links.join(" | ")}`);
    console.log(`   parse errors: ${info.parseErrors} | AI calls: ${calls}, after reload: ${n.ai} (same = reused)`);
    for (const p of await storedPrograms(page)) all.push({ ...p, label: `today/${stage}` });
  } finally {
    const errs = logs.filter((l) => !/preload|DevTools/.test(l));
    if (errs.length) console.log("   console errors:", errs.slice(0, 3));
    await close();
  }
}
fs.writeFileSync(`${out}/today-programs.json`, JSON.stringify(all, null, 1));
