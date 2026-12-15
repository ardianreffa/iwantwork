// O7: the O3 action chain on a job page, driven only by buttons inside AI screens:
// job analysis → GapList "Write a sentence" → suggestion card → save tailored CV → NextSteps
// "Prepare application" → ApplicationPack → "Practice interview" → Back (no new AI call).
// Uses the AI (about 4 calls), no job API. Needs a running server (BASE_URL).
import { launch } from "./browser.mjs";
import { BASE, chainPos, countRequests, JOBS, screenInfo, seedUser, sleep, storedPrograms, waitForScreen } from "./ask-helpers.mjs";
import fs from "node:fs";

const out = process.argv[2] || ".test-build";
const job = JOBS[0]; // gaps include Communication, which her customer-service work can back
const ROOT = '[data-testid="keyword-help"]';
const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
const n = countRequests(page);
const step = (label, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
try {
  await page.setViewport({ width: 1440, height: 1100 });
  await seedUser(page, "saved-jobs");
  // no stored analysis for this job, so the page asks the AI for it
  await page.evaluate((id) => {
    const s = JSON.parse(localStorage.getItem("iwantwork-jobs"));
    delete s.state.analysis[id];
    localStorage.setItem("iwantwork-jobs", JSON.stringify(s));
  }, job.id);
  await page.goto(`${BASE}/jobs/detail?id=${job.id}`, { waitUntil: "networkidle0" });

  // 1. analysis
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-testid="job-analysis"] .ai-screen');
    return s && s.dataset.streaming === "0" && s.querySelector("[data-gap-write]");
  }, { timeout: 120000, polling: 500 });
  await sleep(800);
  const analysis = await page.$eval('[data-testid="job-analysis"] .ai-screen', (s) => s.dataset.components);
  step("1 job analysis has GapList + NextSteps", /GapList/.test(analysis) && /NextSteps/.test(analysis), analysis);

  // 2. GapList → "Write a sentence"
  // a gap her experience can back (customer service → communication); "English" would honestly get advice instead
  const gaps = await page.$$eval("[data-gap-write]", (b) => b.map((x) => x.dataset.gapWrite));
  const kw = gaps.find((g) => /communi|komunikasi/i.test(g)) ?? gaps[0];
  console.log("     gap keywords:", gaps.join(", "));
  await page.evaluate((k) => [...document.querySelectorAll("[data-gap-write]")].find((b) => b.dataset.gapWrite === k).click(), kw);
  await waitForScreen(page, ROOT, 0);
  let info = await screenInfo(page, ROOT);
  step(`2 "Write a sentence" for "${kw}" → suggestion screen`, info.components.some((c) => /KeywordSuggestion|SkillGapAdvice/.test(c)), info.components.join(", "));

  // 3. use a suggestion, then save the tailored CV
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.tailored.length);
  const used = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="keyword-suggestion"] button');
    if (!b) return false;
    b.click();
    return true;
  });
  await sleep(300);
  await page.evaluate(() => {
    const p = document.querySelector(".confirm-pop");
    if (p) [...p.querySelectorAll("button")].find((b) => /Yes|Ya/.test(b.textContent))?.click();
  });
  await sleep(300);
  await page.evaluate(() => document.querySelector('[data-testid="tailor-panel"] .btn-primary').click());
  await sleep(600);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.tailored.length);
  step("3 suggestion used and tailored CV saved", used && after === before + 1, `used: ${used}, tailored CVs ${before} → ${after}`);

  // 4. NextSteps → prepare application
  const steps = await page.$$eval(`${ROOT} [data-testid="chain-screen"] [data-next-step]`, (b) => b.map((x) => x.dataset.nextStep));
  const prep = steps.find((s) => /appli|lamar/i.test(s));
  step("4 NextSteps offer 'prepare application'", !!prep, steps.join(" | "));
  if (prep) {
    let pos = await chainPos(page, ROOT);
    await page.evaluate((t, root) => [...document.querySelectorAll(`${root} [data-next-step]`)].find((b) => b.dataset.nextStep === t).click(), prep, ROOT);
    await waitForScreen(page, ROOT, pos);
    info = await screenInfo(page, ROOT);
    step("5 → ApplicationPack", info.components.includes("ApplicationPack"), info.components.join(", "));
    const flags = await page.$$eval(`${ROOT} [data-pack-flags]`, (f) => f.map((x) => x.innerText.replace(/\n+/g, " ")));
    console.log("     honesty notes on the pack:", flags.length ? flags : "none");
    await page.screenshot({ path: `${out}/o3-pack.png` });

    // 6. practice interview for this job
    const steps2 = await page.$$eval(`${ROOT} [data-testid="chain-screen"] [data-next-step]`, (b) => b.map((x) => x.dataset.nextStep));
    const practice = steps2.find((s) => /interview|wawancara|practi|latih/i.test(s));
    step("6 NextSteps offer interview practice", !!practice, steps2.join(" | "));
    const practiceHref = practice ? await page.evaluate((t, root) => [...document.querySelectorAll(`${root} [data-next-step]`)].find((b) => b.dataset.nextStep === t).getAttribute("href"), practice, ROOT) : null;
    if (practiceHref) {
      // the step opens the mock interview page with this job chosen (no AI call)
      step("7 → mock interview page for this job", practiceHref.includes("/interview") && practiceHref.includes(job.id), practiceHref);
    } else if (practice) {
      pos = await chainPos(page, ROOT);
      await page.evaluate((t, root) => [...document.querySelectorAll(`${root} [data-next-step]`)].find((b) => b.dataset.nextStep === t).click(), practice, ROOT);
      await waitForScreen(page, ROOT, pos);
      info = await screenInfo(page, ROOT);
      step("7 → interview practice screen", info.components.some((c) => /InterviewPrepCard|Form|TextArea/.test(c)), info.components.join(", "));
      await page.screenshot({ path: `${out}/o3-practice.png` });
    }

    // 8. Back shows the earlier screen without a new AI call
    const aiBefore = n.ai;
    const posBefore = await chainPos(page, ROOT);
    await page.click(`${ROOT} [data-testid="chain-back"]`);
    await sleep(800);
    info = await screenInfo(page, ROOT);
    step("8 Back → previous screen, no AI call", (await chainPos(page, ROOT)) === posBefore - 1 && n.ai === aiBefore, `position ${posBefore} → ${await chainPos(page, ROOT)}, screen: ${info.components.filter((c) => /Pack|Prep|Suggestion/.test(c)).join(",")}, AI calls +${n.ai - aiBefore}`);
    // 9. the chain survives a reload
    await page.reload({ waitUntil: "networkidle0" });
    await sleep(1500);
    step("9 chain kept after reload", (await chainPos(page, ROOT)) >= 1, `position ${await chainPos(page, ROOT)}`);
  }
  const programs = await storedPrograms(page);
  const analysisProgram = await page.evaluate((id) => JSON.parse(localStorage.getItem("iwantwork-jobs")).state.analysis[id], job.id);
  fs.writeFileSync(`${out}/chain-programs.json`, JSON.stringify([{ label: "job analysis", program: analysisProgram }, ...programs], null, 1));
  console.log(`requests: AI ${n.ai}, /api/jobs ${n.jobsApi}`);
} finally {
  console.log("console errors:", logs.filter((l) => !/preload|DevTools/.test(l)).slice(0, 5));
  await close();
}
