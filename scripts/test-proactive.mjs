// A: proactive AI screens on every page. Needs a server started with AI_MOCK=ok (no real AI
// calls; the mock builds each screen from the request's own data). /api/jobs is intercepted
// with fixture jobs (no job-site quota). Usage: node scripts/test-proactive.mjs <outdir>
import { launch } from "./browser.mjs";
import { BASE, countRequests, JOBS, seedUser, sleep } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
const n = countRequests(page);
let fails = 0;
const check = (label, ok, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};
const bodies = [];
page.on("request", (r) => {
  if (r.method() === "POST" && r.url().endsWith("/api/ai")) bodies.push(JSON.parse(r.postData() || "{}"));
});

// Job search API → fixture jobs (2 jobs for a 'few results' search, 8 otherwise).
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (r.method() === "POST" && r.url().endsWith("/api/jobs")) {
    const s = JSON.parse(r.postData() || "{}");
    const few = (s.location || "").toLowerCase() === "ternate";
    r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: few ? JOBS.slice(0, 2) : JOBS, notices: [] }) });
  } else r.continue();
});

async function panel(id, timeout = 120000) {
  const sel = `[data-testid="screen-${id}"]`;
  await page.waitForFunction((s) => {
    const el = document.querySelector(s);
    return el && el.dataset.streaming === "0" && el.dataset.components;
  }, { timeout, polling: 200 }, sel);
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    return { components: el.dataset.components, cache: el.dataset.cache, label: el.querySelector('[data-testid="ai-label"]')?.innerText ?? "", text: el.innerText };
  }, sel);
}

