// Paper size in Customize: automatic A4 / Letter from the CV format, can be changed, and the
// downloaded PDF has that size. Run against a server with AI_MOCK=ok.
import { launch, BASE, sleep } from "./browser.mjs";
import { seedUser } from "./ask-helpers.mjs";
const { page, close } = await launch();
const openMenu = async () => { if (!(await page.$("[data-testid=tb-menu-panel]"))) { await page.waitForSelector("[data-testid=tb-menu]", { timeout: 30000 }); await page.click("[data-testid=tb-menu]"); await new Promise((r) => setTimeout(r, 200)); } };
await page.setViewport({ width: 1440, height: 1000 });
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const active = async () => { await openMenu(); return page.$eval("[data-testid=opt-paper] button.on", (b) => b.dataset.value); };
// page width (pt) of the PDF in the preview
const width = async () => {
  for (let i = 0; i < 40; i++) {
    const w = await page.evaluate(async () => {
      const f = document.querySelector("[data-testid=pdf-preview]");
      if (!f) return 0;
      const t = new TextDecoder("latin1").decode(new Uint8Array(await (await fetch(f.src.split("#")[0])).arrayBuffer()));
      return Number(/\/MediaBox\s*\[\s*0 0 ([\d.]+)/.exec(t)?.[1] ?? 0);
    });
    if (w) return w;
    await sleep(250);
  }
  return 0;
};
try {
  await seedUser(page, "has-cv", { lang: "en", format: "id" });
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await openMenu();
  await page.waitForSelector("[data-testid=opt-paper]");
  check((await active()) === "a4" && Math.round(await width()) === 595, `Indonesia & Asia → A4 by default (${await active()}, ${await width()} pt)`);
  await page.evaluate(() => document.querySelector('input[name=format]:not(:checked)')?.click());
  await sleep(1500);
  check((await active()) === "letter", `US / UK / Canada / Australia → US Letter by default (${await active()})`);
  await sleep(1500);
  check(Math.round(await width()) === 612, `preview is Letter: ${await width()} pt`);
  await openMenu();
  await page.click("[data-testid=opt-paper] button[data-value=a4]");
  await sleep(1500);
  check((await active()) === "a4" && Math.round(await width()) === 595, `user can switch back to A4: ${await width()} pt`);
  await page.reload({ waitUntil: "networkidle0" });
  await openMenu();
  await page.waitForSelector("[data-testid=opt-paper]");
  check((await active()) === "a4", "the choice is kept after reload");
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
