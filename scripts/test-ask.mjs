// O7: ten different questions in "Ask iwantwork" on different pages. Records which components the
// AI chose for each, checks the parser, real job ids, and that no personal data is sent.
// Uses the AI (10 calls) and at most one real job search (searchJobs tool). Needs the dev server.
import fs from "node:fs";

import { launch } from "./browser.mjs";
import { BASE, chainPos, countRequests, openAsk, JOBS, screenInfo, seedUser, sleep, storedPrograms, waitForScreen } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const detail = `/jobs/detail?id=${JOBS[1].id}`;
const QUESTIONS = [
  ["/jobs", "Compare my saved jobs"],
  [detail, "Why is my match score low?"],
  [detail, "What should I prepare for this interview?"],
  [detail, "Write a WhatsApp message to apply"],
  ["/edit", "What is still missing in my CV?"],
  ["/edit", "Find admin jobs in Jakarta for my CV"],
  ["/design", "Compare my CV versions"],
  ["/jobs", "Which of my saved jobs fits me best?"],
  ["/story", "Show my progress"],
  ["/edit", "I don't have SQL yet. How can I learn it honestly?"],
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(",").map(Number) : null;

const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 400)));
const n = countRequests(page);
const sentBodies = [];
page.on("request", (r) => r.url().endsWith("/api/ai") && r.method() === "POST" && sentBodies.push(r.postData() || ""));
const rows = [];
try {
  await page.setViewport({ width: 1440, height: 1000 });
  await seedUser(page, "saved-jobs");
  for (const [i, [path, q]] of QUESTIONS.entries()) {
    if (ONLY && !ONLY.includes(i + 1)) continue;
    await page.goto(BASE + path, { waitUntil: "networkidle0" });
    await sleep(800);
    await openAsk(page);
    const before = await chainPos(page, '[data-testid="ask-panel"]');
    await page.type('[data-testid="ask-input"]', q);
    const t0 = Date.now();
    await page.click('[data-testid="ask-send"]');
    try {
      await waitForScreen(page, '[data-testid="ask-panel"]', before);
    } catch {
      rows.push({ n: i + 1, page: path.split("?")[0], q, components: [], parseErrors: -1, error: "timeout" });
      continue;
    }
    const info = await screenInfo(page, '[data-testid="ask-panel"]');
    const tools = await page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem("iwantwork-screens")).state.chains.ask;
      return st.list[st.at].meta.tools.map((t) => `${t.name}(${(t.input?.keywords || []).join("+")}${t.input?.location ? " @" + t.input.location : ""}) → ${t.results ?? t.error}`);
    });
    rows.push({ n: i + 1, page: path.split("?")[0], q, ...info, tools, ms: Date.now() - t0 });
    console.log(`#${i + 1} [${path.split("?")[0]}] "${q}" → ${info.components.join(", ")} | tools: ${tools.join("; ") || "-"} | parse errors: ${info.parseErrors} | missing jobs: ${info.missingJobs}${info.error ? " | ERROR: " + info.error : ""} | ${Math.round((Date.now() - t0) / 1000)} s`);
    if (i === 3) await page.screenshot({ path: `${out}/o4-ask-pack.png` });
    if (i === 0) await page.screenshot({ path: `${out}/o4-ask-compare.png` });
    if (i === 5) await page.screenshot({ path: `${out}/o4-ask-search.png` });
  }
  // the "How this screen was built" panel of the last screen
  const panel = await page.$('[data-testid="ask-panel"] .built-btn');
  if (panel) {
    await panel.click();
    await sleep(400);
    console.log("built-with:", await page.$eval('[data-testid="ask-panel"] .built-facts', (e) => e.innerText.replace(/\n+/g, " | ").slice(0, 400)));
    await page.screenshot({ path: `${out}/o6-built.png` });
  }
  const programs = await storedPrograms(page);
  fs.writeFileSync(`${out}/ask-programs.json`, JSON.stringify(programs, null, 1));
  fs.writeFileSync(`${out}/ask-rows.json`, JSON.stringify(rows, null, 1));
  const pii = sentBodies.filter((b) => /Rina|Wijaya|rina\.w@|0812 3456|Merdeka No|12 Maret 1999/.test(b)).length;
  const distinct = new Set(rows.map((r) => r.components.join(","))).size;
  console.log(`requests: AI ${n.ai}, /api/jobs ${n.jobsApi} | personal data in requests: ${pii} | distinct layouts: ${distinct}/${rows.length}`);
} finally {
  console.log("console errors:", logs.filter((l) => !/Download the React DevTools/.test(l)).slice(0, 5));
  await close();
}