let p;
const ONLY = process.env.ONLY; // "a1": only the Story part (2 AI calls)
try {
  await page.setViewport({ width: 1440, height: 1000 });
  await seedUser(page, "saved-jobs");
  if (ONLY !== "a1") {

  /* ---------------- A2: Edit → CV check ---------------- */
  // watch for the streaming skeleton + label (A6)
  await page.evaluateOnNewDocument(() => {
    window.__sawBuilding = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="ai-skeleton"]') && /Building your screen/.test(document.body.innerText)) window.__sawBuilding = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  p = await panel("edit-check");
  check("A2 CV check built on open", /CvCheck/.test(p.components), p.components);
  check("A6 label 'Built by AI for you · N components'", /Built by AI for you · \d+ components/.test(p.label), p.label);
  check("A6 skeleton with 'Building your screen…' while streaming", await page.evaluate(() => window.__sawBuilding));
  const counts = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-count]")].map((e) => [e.dataset.count, e.innerText.trim()])));
  check("A2 counts come from code (placeholders = 2 in the seeded CV)", counts.placeholders === "2", JSON.stringify(counts));
  check("A2 health score shown", await page.$('[data-testid="cv-health"]').then(Boolean));
  const checkBody = bodies.find((b) => b.task === "cv-check");
  check("A2 no personal data sent", !/Rina|0812|rina\.w|Merdeka/.test(JSON.stringify(checkBody)));

  // fix button → A1 form on the CV
  await page.click('[data-fix="placeholders"]');
  p = await panel("edit-fill");
  check("A2 'Fill the blanks' opens the A1 form", /MissingInfoForm/.test(p.components), p.components);
  const field = await page.$('[data-testid="screen-edit-fill"] [data-field] input');
  const slotId = await page.evaluate((el) => el.closest("[data-field]").dataset.field, field);
  await field.type("Feb 2024 – Apr 2024");
  await page.click('[data-testid="fill-cv"]');
  await sleep(300);
  const filled = await page.evaluate(() => ({ msg: document.querySelector('[data-testid="fill-result"]')?.innerText, cv: JSON.parse(localStorage.getItem("iwantwork-data")).state.cv }));
  const cvText = JSON.stringify(filled.cv);
  check("A1 fill: the user's value replaces that blank only", cvText.includes("Feb 2024 – Apr 2024") && cvText.includes("[persentase]"), `${slotId}; ${filled.msg}`);

  // reopen the page twice: CV changed → one new check; then same CV → from cache, no AI call
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  await panel("edit-check");
  const before = n.ai;
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  p = await panel("edit-check");
  check("A2 same CV → saved copy, no AI call", n.ai === before && p.cache === "1", `+${n.ai - before} AI; cache=${p.cache}`);
  await page.screenshot({ path: `${out}/a2-edit-check.png` });

  // close → stays closed after reload, can be reopened
  await page.click('[data-testid="close-edit-check"]');
  await page.goto(`${BASE}/edit`, { waitUntil: "networkidle0" });
  await sleep(300);
  const reopen = await page.$('[data-testid="reopen-edit-check"]');
  check("close is remembered; a 'Show' button reopens it", !!reopen && !(await page.$('[data-testid="screen-edit-check"]')));
  await reopen?.click();
  p = await panel("edit-check");
  check("reopened (from cache)", p.cache === "1");

  /* ---------------- A3: Design → template advice ---------------- */
  await page.goto(`${BASE}/design`, { waitUntil: "networkidle0" });
  p = await panel("design-advice");
  check("A3 template advice", /TemplateAdvice/.test(p.components), p.components);
  const pick = await page.$eval("[data-use-template]", (b) => b.dataset.useTemplate).catch(() => null);
  if (pick) {
    await page.click(`[data-use-template="${pick}"]`);
    await sleep(300);
  }
  const tpl = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.template);
  check("A3 'Use this template' sets the template", pick && tpl === pick, `${pick} → ${tpl}`);
  await page.click('[data-route="direct"]');
  await sleep(400);
  p = await panel("design-advice");
  const adv = bodies.filter((b) => b.task === "template-advice").map((b) => b.data.goal.apply);
  check("A3 'direct to HR' rebuilds for that goal", adv.includes("direct"), adv.join(","));
  await page.screenshot({ path: `${out}/a3-design.png` });

  /* ---------------- A4: Jobs ---------------- */
  await page.goto(`${BASE}/jobs`, { waitUntil: "networkidle0" });
  p = await panel("jobs-top");
  const tops = await page.$$eval("[data-top-job]", (els) => els.map((e) => e.dataset.topJob));
  check("A4 top 3 from the real results", tops.length === 3 && tops.every((id) => JOBS.some((j) => j.id === id)), tops.join(","));
  check("A4 HonestNote with the ranking", /HonestNote/.test(p.components));
  const chips = await page.$$eval('[data-testid="job-search"] .chip', (els) => els.map((e) => e.innerText.replace("✓ ", "")));
  console.log("   keyword chips:", chips.join(" | "));
  await page.screenshot({ path: `${out}/a4-jobs-top.png` });

  // a search with few results → "Try these searches"; a button runs a real search (intercepted)
  await page.evaluate(() => {
    const i = document.querySelector("#job-loc");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(i, "Ternate");
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const jobsBefore = n.jobsApi;
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="job-search"] button.btn-primary')].at(-1).click());
  p = await panel("jobs-retry");
  check("A4 few results → 'Try these searches'", /SearchIdeas/.test(p.components), p.components);
  await page.screenshot({ path: `${out}/a4-jobs-retry.png` });
  const ideaLoc = await page.$eval('[data-idea="0"]', (e) => (e.innerText.split("—")[1] ?? "").split("·")[0].split(",").slice(1).join(",").trim());
  await page.click('[data-run-idea="0"]');
  await sleep(1500);
  const loc = await page.$eval("#job-loc", (i) => i.value);
  check("A4 an idea's button runs that search", n.jobsApi > jobsBefore + 1 && loc.toLowerCase() === ideaLoc.toLowerCase(), `job searches +${n.jobsApi - jobsBefore}, location "${loc}" (idea: "${ideaLoc}")`);

  /* ---------------- A5: Interview prep brief ---------------- */
  await page.goto(`${BASE}/interview?new=1&job=${JOBS[0].id}`, { waitUntil: "networkidle0" });
  p = await panel("interview-prep");
  check("A5 prep brief for the chosen job", /PrepBrief/.test(p.components), p.components);
  await page.screenshot({ path: `${out}/a5-prep.png` });
  await page.click('[data-testid="brief-start"]');
  await sleep(1500);
  check("A5 'Start interview' starts the practice", !(await page.$('[data-testid="interview-setup"]')));

  }
  /* ---------------- A1: Story → generative form ---------------- */
  await page.goto(`${BASE}/story`, { waitUntil: "networkidle0" });
  await page.evaluate(() => [...document.querySelectorAll("button.btn-accent")].find((b) => !b.disabled)?.click());
  p = await panel("story-missing");
  check("A1 form after the draft", /MissingInfoForm/.test(p.components), p.components);
  const oldNotice = await page.evaluate(() => /Missing information|Info yang masih kurang/.test(document.querySelector('[data-testid="cv-draft"]')?.innerText ?? ""));
  check("A1 old 'missing info' notice replaced", !oldNotice);
  const blanks = (t) => (JSON.stringify(t).match(/\[[^\]"]+\]/g) || []).length;
  const before1 = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-draft")).state.data);
  const inputs = await page.$$('[data-testid="screen-story-missing"] [data-field] input');
  const fieldInfo = await page.$$eval('[data-testid="screen-story-missing"] [data-field]', (els) => els.map((e) => `${e.dataset.field}: ${e.querySelector("label")?.innerText}`));
  console.log("   form fields:", fieldInfo.join(" | "));
  if (inputs.length) {
    const type = await page.evaluate((el) => el.type, inputs[0]);
    await inputs[0].type(type === "month" ? "2023-02" : "35");
    await page.click('[data-testid="fill-cv"]');
    await sleep(400);
  }
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-draft")).state.data);
  const dtext = JSON.stringify(draft);
  check(
    "A1 'Fill my CV' fills one blank; the empty fields stay [blanks]",
    inputs.length > 0 && blanks(draft) === blanks(before1) - 1 && (inputs.length < 2 || blanks(draft) > 0) && /35|2023/.test(dtext),
    `blanks ${blanks(before1)} → ${blanks(draft)}: ${(dtext.match(/\[[^\]"]+\]/g) || []).join(" ")}`,
  );
  const later = await page.evaluate(() => /also missing/.test(document.querySelector('[data-testid="screen-story-missing"]').innerText));
  check("A1 gaps without a blank listed separately", later);
  await page.screenshot({ path: `${out}/a1-story.png`, fullPage: true });

  console.log(`requests: /api/ai ${n.ai} (mock), /api/jobs ${n.jobsApi} (intercepted)`);
  console.log(fails ? `${fails} FAILED` : "ALL PASS");
} finally {
  console.log("console errors:", logs.filter((l) => !/preload|DevTools/.test(l)).slice(0, 5));
  await close();
}
