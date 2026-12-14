// Feature 6 + 7: job search (API mocked with saved real results, so no quota is used) and
// the job detail screen with a tailored CV (uses the AI). Needs the dev server.
import fs from "node:fs";
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const fixture = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], "utf8")) : { jobs: [], notices: [] };
// one posting with warning signs, to check the labels
fixture.jobs.push({
  id: "fake-1", title: "Admin Online Kerja Dari Rumah", company: "", location: "Jakarta", postedAt: "2026-12-10", platform: "Contoh",
  sources: ["jooble"], salary: "", hasEmail: false, link: "https://example.com/job",
  description: "Dibutuhkan admin online. Wajib transfer biaya pendaftaran Rp150.000. Hubungi WhatsApp 0812 1111 2222.",
});
fixture.jobs.unshift({
  id: "fake-2", title: "Event Coordinator", company: "PT Contoh Acara", location: "Bandung", postedAt: "2026-12-12", platform: "Contoh",
  sources: ["jsearch"], salary: "IDR 6.000.000 / month", hasEmail: true, link: "https://example.com/event",
  description: "We need an Event Coordinator with public speaking, stakeholder coordination and customer service skills. Must handle seminars and committees. Apply via our website.",
});
const { page, logs, close } = await launch();
const sent = [];
try {
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.url().endsWith("/api/jobs")) { sent.push(r.postData()); return r.respond({ status: 200, contentType: "application/json", body: JSON.stringify(fixture) }); }
    r.continue();
  });
  await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => { localStorage.clear(); localStorage.setItem("iwantwork-data", JSON.stringify(s)); }, seedState());
  await page.goto(BASE + "/lowongan", { waitUntil: "networkidle0" }); await sleep(600);
  console.log("suggested chips:", await page.$$eval('[data-testid="job-search"] .chip', (c) => c.map((x) => x.textContent.trim())));
  const clickBtn = (text) => page.evaluate((t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === t).click(), text);
  await clickBtn("Cari lowongan"); await sleep(800);
  const cards = await page.$$eval('[data-testid="job-card"]', (cs) => cs.map((c) => ({
    title: c.querySelector("h2").textContent, text: c.textContent,
    apply: c.querySelector('a[target="_blank"]')?.textContent, rel: c.querySelector('a[target="_blank"]')?.rel,
  })));
  console.log("cards:", cards.length, "| first:", cards[0]?.title, "|", cards[0]?.text.match(/\d+%/)?.[0], "|", cards[0]?.apply, cards[0]?.rel);
  console.log("'Gaji tidak disebutkan' shown:", cards.some((c) => c.text.includes("Gaji tidak disebutkan")));
  const fake = cards.find((c) => c.title.startsWith("Admin Online"));
  console.log("fake job labels:", fake.text.match(/! [^!✓]+/g));
  console.log("labels note:", await page.evaluate(() => document.body.innerText.includes("bukan vonis asli atau palsu")));
  console.log("sent to /api/jobs:", sent[0], "| has name/email/phone:", /Rina|rina\.w|0812/.test(sent[0]));
  await clickBtn("Cari lowongan"); await sleep(400);
  console.log("second identical search -> API requests:", sent.length, "| cache badge:", await page.evaluate(() => document.body.innerText.includes("tidak memakai kuota")));
  await page.screenshot({ path: `${process.argv[2]}/b-list.png` });

  // detail of the best match
  await page.evaluate((id) => [...document.querySelectorAll('[data-testid="job-card"] a.btn-primary')].find((a) => !id || a.href.includes(id)).click(), process.env.JOB_ID || "");
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector('[data-testid="job-analysis"] [data-keyword], [data-testid="job-analysis"] svg'), { timeout: 90000 });
  await page.waitForFunction(() => !document.querySelector('[data-testid="job-analysis"] .iww-dot') && [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Analisis ulang")), { timeout: 90000 });
  console.log("analysis done in", Date.now() - t0, "ms | radar:", !!(await page.$('[data-testid="job-analysis"] svg')), "| keyword chips:", await page.$$eval("[data-keyword]", (b) => b.map((x) => x.dataset.keyword)));
  console.log("checklist:", await page.$eval('[data-testid="job-checklist"]', (e) => e.innerText.replace(/\n+/g, " | ")));
  await page.screenshot({ path: `${process.argv[2]}/b-detail.png`, fullPage: true });
  const chip = await page.$("[data-keyword]");
  if (chip) {
    await chip.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="keyword-suggestion"], [data-testid="skill-gap"]'), { timeout: 90000 });
    await sleep(4000);
    const sug = await page.$$eval('[data-testid="keyword-suggestion"]', (s) => s.map((x) => x.innerText.replace(/\n+/g, " | ")));
    const gap = await page.$$eval('[data-testid="skill-gap"]', (s) => s.map((x) => x.innerText.replace(/\n+/g, " | ")));
    console.log("suggestions:", sug, "| honest advice:", gap);
    if (sug.length) {
      await page.evaluate(() => document.querySelector('[data-testid="keyword-suggestion"] button').click()); await sleep(200);
      const asked = await page.evaluate(() => { const p = document.querySelector(".confirm-pop"); if (!p) return null; const q = p.querySelector("p").textContent; [...p.querySelectorAll("button")].find((b) => /Ya, benar/.test(b.textContent)).click(); return q; });
      console.log("confirm:", asked ?? "not needed");
      await sleep(300);
    }
  }
  console.log("changes:", await page.$eval('[data-testid="tailor-panel"]', (e) => e.innerText.replace(/\n+/g, " | ")));
  const baseBefore = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("iwantwork-data")).state.cv));
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="tailor-panel"] button')].find((b) => b.textContent.startsWith("Simpan sebagai")).click()); await sleep(500);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
  console.log("saved versions:", st.tailored.map((x) => `${x.jobTitle} @ ${x.company}`), "| base CV unchanged:", JSON.stringify(st.cv) === baseBefore);
  await page.click('[data-testid="download-tailored"]'); await sleep(2500);
  console.log("design page:", new URL(page.url()).pathname + new URL(page.url()).search, "| banner:", await page.$eval('[data-testid="tailored-banner"]', (e) => e.innerText.split("\n")[0]).catch(() => "none"));
  await page.goto(BASE + "/lowongan", { waitUntil: "networkidle0" }); await sleep(500);
  page.on("dialog", (d) => d.accept());
  console.log("list shows:", await page.$eval('[data-testid="tailored-list"]', (e) => e.innerText.replace(/\n+/g, " | ")));
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="tailored-list"] button')].find((b) => b.textContent === "Hapus").click()); await sleep(400);
  console.log("after delete:", await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.tailored.length));
} finally {
  console.log("console errors:", logs.slice(0, 5));
  await close();
}
