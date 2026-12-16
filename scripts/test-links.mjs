// Profile links: suggested fields on Story and Edit, the "missing info" form asks for them and
// saves them to the profile, and the link never appears in what is sent to the AI.
// Run against a server started with AI_MOCK=ok (no real AI calls).
import { launch, BASE, sleep } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";
const out = process.argv[2] || ".test-build";
const { page, close } = await launch();
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const sent = [];
page.on("request", (r) => { if (r.url().endsWith("/api/ai")) sent.push(r.postData() ?? ""); });
try {
  // A data analyst: LinkedIn + GitHub suggested
  await seedUser(page, "has-cv", { lang: "en" });
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("iwantwork-data"));
    v.state.cv.headline = "Data Analyst";
    v.state.cv.skills = ["SQL", "Python", "Excel"];
    v.state.cv.summary = "Analyst. Improved reporting by [percentage].";
    localStorage.setItem("iwantwork-data", JSON.stringify(v));
  });
  await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid=edit-links]");
  const fields = await page.$$eval("[data-testid=edit-links] [data-link]", (e) => e.map((x) => x.dataset.link));
  const tags = await page.$$eval("[data-testid=edit-links] .link-suggested", (e) => e.length);
  check(fields.join() === "linkedin,github" && tags === 2, `Edit suggests LinkedIn + GitHub for a Data Analyst: ${fields} (${tags} tags), fields stay empty`);
  check((await page.$$eval("[data-testid=edit-links] input", (i) => i.map((x) => x.value).join(""))) === "", "suggested fields are not filled in automatically");
  await page.click("[data-add-link=portfolio]");
  check(!!(await page.$("[data-link=portfolio]")), "'+ Portfolio' adds a field");
  // open the fill form (CV check → Fill the blanks)
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Fill the blanks/.test(b.textContent))?.click());
  await page.waitForSelector("[data-field='link:github']", { timeout: 30000 }).catch(() => null);
  const formLinks = await page.$$eval("[data-field^='link:']", (e) => e.map((x) => x.dataset.field));
  check(formLinks.includes("link:linkedin") && formLinks.includes("link:github"), `missing-info form asks for the links: ${formLinks}`);
  await page.type("[data-field='link:github'] input", "github.com/rina-data");
  await page.click("[data-testid=fill-cv]");
  await sleep(300);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.profile.links);
  check(stored?.github === "github.com/rina-data", `Fill saves the link to the profile: ${JSON.stringify(stored)}`);
  check((await page.$eval("#link-github", (i) => i.value)) === "github.com/rina-data", "the Links card shows the saved link");

  // A designer on Story: LinkedIn + portfolio + Behance + Dribbble
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("iwantwork-data"));
    v.state.cv.headline = "UI/UX Designer";
    v.state.cv.skills = ["Figma"];
    localStorage.setItem("iwantwork-data", JSON.stringify(v));
  });
  await page.goto(BASE + "/story", { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid=links-fields]");
  const story = await page.$$eval("[data-testid=links-fields] [data-link]", (e) => e.map((x) => x.dataset.link));
  check(["linkedin", "portfolio", "behance", "dribbble", "github"].every((k) => story.includes(k)), `Story for a designer (GitHub already filled): ${story}`);
  // the link typed in the story is hidden from the AI
  await page.$eval("#story", (t) => (t.value = ""));
  await page.type("#story", "I design apps. My work is at github.com/rina-data and https://www.behance.net/rina-ui and I led a team of 3.");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /See what is sent|Lihat yang dikirim/.test(b.textContent))?.click());
  const preview = await page.$eval("[data-testid=sent-preview]", (e) => e.textContent);
  check(!/github\.com|behance\.net/.test(preview) && preview.includes("[LINK]"), `sent preview hides links: "${preview.slice(0, 90)}…"`);
  check(sent.every((b) => !b.includes("rina-data") && !b.includes("behance.net/rina")), `no AI request contained a link (${sent.length} requests)`);
  await page.screenshot({ path: `${out}/links-story.png`, fullPage: false });
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
