// Shared helpers for the OpenUI tests (Ask iwantwork, chains, Today). Fictional user data.
import fs from "node:fs";

import { BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

export const JOBS = JSON.parse(fs.readFileSync(new URL("./fixtures/jobs-id.json", import.meta.url), "utf8"));

/**
 * Writes a user into localStorage. stage: "new" (consent, no CV), "has-cv", "saved-jobs"
 * (CV + 3 saved jobs + a tailored CV + recent search results).
 */
export async function seedUser(page, stage, extra = {}) {
  const base = seedState({ lang: "en", ...extra });
  if (stage === "new") base.state.cv = null;
  if (stage === "saved-jobs") {
    const tailoredCv = structuredClone(base.state.cv);
    tailoredCv.experiences[0].bullets.push("Answered customer questions by phone and email at the front desk.");
    tailoredCv.skills.push("Komunikasi");
    base.state.tailored = [{ id: "tv1", createdAt: "2026-12-14T10:00:00.000Z", jobTitle: JOBS[1].title, company: JOBS[1].company, jobLink: JOBS[1].link, cv: tailoredCv }];
  }
  const jobs = {
    state: {
      search: stage === "saved-jobs" ? { keywords: ["customer service"], country: "id", location: "Jakarta" } : null,
      result: stage === "saved-jobs" ? { jobs: JOBS, notices: [] } : null,
      cache: {},
      analysis: Object.fromEntries(JOBS.map((j) => [j.id, `root = Col([HonestNote("source", "Seeded analysis for the test (no AI call).")])`])),
      analysisMeta: {},
      saved: stage === "saved-jobs" ? JOBS.slice(0, 3) : [],
      seen: {},
    },
    version: 0,
  };
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate(
    (data, jobsState) => {
      localStorage.clear();
      localStorage.setItem("iwantwork-data", JSON.stringify(data));
      localStorage.setItem("iwantwork-jobs", JSON.stringify(jobsState));
    },
    base,
    jobs,
  );
}

/** Opens the Ask panel (retries until the page is hydrated). */
export async function openAsk(page) {
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => document.querySelector('[data-testid="ask-open"]')?.click());
    if (await page.waitForSelector('[data-testid="ask-panel"]', { timeout: 3000 }).catch(() => null)) return;
  }
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.lang);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^(ID|EN)$/.test(b.textContent.trim())).click());
  await sleep(800);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.lang);
  console.log("DIAG lang button works:", before !== after, "| scripts:", await page.evaluate(() => [...document.scripts].filter((s) => /ask-panel|ask_panel/.test(s.src)).length));
  const state = await page.evaluate(() => ({ button: !!document.querySelector('[data-testid="ask-open"]'), url: location.href, text: document.body.innerText.slice(0, 300) }));
  throw new Error("Ask panel did not open: " + JSON.stringify(state));
}

/** Counts browser requests to /api/ai (= AI calls) and /api/jobs. */
export function countRequests(page) {
  const n = { ai: 0, jobsApi: 0 };
  page.on("request", (r) => {
    if (r.method() !== "POST") return;
    if (r.url().endsWith("/api/ai")) n.ai++;
    if (r.url().endsWith("/api/jobs")) n.jobsApi++;
  });
  return n;
}

/** Waits until the chain in `root` shows a finished screen at position > before. */
export async function waitForScreen(page, rootSel, before, timeout = 120000) {
  await page.waitForFunction(
    (sel, b) => {
      const c = document.querySelector(`${sel} .chain`);
      if (!c) return false;
      const [at] = (c.dataset.position || "0/0").split("/").map(Number);
      const s = c.querySelector('[data-testid="chain-screen"]');
      return at > b && s && s.dataset.streaming === "0";
    },
    { timeout, polling: 500 },
    rootSel,
    before,
  );
  await sleep(1200);
}

export async function chainPos(page, rootSel) {
  return page.evaluate((sel) => Number((document.querySelector(`${sel} .chain`)?.dataset.position || "0/0").split("/")[0]), rootSel);
}

/** What the current screen in `rootSel` shows: components, parse errors, error notice. */
export async function screenInfo(page, rootSel) {
  return page.evaluate((sel) => {
    const s = document.querySelector(`${sel} [data-testid="chain-screen"]`);
    return {
      components: (s?.dataset.components || "").split(",").filter(Boolean),
      parseErrors: Number(s?.querySelector('[data-testid="built-with"]')?.dataset.parseErrors || 0),
      error: s?.querySelector(".notice-danger")?.textContent || "",
      missingJobs: s?.querySelectorAll("[data-job-missing]").length || 0,
      text: (s?.innerText || "").slice(0, 400).replace(/\n+/g, " | "),
    };
  }, rootSel);
}

/** All programs stored in this browser's chains (for the parser check). */
export async function storedPrograms(page) {
  return page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem("iwantwork-screens") || "{}").state || { chains: {} };
    return Object.entries(st.chains).flatMap(([scope, c]) => c.list.map((s, i) => ({ label: `${scope}#${i + 1} ${s.meta.question.slice(0, 60)}`, program: s.program })));
  });
}

export { BASE, sleep };
