import { launch, BASE, sleep, clickText } from "./browser.mjs";
const out = process.argv[2];
const { page, logs, close } = await launch();
const story = "Halo, nama saya Rina Wijaya. Email rina.w@gmail.com, HP 0812 3456 7890. Saya lulusan S1 Manajemen Universitas Padjadjaran tahun 2023 dengan IPK 3,45. Saya magang di Bank BJB cabang Bandung selama 3 bulan sebagai customer service dan menangani sekitar 40 nasabah per hari. Saya juga ketua divisi acara di himpunan mahasiswa dan mengadakan seminar karier untuk 200 peserta. Saya bisa Microsoft Excel, PowerPoint, dan sedikit Canva. Bahasa Inggris saya cukup baik.";
let posted = null;
// the cv-draft request (the page sends other AI requests after it, e.g. the missing-info form)
page.on("request", (r) => { if (r.url().endsWith("/api/ai") && r.method() === "POST" && JSON.parse(r.postData() || "{}").task === "cv-draft") posted = r.postData(); });
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await clickText(page, "ID"); await sleep(200); // English is the default; this test reads Indonesian labels
  await page.click('input[type="checkbox"]'); await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mulai").click());
  await page.waitForSelector("#profile-fullName");
  await page.type("#profile-fullName", "Rina Wijaya");
  await page.type("#profile-email", "rina.w@gmail.com");
  await page.type("#profile-phone", "0812 3456 7890");
  await page.type("#profile-city", "Bandung");
  await page.type("#story", story);
  const t0 = Date.now();
  await clickText(page, "Susun draf CV");
  await page.waitForSelector('[data-testid="cv-draft"]', { timeout: 60000 });
  const tFirst = Date.now() - t0;
  // wait for streaming to finish: confirm bar appears
  await page.waitForSelector('[data-testid="confirm-summary"]', { timeout: 90000 });
  console.log("draft first visible:", tFirst, "ms | done:", Date.now() - t0, "ms");
  const body = JSON.parse(posted);
  console.log("sent to AI contains name/email/phone:", ["Rina", "Wijaya", "gmail", "3456"].filter((x) => body.text.includes(x)), "| task:", body.task, body.lang);
  const info = await page.evaluate(() => ({
    sentences: document.querySelectorAll('[data-testid="cv-draft"] .sentence').length,
    pressedAtStart: document.querySelectorAll('[data-testid="cv-draft"] button[aria-pressed="true"]').length,
    skills: document.querySelectorAll('[data-testid="cv-draft"] .chip input').length,
    skillsChecked: document.querySelectorAll('[data-testid="cv-draft"] .chip input:checked').length,
    highlights: [...document.querySelectorAll('[data-testid="cv-draft"] mark.honesty')].map((m) => m.textContent),
    missing: !!document.querySelector('[data-testid="cv-draft"] .notice-warn'),
    nameShown: document.querySelector('[data-testid="cv-draft"]').textContent.includes("[NAMA]"),
  }));
  console.log(JSON.stringify(info));
  await page.screenshot({ path: `${out}/f2-draft.png`, fullPage: true });
  // use first 3 sentences individually (confirming highlighted ones) + tick 2 skills
  let confirms = 0;
  for (let i = 0; i < 3; i++) {
    await page.evaluate((i) => [...document.querySelectorAll('[data-testid="cv-draft"] .sentence')][i].querySelector("button").click(), i);
    await sleep(150);
    const asked = await page.evaluate((i) => {
      const row = [...document.querySelectorAll('[data-testid="cv-draft"] .sentence')][i];
      const pop = row.querySelector(".confirm-pop");
      if (!pop) return null;
      const q = pop.querySelector("p").textContent;
      [...pop.querySelectorAll("button")].find((b) => /Ya, benar/.test(b.textContent)).click();
      return q;
    }, i);
    if (asked) { confirms++; if (confirms === 1) console.log("confirm asked:", asked); }
  }
  console.log("confirmations needed:", confirms, "of 3");
  await page.evaluate(() => { const c = [...document.querySelectorAll('[data-testid="cv-draft"] .chip input')]; c.slice(0, 2).forEach((x) => x.click()); });
  await sleep(300);
  console.log("confirm summary:", await page.$eval('[data-testid="confirm-summary"]', (e) => e.textContent));
  // the save bar shows while the draft is on screen, and hides at the top of the page
  await page.evaluate(() => document.querySelector(".ai-area").scrollIntoView()); await sleep(500);
  const barOnDraft = await page.$eval('[data-testid="confirm-bar"]', (e) => !e.classList.contains("bar-hidden"));
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  const barAtTop = await page.$eval('[data-testid="confirm-bar"]', (e) => !e.classList.contains("bar-hidden"));
  console.log("save bar visible on draft:", barOnDraft, "| visible at top (covering buttons):", barAtTop);
  await page.evaluate(() => document.querySelector(".ai-area").scrollIntoView()); await sleep(500);
  await clickText(page, "Simpan CV"); await sleep(1000);
  const cv = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv);
  const count = cv.experiences.reduce((n, e) => n + e.bullets.length, 0) + cv.education.reduce((n, e) => n + e.details.length, 0) + (cv.summary ? cv.summary.split(/(?<=[.!?])\s+/).length : 0) + (cv.headline ? 1 : 0) + cv.extras.reduce((n, x) => n + x.items.length, 0);
  console.log("after save ->", new URL(page.url()).pathname, "| sentences in CV:", count, "| skills:", cv.skills);
} finally {
  console.log("console errors:", logs.slice(0, 6));
  await close();
}
