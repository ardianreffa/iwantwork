// Saved AI screens (AI_MOCK=ok server): a copy from another library version is dropped; a copy that shows
// nothing is forgotten and the screen is built again, once; if it is still empty there is a message with a
// button, never a blank panel and never a loop of AI calls. Example panel: the design page's template advice.
// Usage: BASE_URL=http://localhost:3100 node scripts/test-ai-cache.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
let aiCalls = 0;
let breakAnswers = false;
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (r.url().endsWith("/api/ai") && r.method() === "POST") {
    aiCalls++;
    if (breakAnswers) return r.respond({ status: 200, contentType: "text/plain", body: "this is not a program" });
  }
  r.continue();
});
const panel = () => page.$eval('[data-testid="proactive-design-advice"]', (e) => ({ text: e.innerText, kids: e.querySelectorAll(".ai-screen > *").length })).catch(() => null);
const cache = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-ai-cache") || "{}"));
async function waitContent(timeout = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const p = await panel();
    if (p && /Templates for your goal|Template untuk tujuanmu/.test(p.text) && /Use this template|Pakai template/.test(p.text)) return p;
    await sleep(300);
  }
  return null;
}
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "en", template: "boldname" });
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-ai-cache"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seed);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  check(!!(await waitContent()), "first visit: the screen is built (mock AI)");
  let c = await cache();
  const keys = Object.keys(c).filter((k) => k.startsWith("template-advice"));
  check(keys.length === 1 && !!c[keys[0]].v, `the saved copy carries a library version (${c[keys[0]]?.v})`);
  const good = c[keys[0]].program;

  // ---- same version: served from the saved copy, no AI call
  aiCalls = 0;
  await page.reload({ waitUntil: "networkidle0" });
  check(!!(await waitContent()) && aiCalls === 0, `reload: shown from the saved copy, ${aiCalls} AI calls`);

  // ---- an old copy (no / other version) is dropped and the screen built again
  for (const v of [undefined, "old-library-1"]) {
    await page.evaluate((v) => {
      const c = JSON.parse(localStorage.getItem("iwantwork-ai-cache"));
      for (const k of Object.keys(c)) v === undefined ? delete c[k].v : (c[k].v = v);
      localStorage.setItem("iwantwork-ai-cache", JSON.stringify(c));
    }, v);
    aiCalls = 0;
    await page.reload({ waitUntil: "networkidle0" });
    const p = await waitContent();
    c = await cache();
    check(!!p && aiCalls === 1 && Object.values(c).every((e) => e.v && e.v !== "old-library-1"), `copy with version ${v ?? "none"}: dropped, built again (${aiCalls} AI call), the new copy has the current version`);
  }

  // ---- a current-version copy that shows nothing: forgotten, built again once, content comes back
  for (const bad of ['root = Col([NoSuchComponent("x")])', "this is not a program", 'root = Col([card])\ncard = TemplateAdvice(1, 2, 3, 4)']) {
    await page.evaluate((bad) => {
      const c = JSON.parse(localStorage.getItem("iwantwork-ai-cache"));
      for (const k of Object.keys(c)) c[k].program = bad;
      localStorage.setItem("iwantwork-ai-cache", JSON.stringify(c));
    }, bad);
    aiCalls = 0;
    await page.reload({ waitUntil: "networkidle0" });
    const p = await waitContent(40000);
    c = await cache();
    check(!!p && aiCalls === 1 && Object.values(c).every((e) => e.program !== bad), `broken copy (${bad.slice(0, 30)}…): shown empty at most a moment, rebuilt once, content is back (${aiCalls} AI call)`);
  }

  // ---- still unreadable after the rebuild: a message with a button, no loop
  await page.evaluate(() => {
    const c = JSON.parse(localStorage.getItem("iwantwork-ai-cache"));
    for (const k of Object.keys(c)) c[k].program = "this is not a program";
    localStorage.setItem("iwantwork-ai-cache", JSON.stringify(c));
  });
  breakAnswers = true;
  aiCalls = 0;
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="ai-screen-empty"]', { timeout: 20000 });
  await sleep(3000);
  check(aiCalls === 1 && !!(await page.$('[data-testid="ai-screen-rebuild"]')), `still empty after the rebuild: a message with "Build it again", ${aiCalls} AI call and no loop`);
  breakAnswers = false;
  await page.click('[data-testid="ai-screen-rebuild"]');
  check(!!(await waitContent(40000)), "pressing the button builds the screen properly");
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
