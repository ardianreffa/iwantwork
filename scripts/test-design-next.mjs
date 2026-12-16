// Design: the floating "Find jobs that fit your CV →" button (bottom right) goes to /jobs and
// never overlaps "Back to edit" (bottom left), on large and small laptops, in EN and ID.
import { launch, BASE, sleep } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";
const out = process.argv[2];
const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
try {
  for (const [lang, text] of [["en", "Find jobs that fit your CV →"], ["id", "Cari lowongan yang cocok dengan CV-mu →"]])
    for (const [w, h] of [[1440, 900], [1024, 700], [900, 640]]) {
      await page.setViewport({ width: w, height: h });
      await seedUser(page, "has-cv", { lang });
      await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
      await page.waitForSelector("[data-testid=to-jobs]");
      const r = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
        return { next: box("[data-testid=to-jobs]"), back: box("[data-testid=back-to-edit-floating]"), text: document.querySelector("[data-testid=to-jobs]").innerText, vw: innerWidth, vh: innerHeight };
      });
      const apart = r.back.right + 8 <= r.next.left || r.back.bottom <= r.next.top || r.next.bottom <= r.back.top;
      const inside = r.next.right <= r.vw && r.next.bottom <= r.vh && r.next.left >= 0;
      check(r.text.trim() === text, `${lang} ${w}px text "${r.text.trim()}"`);
      check(apart && inside, `${lang} ${w}px no overlap with Back to edit, on screen (back ${Math.round(r.back.left)}–${Math.round(r.back.right)}, next ${Math.round(r.next.left)}–${Math.round(r.next.right)})`);
      if (out) await page.screenshot({ path: `${out}/design-next-${lang}-${w}.png` });
    }
  await page.click("[data-testid=to-jobs]");
  await page.waitForFunction(() => location.pathname === "/jobs", { timeout: 15000 }).catch(() => {});
  check(new URL(page.url()).pathname === "/jobs", `clicking goes to /jobs (${new URL(page.url()).pathname})`);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
