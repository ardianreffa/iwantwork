// Story page: the "sent to the AI" preview hides every part of the name, with the name field
// empty or shorter than the name in the story; the story's name fills an empty field; "Draft my CV"
// stays locked while the field is empty.
import { launch } from "./browser.mjs";
import { BASE, seedUser } from "./ask-helpers.mjs";

const { page, close } = await launch();
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); };
const STORY = "Nama saya Bima Aditya Pratama, lulusan Sistem Informasi 2024. Aditya pernah magang 6 bulan sebagai data analyst di PT Maju Jaya.";
const setName = async (v) => {
  await page.$eval("#profile-fullName", (e) => { e.focus(); e.select(); });
  await page.keyboard.press("Backspace");
  if (v) await page.type("#profile-fullName", v);
};
const preview = () => page.$eval("[data-testid=sent-preview]", (e) => e.textContent);
const draftDisabled = () => page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Draft my CV|Susun CV/.test(b.textContent))?.disabled);
try {
  await page.setViewport({ width: 1440, height: 1000 });
  await seedUser(page, "new", { lang: "en" });
  await page.goto(BASE + "/story", { waitUntil: "networkidle0" });
  await setName("");
  await page.type("#story", STORY);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /See what is sent|Lihat yang dikirim/.test(b.textContent))?.click());
  await page.waitForSelector("[data-testid=sent-preview]");
  let p = await preview();
  check(!/Bima|Aditya|Pratama/i.test(p), `name field empty: preview hides the name — "${p.slice(0, 70)}…"`);
  // the name in the story fills the empty name field (in the browser); emptied again, the button locks
  check((await page.$eval("#profile-fullName", (e) => e.value)) === "Bima Aditya Pratama" && !(await draftDisabled()), "name in the story fills the empty name field: Draft my CV unlocked");
  await setName("");
  p = await preview();
  check(!/Bima|Aditya|Pratama/i.test(p), `name field emptied: preview still hides the name — "${p.slice(0, 70)}…"`);
  check(await draftDisabled(), "name field emptied: Draft my CV is locked");
  await setName("Bima Pratama");
  p = await preview();
  check(!/Bima|Aditya|Pratama/i.test(p) && /Sistem Informasi/.test(p), `field "Bima Pratama", story "Bima Aditya Pratama": all parts hidden — "${p.slice(0, 90)}…"`);
  check(!(await draftDisabled()), "with a name: Draft my CV can be pressed");
} finally {
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
