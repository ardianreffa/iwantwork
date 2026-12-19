// Design: "Find jobs that fit your CV →" sits in the page flow under the preview (not fixed to the
// screen corner, where system notifications hide it), aligned with the content container; the
// "← Back to edit" is the one link at the top (no second floating copy). 1280, 1366, 1440 px, EN + ID,
// an ATS template (classic, full PDF preview) and a creative one (editor). Usage: node scripts/test-design-next.mjs
import { launch, BASE, sleep } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";
const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
try {
  for (const [lang, text] of [["en", "Find jobs that fit your CV →"], ["id", "Cari lowongan yang cocok dengan CV-mu →"]])
    for (const [w, h] of [[1280, 800], [1366, 768], [1440, 900]])
      for (const template of ["classic", "boldname"]) {
        await page.setViewport({ width: w, height: h });
        await seedUser(page, "has-cv", { lang });
        await page.evaluate((t) => { const d = JSON.parse(localStorage.getItem("iwantwork-data")); d.state.template = t; localStorage.setItem("iwantwork-data", JSON.stringify(d)); }, template);
        await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
        await page.waitForSelector("[data-testid=to-jobs]");
        await sleep(600);
        await page.$eval("[data-testid=to-jobs]", (e) => e.scrollIntoView({ block: "center" }));
        await sleep(300);
        const r = await page.evaluate(() => {
          const box = (s) => document.querySelector(s)?.getBoundingClientRect().toJSON();
          const next = document.querySelector("[data-testid=to-jobs]");
          return { next: box("[data-testid=to-jobs]"), page: box("main.page"), col: box(".split-design > .sticky"), back: box("[data-testid=back-to-edit]"), fixed: getComputedStyle(next).position === "fixed", text: next.innerText.trim(), floatingBack: !!document.querySelector("[data-testid=back-to-edit-floating]"), backs: [...document.querySelectorAll("a")].filter((a) => /^(←\s*)?(Back to edit|Kembali ke edit)/.test(a.innerText.trim())).length, vw: innerWidth, vh: innerHeight };
        });
        const tag = `${lang} ${w}px ${template}`;
        check(r.text === text && !r.fixed, `${tag}: "${r.text}", not fixed to the screen`);
        check(r.next.right <= r.page.right - 40 && r.next.right <= r.col.right + 1 && r.next.left >= r.col.left && r.next.top >= r.col.top - 1 && r.next.bottom <= r.vh, `${tag}: inside the content container (right edge ${Math.round(r.next.right)} ≤ ${Math.round(r.col.right)}), on screen`);
        check(!r.floatingBack && r.backs === 1 && r.back.left >= r.page.left + 24, `${tag}: one "Back to edit" link, at the container's left edge (${Math.round(r.back.left - r.page.left)} px in)`);
      }
  await page.click("[data-testid=to-jobs]");
  await page.waitForFunction(() => location.pathname === "/jobs", { timeout: 15000 }).catch(() => {});
  check(new URL(page.url()).pathname === "/jobs", `clicking goes to /jobs (${new URL(page.url()).pathname})`);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
