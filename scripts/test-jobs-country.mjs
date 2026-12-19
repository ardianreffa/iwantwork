// Jobs page: five countries, Country and Location filled from the CV (server with AI_MOCK=ok; /api/jobs is stubbed: no job-API calls).
// Usage: BASE_URL=http://localhost:3100 node scripts/test-jobs-country.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const bodies = [];
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (r.url().endsWith("/api/jobs") && r.method() === "POST") {
    bodies.push(JSON.parse(r.postData() || "{}"));
    return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ jobs: [], notices: [] }) });
  }
  r.continue();
});
async function open(profile, format = "id") {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const seed = seedState({ lang: "id", format });
  Object.assign(seed.state.profile, profile);
  await page.evaluate((s) => (localStorage.removeItem("iwantwork-jobs"), localStorage.setItem("iwantwork-data", JSON.stringify(s))), seed);
  await page.goto(BASE + "/jobs", { waitUntil: "networkidle0" });
  await page.waitForSelector("#job-loc");
  await sleep(400);
  return page.evaluate(() => ({ on: [...document.querySelectorAll('.chip[aria-pressed="true"]')].map((e) => e.textContent.trim()), loc: document.querySelector("#job-loc").value, chips: [...document.querySelectorAll(".chip[aria-pressed]")].map((e) => e.textContent.trim()) }));
}
try {
  let s = await open({ city: "Jakarta Selatan", address: "Jl. Merdeka No. 10, Jakarta Selatan" });
  check(["Indonesia", "Amerika", "Filipina", "Malaysia", "Singapura"].every((c) => s.chips.includes(c)), `five countries offered: ${s.chips.filter((c) => /Indonesia|Amerika|Filipina|Malaysia|Singapura/.test(c)).join(", ")}`);
  check(s.on.includes("Indonesia") && s.loc === "Jakarta", `Jakarta Selatan → Indonesia, "${s.loc}"`);
  s = await open({ city: "Quezon City", address: "" }, "intl");
  check(s.on.includes("Filipina") && s.loc === "Quezon City", `Quezon City → Filipina, "${s.loc}"`);
  s = await open({ city: "Kuala Lumpur", address: "" }, "intl");
  check(s.on.includes("Malaysia") && s.loc === "Kuala Lumpur", `Kuala Lumpur → Malaysia`);
  s = await open({ city: "Singapore", address: "" }, "intl");
  check(s.on.includes("Singapura") && s.loc === "Singapore", `Singapore → Singapura`);
  // searching sends the country; switching country drops the CV's own place
  await page.evaluate(() => [...document.querySelectorAll(".chip")].find((e) => e.textContent.trim() === "Malaysia").click());
  await sleep(200);
  check((await page.$eval("#job-loc", (e) => e.value)) === "", "switching to another country clears the place that belongs to the CV's country");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^(Cari|Search)/.test(b.textContent.trim()) && b.classList.contains("btn-primary")).click());
  await sleep(1200);
  check(bodies.at(-1)?.country === "my", `the search asks for country "${bodies.at(-1)?.country}"`);
  await page.evaluate(() => [...document.querySelectorAll(".chip")].find((e) => e.textContent.trim() === "Singapura").click());
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /^(Cari|Search)/.test(b.textContent.trim()) && b.classList.contains("btn-primary")).click());
  await sleep(1200);
  check(bodies.at(-1)?.country === "sg", `…and Singapore: "${bodies.at(-1)?.country}"`);
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
}
const errs = logs.filter((l) => !/favicon|DevTools|preload/.test(l));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
