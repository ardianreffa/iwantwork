// One-click CV from the home page (server started with AI_MOCK=ok: no real AI calls).
// - a story without a name: the small name field appears and the button waits for it
// - "Try an example" (Bima), consent, "Make my CV" → /result: one AI request, identity found in the
//   browser, nothing personal in "See what is sent to the AI", the real PDF in the recommended
//   template, numbers by code, skill chips, the missing-facts card ("Add all" → every number of
//   the story and Bahasa Indonesia in the saved CV), the action buttons, the OpenUI Lang panel
// - Edit opens the same CV
// EN and ID (UI and CV language), at 1280 and 1440 px.
// Usage: node scripts/test-quick-cv.mjs <outdir>
import path from "node:path";

import { BASE, launch, sleep } from "./browser.mjs";

const out = path.resolve(process.argv[2] || ".test-build");
const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const want = ["25%", "150", "30%", "45%", "12", "3[.,]75", "3[.,]89", "560", "7[.,]0"];
const pii = ["Bima", "Aditya", "Pratama", "bima.pratama", "example.com", "0812", "0000-0001", "linkedin.com", "bima-example", "South Jakarta", "Jakarta Selatan"];
const setValue = (sel, v) =>
  page.$eval(
    sel,
    (el, v) => {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    v,
  );

try {
  for (const [lang, width] of [["en", 1440], ["id", 1280]]) {
    await page.setViewport({ width, height: 900 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate((lang) => {
      localStorage.clear();
      localStorage.setItem("iwantwork-data", JSON.stringify({ state: { lang }, version: 6 }));
    }, lang);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="hero-story"]');

    // 1. no name in the story → one small field
    await setValue('[data-testid="hero-story"]', lang === "en" ? "I studied Management at Universitas Padjadjaran and interned at Bank BJB as customer service for 3 months, serving about 40 customers a day." : "Saya lulusan S1 Manajemen Universitas Padjadjaran dan magang customer service di Bank BJB selama 3 bulan, melayani sekitar 40 nasabah per hari.");
    await sleep(200);
    await page.click('[data-testid="hero-consent"]');
    await sleep(100);
    const noName = await page.evaluate(() => ({ ask: !!document.querySelector('[data-testid="name-ask"]'), label: document.querySelector('[data-testid="name-ask"] label')?.textContent, disabled: document.querySelector('[data-testid="hero-make"]').disabled }));
    check(noName.ask && noName.disabled, `[${lang}] no name found: field "${noName.label}" shown, button waits`);
    await setValue('[data-testid="hero-name"]', "Rina Wijaya");
    await sleep(100);
    check(!(await page.$eval('[data-testid="hero-make"]', (b) => b.disabled)), `[${lang}] name typed → button active`);
    if (lang === "id") await page.screenshot({ path: `${out}/quick-noname-${lang}.png` });

    // 2. the example story, CV language = UI language
    await page.click('[data-testid="hero-example"]');
    await page.click('[data-testid="example-bima"]');
    await page.click(`[data-testid="cvlang-${lang}"]`);
    await sleep(200);
    const found = await page.$$eval('[data-testid="story-found"] .story-box-found span', (x) => x.map((e) => e.textContent));
    check(found.length === 5 && !(await page.$('[data-testid="name-ask"]')), `[${lang}] identity found in the story: ${found.join(", ")}`);
    await page.screenshot({ path: `${out}/quick-hero-${lang}.png` });

    const sent = [];
    const onReq = (r) => r.url().endsWith("/api/ai") && r.method() === "POST" && sent.push(JSON.parse(r.postData() || "{}"));
    page.on("request", onReq);
    await page.click('[data-testid="hero-make"]');
    await page.waitForFunction(() => location.pathname === "/result", { timeout: 15000 });
    await page.waitForSelector('[data-testid="cv-result"][data-ready="1"]', { timeout: 60000 });
    await page.waitForSelector('[data-testid="pdf-preview"]', { timeout: 60000 });
    const quick = sent.filter((b) => b.task === "cv-quick");
    check(quick.length === 1 && quick[0].lang === lang, `[${lang}] one click → one AI request (cv-quick, CV language ${quick[0]?.lang})`);
    const leaks = pii.filter((x) => (quick[0]?.text ?? "").includes(x));
    check(quick.length === 1 && !leaks.length && quick[0].text.includes("[NAMA]") && quick[0].text.includes("[EMAIL]") && quick[0].text.includes("[HP]") && quick[0].text.includes("[LINK]"), `[${lang}] request has no name/email/phone/link/city${leaks.length ? ": " + leaks : ""}`);
    await page.click('[data-testid="toggle-sent"]');
    const shown = await page.$eval('[data-testid="sent-preview"]', (e) => e.textContent);
    const shownLeaks = pii.filter((x) => shown.includes(x));
    check(!shownLeaks.length && shown === quick[0]?.text, `[${lang}] "See what is sent to the AI" = the request, nothing personal${shownLeaks.length ? ": " + shownLeaks : ""}`);
    await page.click('[data-testid="toggle-sent"]');

    const screen = await page.evaluate(() => ({
      template: document.querySelector('[data-testid="cv-result"]').dataset.template,
      name: document.querySelector('[data-testid="identity-fullName"]').value,
      email: document.querySelector('[data-testid="identity-email"]').value,
      phone: document.querySelector('[data-testid="identity-phone"]').value,
      city: document.querySelector('[data-testid="identity-city"]').value,
      links: [...document.querySelectorAll('[data-testid="identity-links"] .chip')].map((x) => x.textContent),
      years: document.querySelector('[data-testid="stat-years"]').dataset.value,
      roles: document.querySelector('[data-testid="stat-roles"]').dataset.value,
      skills: document.querySelector('[data-testid="stat-skills"]').dataset.value,
      chips: [...document.querySelectorAll('[data-testid="cv-result-skills"] .chip')].map((c) => `${c.querySelector("input").checked ? "+" : "-"}${c.textContent}`),
      actions: [...document.querySelectorAll('[data-testid="cv-result-actions"] a, [data-testid="cv-result-actions"] button')].map((a) => a.textContent),
      comps: document.querySelector('[data-testid="screen-cv-quick"]').dataset.components,
      facts: document.querySelector('[data-testid="missing-facts"]')?.dataset.count,
    }));
    check(screen.template === "highlight", `[${lang}] recommended template: ${screen.template}`);
    check(screen.name === "Bima Aditya Pratama" && screen.email === "bima.pratama@example.com" && screen.phone === "0812-0000-0001" && /Jakarta/.test(screen.city), `[${lang}] identity card: ${screen.name} | ${screen.email} | ${screen.phone} | ${screen.city}`);
    check(screen.links.join(" ") === "linkedin.com/in/bima-example bima-example.design", `[${lang}] links: ${screen.links.join(", ")}`);
    check(screen.years === "7" && screen.roles === "3", `[${lang}] stat tiles by code: ${screen.years} years, ${screen.roles} roles, ${screen.skills} skills`);
    check(screen.chips.includes("+Meta Ads") && screen.chips.includes("+SQL") && screen.chips.includes("-Canva"), `[${lang}] skills named in the story ticked, others not: ${screen.chips.join(" ")}`);
    check(screen.actions.length === 6, `[${lang}] actions: ${screen.actions.join(" | ")}`);
    // languages the AI left out are added by code, so fewer facts are left for the card
    check(Number(screen.facts) >= 2, `[${lang}] missing-facts card: ${screen.facts} facts`);
    await sleep(4000);
    await page.screenshot({ path: `${out}/quick-result-${lang}.png` });

    // how the screen was built
    // the screen's own panel is its last one (the AI form inside it has its own)
    await page.evaluate(() => [...document.querySelectorAll('[data-testid="screen-cv-quick"] .built-btn')].pop().click());
    await sleep(300);
    const code = await page.evaluate(() => [...document.querySelectorAll('[data-testid="screen-cv-quick"] [data-testid="built-code"]')].pop()?.textContent ?? "");
    check(/CvResult\(draft, "highlight"/.test(code) && /CvDraft\(/.test(code) && !/Bima|example\.com/.test(code), `[${lang}] "How this screen was built" shows the OpenUI Lang (tokens only)`);

    // add all missing facts → the saved CV holds every number and Bahasa Indonesia
    await page.evaluate(() => document.querySelector('[data-testid="facts-add-all"]')?.click());
    await sleep(1200);
    check(!(await page.$('[data-testid="missing-facts"]')), `[${lang}] after "Add all" nothing is missing`);
    const cv = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
    const text = JSON.stringify(cv.cv);
    const lost = want.filter((w) => !new RegExp(w).test(text));
    check(!lost.length, `[${lang}] saved CV holds every number of the story${lost.length ? " — lost: " + lost : ""}`);
    const langs = cv.cv.extras.find((x) => /^(Languages|Bahasa)$/.test(x.title))?.items ?? [];
    check(langs.some((x) => (lang === "en" ? /^Indonesian/ : /^Bahasa Indonesia/).test(x)), `[${lang}] Languages: ${langs.join(" ; ")}`);
    check(cv.template === "highlight" && cv.profile.fullName === "Bima Aditya Pratama" && cv.cvLang === lang, `[${lang}] stored like the old flow: template ${cv.template}, profile, CV language`);
    await sleep(3000);
    if (lang === "en") await page.screenshot({ path: `${out}/quick-result-${lang}-full.png`, fullPage: true });

    // Edit opens the same CV; coming back does not undo an edit
    await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
    const editText = await page.evaluate(() => document.querySelector("main").innerText + [...document.querySelectorAll("main input, main textarea")].map((e) => e.value).join(" "));
    check(/Senior Growth Marketer/.test(editText) && /45%/.test(editText), `[${lang}] Edit shows the CV`);
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem("iwantwork-data"));
      d.state.cv.headline = "Edited headline";
      localStorage.setItem("iwantwork-data", JSON.stringify(d));
    });
    await page.goto(BASE + "/result", { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="cv-result"][data-ready="1"]', { timeout: 30000 });
    await sleep(800);
    check((await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv.headline)) === "Edited headline", `[${lang}] opening the screen again keeps the user's edits`);
    page.off("request", onReq);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: `${out}/quick-error.png`, fullPage: true });
}
const errs = logs.filter((l) => !/favicon|Download the React DevTools/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
