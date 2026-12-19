// /story with the Bima story (server started with AI_MOCK=ok, no real AI calls), EN and ID:
// the mock draft drops 45%, the mother tongue and the student role; the card "Facts from your
// story that are not in the CV yet" lists them, "Add" puts each in its section, and the saved CV
// holds every number of the story and both languages.
// Usage: node scripts/test-story-facts-ui.mjs <outdir>
import path from "node:path";

import { BASE, launch, sleep } from "./browser.mjs";

const out = path.resolve(process.argv[2] || ".test-build");
const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const story = (await import("../.test-build/sample-story.mjs")).SAMPLE_STORY;
const want = ["25%", "150", "30%", "45%", "12", "3[.,]75", "3[.,]89", "560", "7[.,]0"];
try {
  for (const lang of ["en", "id"]) {
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate((lang) => {
      localStorage.clear();
      localStorage.setItem("iwantwork-data", JSON.stringify({ state: { lang, consentAt: new Date().toISOString(), cvLang: lang }, version: 6 }));
    }, lang);
    await page.goto(BASE + "/story", { waitUntil: "networkidle0" });
    await page.waitForSelector("#story");
    if (await page.$("#profile-fullName")) {
      const v = await page.$eval("#profile-fullName", (e) => e.value);
      if (!v) await page.type("#profile-fullName", "Bima Aditya Pratama");
    }
    await page.$eval("#story", (el, v) => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, story[lang]);
    await sleep(300);
    await page.evaluate(() => document.querySelector('[data-testid="generate"]')?.click() ?? [...document.querySelectorAll("button")].find((b) => /Draft my CV|Susun draf CV/.test(b.textContent)).click());
    await page.waitForSelector('[data-testid="missing-facts"]', { timeout: 60000 });
    await sleep(800);
    const card = await page.$eval('[data-testid="missing-facts"]', (e) => ({ n: Number(e.dataset.count), title: e.querySelector(".h3").textContent, labels: [...e.querySelectorAll("[data-fact-label]")].map((x) => x.textContent), targets: [...e.querySelectorAll("select")].map((s) => s.selectedOptions[0].textContent) }));
    check(card.n === 3, `[${lang}] card lists 3 lost facts: ${card.labels.join(" | ")} → ${card.targets.join(" | ")}`);
    check(card.title === (lang === "en" ? "Facts from your story that are not in the CV yet" : "Fakta dari ceritamu yang belum masuk CV"), `[${lang}] title: ${card.title}`);
    check(/Senior Growth Marketer/.test(card.targets[0]), `[${lang}] 45% suggested for Senior Growth Marketer`);
    if (lang === "en") await page.screenshot({ path: `${out}/facts-card-${lang}.png`, fullPage: false, clip: await page.$eval('[data-testid="missing-facts"]', (e) => { e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 }; }) });
    // add one by one
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => document.querySelector('[data-testid="fact-add"]').click());
      await sleep(400);
    }
    check(!(await page.$('[data-testid="missing-facts"]')), `[${lang}] after adding all three the card is gone`);
    const draftText = await page.$eval('[data-testid="cv-draft"]', (e) => e.textContent);
    check(/45%/.test(draftText) && (lang === "en" ? /Indonesian \(native\)/ : /Bahasa Indonesia \(bahasa ibu\)/).test(draftText), `[${lang}] the draft shows the added facts`);
    // use every sentence, save
    await page.evaluate(() => [...document.querySelectorAll('[data-testid="cv-draft"] .sentence button[aria-pressed="false"]')].forEach((b) => b.click()));
    await sleep(300);
    await page.evaluate(() => document.querySelectorAll(".confirm-pop button").forEach((b) => /Yes|Ya, benar/.test(b.textContent) && b.click()));
    await sleep(300);
    const cv = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-draft")));
    const used = Object.values(cv.state.used).filter(Boolean).length;
    check(used > 10, `[${lang}] sentences used: ${used}`);
    await page.evaluate(() => document.querySelector('[data-testid="confirm-save"]').click());
    await page.waitForFunction(() => location.pathname === "/edit", { timeout: 15000 }).catch(() => {});
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv);
    const text = JSON.stringify(saved);
    const lost = want.filter((w) => !new RegExp(w).test(text));
    check(!lost.length, `[${lang}] saved CV holds every number of the story${lost.length ? " — lost: " + lost : ""}`);
    const langs = saved.extras.find((x) => /^(Languages|Bahasa)$/.test(x.title))?.items ?? [];
    check(langs.length === 2 && langs.some((x) => /Indonesia/.test(x)), `[${lang}] languages: ${langs.join(" ; ")}`);
    check(saved.extras.some((x) => x.items.some((i) => /Humas|Public Relations/.test(i))), `[${lang}] student role saved`);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: `${out}/facts-error.png`, fullPage: true });
}
const errs = logs.filter((l) => !/favicon|Download the React DevTools/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
