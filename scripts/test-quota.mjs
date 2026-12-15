// Q: AI quota resilience. Needs a server started with AI_MOCK=fallback or AI_MOCK=quota (no real
// AI calls). Usage: node scripts/test-quota.mjs fallback|quota
import { launch } from "./browser.mjs";
import { BASE, countRequests, openAsk, seedUser, sleep } from "./ask-helpers.mjs";

const mode = process.argv[2] || "fallback";
const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
const n = countRequests(page);
const check = (label, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
const ROOT = '[data-testid="ask-panel"]';

async function ask(q) {
  await page.evaluate(() => (document.querySelector('[data-testid="ask-input"]').value = ""));
  await page.type('[data-testid="ask-input"]', q);
  await page.click('[data-testid="ask-send"]');
  await page.waitForFunction((r) => {
    const s = document.querySelector(`${r} [data-testid="chain-screen"]`) || document.querySelector(`${r} .ai-screen`);
    return s && s.dataset.streaming === "0" && (s.querySelector('[data-testid="ai-resting"], .notice-danger') || s.dataset.components);
  }, { timeout: 60000, polling: 300 }, ROOT);
  await sleep(500);
  // open "How this screen was built"
  await page.evaluate((r) => [...document.querySelectorAll(`${r} .built-btn`)].at(-1)?.click(), ROOT);
  await sleep(300);
  return page.evaluate((r) => {
    const all = [...document.querySelectorAll(`${r} .ai-screen`)];
    const s = all.at(-1);
    const get = (k) => s.querySelector(`[data-built="${k}"]`)?.innerText ?? "";
    const visible = [...s.childNodes].filter((c) => !c.classList?.contains("built-with")).map((c) => c.innerText ?? "").join(" ");
    return { model: get("model"), source: get("source"), tried: get("tried"), technical: get("technical"), resting: !!s.querySelector('[data-testid="ai-resting"]'), cache: s.dataset.cache, label: s.querySelector('[data-testid="ai-label"]')?.innerText ?? "", visible };
  }, ROOT);
}

try {
  await page.setViewport({ width: 1440, height: 1000 });
  await seedUser(page, "saved-jobs");
  await page.goto(`${BASE}/jobs`, { waitUntil: "networkidle0" });
  await openAsk(page);
  const a = await ask("Compare my saved jobs");
  if (mode === "fallback") {
    check("limit hit → another free model answered", a.model === "google/gemini-4-hydrogen-free", `model: ${a.model}`);
    check("skipped models listed in 'How this screen was built'", /gemini-3\.6-flash-free/.test(a.tried) && /gemini-3\.1-pro-free/.test(a.tried), a.tried.replace(/\n/g, " | ").slice(0, 200));
    check("label: Built by AI for you · N components", /Built by AI for you · \d+ components/.test(a.label), a.label);
    check("source: new", /new/.test(a.source), a.source);
    const before = n.ai;
    // same question and same data again → from this browser's cache
    await page.evaluate((r) => document.querySelector(`${r} [data-testid="chain-back"]`)?.click(), ROOT);
    const b = await ask("Compare my saved jobs");
    check("same request again → saved copy, no AI call", n.ai === before && b.cache === "1", `AI requests +${n.ai - before}; source: ${b.source}`);
  } else {
    check("all models refused → friendly 'AI is resting' card", a.resting, a.visible.slice(0, 160).replace(/\n/g, " "));
    check("no raw error outside the build panel", !/promotion_blocked|429|console\.thesys/.test(a.visible));
    check("technical error inside the build panel", /promotion_blocked/.test(a.technical), a.technical.slice(0, 100));
    await page.screenshot({ path: `${process.argv[3] || ".test-build"}/q-resting.png` });
  }
  console.log(`requests: /api/ai ${n.ai} (mock, no real AI)`);
} finally {
  console.log("console errors:", logs.filter((l) => !/preload|DevTools/.test(l)).slice(0, 5));
  await close();
}
