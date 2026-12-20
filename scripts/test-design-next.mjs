// Design: "Find jobs that fit your CV →" sits UNDER the CV panel, on the dark page background, centred, blue with white text, in the page
// flow (not inside the light content panel, not fixed to the screen corner where system notifications hide
// it), clear of the panel's edge; readable (contrast). "← Back to edit" is the single link at the top.
// 1280, 1366, 1440 px, EN + ID, an ATS template and a creative one. Usage: node scripts/test-design-next.mjs [screenshot dir]
import { launch, BASE, sleep } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";
const shots = process.argv[2];
const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
try {
  for (const [lang, text] of [["en", "Find jobs that fit your CV →"], ["id", "Cari lowongan yang cocok dengan CV-mu →"]])
    for (const [w, h] of [[1280, 800], [1366, 768], [1440, 900]])
      for (const template of ["classic", "boldname"]) {
        await page.setViewport({ width: w, height: h });
        await seedUser(page, "has-cv", { lang });
        await page.evaluate((t) => { const d = JSON.parse(localStorage.getItem("iwantwork-data")); d.state.template = t; localStorage.setItem("iwantwork-data", JSON.stringify(d)); }, template);
        await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
        await page.waitForSelector("[data-testid=to-jobs]");
        await sleep(1200);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await sleep(400);
        const r = await page.evaluate(() => {
          const box = (e) => e.getBoundingClientRect().toJSON();
          const n = document.querySelector("[data-testid=to-jobs]");
          const main = document.querySelector("main.page");
          const cs = getComputedStyle(n);
          return { next: box(n), main: box(main), fixed: cs.position === "fixed", inside: !!n.closest("main.page"), text: n.innerText.trim(), color: cs.color, bg: cs.backgroundColor, page: getComputedStyle(document.body).backgroundColor, back: document.querySelector("[data-testid=back-to-edit]").getBoundingClientRect().toJSON(), backs: [...document.querySelectorAll("a")].filter((a) => /^(←\s*)?(Back to edit|Kembali ke edit)/.test(a.innerText.trim())).length, floating: !!document.querySelector("[data-testid=back-to-edit-floating]"), col: box(document.querySelector(".split-design > .sticky")), docH: document.documentElement.scrollHeight, sy: scrollY, vw: innerWidth, vh: innerHeight };
        });
        const tag = `${lang} ${w}px ${template}`;
        check(r.text === text && !r.fixed && !r.inside, `${tag}: "${r.text}", in the page flow, outside the light panel`);
        check(r.next.top - r.main.bottom >= 24 && r.next.bottom <= r.vh && lum(r.page) < 0.05, `${tag}: ${Math.round(r.next.top - r.main.bottom)} px under the panel, on the dark background, fully on screen`);
        check(Math.abs((r.next.left + r.next.right) / 2 - r.vw / 2) <= 2 && r.vh - r.next.bottom >= 20, `${tag}: centred horizontally (button centre ${Math.round((r.next.left + r.next.right) / 2)} px, screen centre ${r.vw / 2}), ${Math.round(r.vh - r.next.bottom)} px from the bottom`);
        check(r.col.bottom <= r.main.bottom - 24 && r.col.right <= r.main.right - 24, `${tag}: the preview column stays inside the panel (column bottom ${Math.round(r.col.bottom)} ≤ panel ${Math.round(r.main.bottom)})`);
        check(r.docH <= r.sy + r.next.bottom + 400, `${tag}: no empty scrolling below the page (document ${r.docH} px, button ends at ${Math.round(r.sy + r.next.bottom)} px)`);
        check(ratio(r.color, r.bg) >= 4.5 && lum(r.bg) < 0.3 && /^rgb\(11, 102, 208\)$/.test(r.bg) && r.color === "rgb(255, 255, 255)", `${tag}: blue button, white text, contrast ${ratio(r.color, r.bg).toFixed(1)}:1`);
        check(!r.floating && r.backs === 1 && r.back.left >= r.main.left + 24, `${tag}: one "Back to edit" link at the panel's left edge`);
        if (shots && template === "boldname") await page.screenshot({ path: `${shots}/design-next-${lang}-${w}.png` });
      }
  await page.click("[data-testid=to-jobs]");
  await page.waitForFunction(() => location.pathname === "/jobs", { timeout: 15000 }).catch(() => {});
  check(new URL(page.url()).pathname === "/jobs", `clicking goes to /jobs (${new URL(page.url()).pathname})`);
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
