// With English chosen, no Indonesian UI text may show on any page (the CV itself is English here).
import { launch, BASE, sleep } from "./browser.mjs";
import { seedState } from "./seed.mjs";

const enCv = {
  headline: "Customer Service Officer",
  summary: "Management graduate with customer service internship experience at a bank. Served about 40 customers a day.",
  experiences: [{ id: "exp1", role: "Customer Service Intern", organization: "Example Bank", period: "Jan 2023 - Mar 2023", location: "Bandung", bullets: ["Served about 40 customers a day at the front desk.", "Helped customers open accounts and fill in forms."] }],
  education: [{ id: "edu1", degree: "BA Management", school: "Example University", period: "2023", details: ["GPA 3.45"] }],
  skills: ["Customer Service", "Microsoft Excel"],
  extras: [{ id: "a1", title: "Activities", kind: "activities", items: ["Led the events team of the student association."] }],
  order: ["summary", "experience", "education", "skills", "activities"],
};
const WORDS = ["yang", "dan", "kamu", "untuk", "dengan", "Simpan", "Unduh", "Lowongan", "Pengalaman", "Pendidikan", "Keahlian", "Ringkasan", "Kegiatan", "Proyek", "belum", "tidak", "Tidak", "Tanggal", "bulan", "Cari", "Pilih", "Lihat", "Hapus", "Ceritakan", "Desain", "Cerita", "Wawancara", "Privasi", "Mulai", "lahir", "Kembali", "Bahasa Indonesia"];
const { page, logs, close } = await launch({ width: 1440, height: 1000 });
const found = {};
try {
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), seedState({ lang: "en", cv: enCv, profile: { fullName: "Rina Wijaya", email: "rina@example.com", phone: "0812 3456 7890", city: "Bandung", address: "", birthDate: "", photo: "" }, userTexts: [], storyDraft: "", template: "classic" }));
  for (const path of ["/", "/story", "/edit", "/design", "/jobs", "/today", "/jobs#ask"]) {
    await page.goto(BASE + path.replace("#ask", ""), { waitUntil: "networkidle0" }); await sleep(1500);
    if (path === "/today") await page.waitForFunction(() => document.querySelector('[data-testid="chain-screen"]')?.dataset.streaming === "0", { timeout: 90000, polling: 500 }).catch(() => {});
    if (path.endsWith("#ask")) {
      for (let i = 0; i < 10 && !(await page.$('[data-testid="ask-panel"]')); i++) { await page.evaluate(() => document.querySelector('[data-testid="ask-open"]')?.click()); await sleep(800); }
    }
    const text = await page.evaluate(() => document.querySelector(".app-root").innerText);
    const hits = WORDS.filter((w) => new RegExp(`(^|[^\\p{L}])${w}([^\\p{L}]|$)`, "u").test(text));
    if (hits.length) found[path] = hits;
  }
  console.log("Indonesian words with EN chosen:", Object.keys(found).length ? JSON.stringify(found) : "none");
} finally {
  console.log("console errors:", logs.slice(0, 5));
  await close();
}
