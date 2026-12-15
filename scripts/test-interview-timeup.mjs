// W5: when the interview time runs out, the interview closes politely and the summary follows.
// The browser clock is moved forward instead of waiting 5 minutes. Uses the AI (2-3 calls).
import { launch } from "./browser.mjs";
import { BASE, JOBS, seedUser, sleep } from "./ask-helpers.mjs";

const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
// a controllable clock: window.__skew milliseconds are added to Date.now()
await page.evaluateOnNewDocument(() => {
  const real = Date.now.bind(Date);
  window.__skew = 0;
  Date.now = () => real() + window.__skew;
});
try {
  await page.setViewport({ width: 1440, height: 1100 });
  await seedUser(page, "saved-jobs");
  await page.goto(`${BASE}/interview?job=${JOBS[1].id}`, { waitUntil: "networkidle0" });
  await page.click('[data-testid="iv-read-aloud"]');
  await page.click('[data-testid="iv-start"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled && document.querySelector('[data-testid="iv-screen"]')?.dataset.streaming === "0", { timeout: 120000, polling: 500 });
  await page.type('[data-testid="iv-answer"]', "At Bank BJB I answered customer questions at the front desk, about 40 customers a day. I want this role to use English with customers every day.");
  // time runs out while the answer is still unsent: it must be kept and the interview closed
  await page.evaluate(() => (window.__skew = 6 * 60 * 1000));
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-testid="iv-summary"]');
    return s && s.dataset.streaming === "0" && /InterviewSummary/.test(s.dataset.components || "");
  }, { timeout: 120000, polling: 500 });
  await sleep(800);
  const info = await page.evaluate(() => {
    const s = document.querySelector('[data-testid="iv-summary"]');
    const st = JSON.parse(localStorage.getItem("iwantwork-interviews")).state.sessions[0];
    return {
      goodbye: s.querySelector('[data-transition="closing"]')?.textContent ?? "",
      components: s.dataset.components,
      answerKept: st.turns.some((t) => /front desk/.test(t.answer)),
      endedAt: !!st.endedAt,
    };
  });
  console.log(`${info.goodbye && info.answerKept ? "PASS" : "FAIL"} time up → polite close + summary — goodbye: ${info.goodbye.slice(0, 160)} | unsent answer kept: ${info.answerKept} | ${info.components}`);
} finally {
  console.log("console errors:", logs.filter((l) => !/preload|DevTools/.test(l)).slice(0, 5));
  await close();
}
