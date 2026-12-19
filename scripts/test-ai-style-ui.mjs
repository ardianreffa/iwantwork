// AI Style on the design page with Bima's CV (server started with AI_MOCK=ok: no real AI calls):
// ATS note, wish → style card (OpenUI renderer), "How this screen was built" shows the
// OpenUI Lang, "Use this style" changes the PDF preview, "Try another style", reload keeps it,
// the downloaded PDF has real text with the shapes drawn first, backup + restore keep the
// style, "Back to the original template", and picking an ATS template leaves the style.
// Usage: node scripts/test-ai-style-ui.mjs <outdir>
import fs from "node:fs";
import path from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

import { BASE, clickText, launch, sleep } from "./browser.mjs";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";
import { seedState } from "./seed.mjs";

const out = path.resolve(process.argv[2] || ".test-build");
const dl = path.join(out, "ai-style-dl");
fs.rmSync(dl, { recursive: true, force: true });
fs.mkdirSync(dl, { recursive: true });
const { page, logs, close } = await launch();
let fails = 0;
const check = (label, ok, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
const waitFile = async (ext, before = []) => {
  for (let i = 0; i < 80; i++) {
    const f = fs.readdirSync(dl).find((x) => x.endsWith(ext) && !before.includes(x) && !x.endsWith(".crdownload"));
    if (f) return f;
    await sleep(250);
  }
  return null;
};
const cardDone = () => page.waitForFunction(() => document.querySelector('[data-testid="screen-ai-style"]')?.dataset.streaming === "0" && document.querySelector('[data-component="StyleCard"]'), { timeout: 60000 });
const previewSrc = () => page.$eval('[data-testid="pdf-preview"]', (f) => f.src).catch(() => "");
const waitPreviewChange = async (old) => {
  for (let i = 0; i < 80; i++) {
    const s = await previewSrc();
    if (s && s !== old) return s;
    await sleep(250);
  }
  return "";
};

try {
  await page.setViewport({ width: 1366, height: 900 });
  page.on("dialog", (d) => d.accept());
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const st = seedState({ cv: bimaCv, profile: { ...bimaProfile, photo: "" }, userTexts: ["Bima"], lang: "id" });
  st.state.template = "classic";
  st.state.aiStyle = null;
  await page.evaluate((s) => localStorage.setItem("iwantwork-data", JSON.stringify(s)), st);

  // 1. ATS template: a note, no input
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="ai-style"]', { timeout: 30000 });
  const note = await page.$eval('[data-testid="ai-style-ats-note"]', (e) => e.innerText).catch(() => "");
  check("ATS template: AI Style shows why it is off", /hanya untuk template kreatif/.test(note) && !(await page.$('[data-testid="style-wish"]')), note.slice(0, 70));

  // 2. creative template → wish → style card
  await page.click('[data-template="boldname"]');
  await page.waitForSelector('[data-testid="style-wish"]');
  const before = await waitPreviewChange("");
  await page.type('[data-testid="style-wish"]', "lebih berani, nuansa hijau");
  await page.click('[data-testid="style-make"]');
  await cardDone();
  const c1 = await page.$eval('[data-component="StyleCard"]', (e) => ({ ...e.dataset, reason: e.querySelector("[data-reason]")?.textContent ?? "" }));
  check("style card rendered by OpenUI (layout, green accent, shapes)", c1.layout === "boldname" && c1.accent === "#2f6b3a" && Number(c1.shapes) > 0, JSON.stringify(c1));
  check("reason at most 14 words", c1.reason.trim().split(/\s+/).length <= 14, c1.reason);
  check("card has a mini page with the shapes", (await page.$$eval('[data-testid="style-mini"] circle, [data-testid="style-mini"] rect', (x) => x.length)) > 5);
  await page.click('[data-testid="screen-ai-style"] .built-btn');
  const code = await page.$eval('[data-testid="screen-ai-style"] [data-testid="built-code"]', (e) => e.textContent);
  check('"How this screen was built" shows the OpenUI Lang', /StyleCard\(/.test(code) && /Shape\(/.test(code) && /Layout\("boldname"\)/.test(code), code.split("\n")[1]);
  check("nothing applied before 'Use this style'", (await state()).aiStyle === null);
  await page.screenshot({ path: `${out}/ai-style-card.png` });

  // 3. use it → the PDF preview changes, the style is saved
  await page.click('[data-testid="style-use"]');
  const after = await waitPreviewChange(before);
  const saved1 = (await state()).aiStyle;
  check("'Use this style' saves the program in the browser", !!saved1 && /StyleCard\(/.test(saved1.program) && saved1.wish === "lebih berani, nuansa hijau");
  check("PDF preview rebuilt with the style", !!after && after !== before);
  check("button shows the style is in use", /Sedang dipakai/.test(await page.$eval('[data-testid="style-use"]', (b) => b.textContent)));
  check("accent swatches replaced by a note while the style is on", !!(await page.$('[data-testid="accent-by-ai"]')) && !(await page.$("button[data-accent]")));
  check("Customize font choice hidden (fonts come from the style)", !(await page.$('[data-testid="opt-font"]')));
  await sleep(4000); // the PDF viewer in the frame draws after the src changes
  await page.screenshot({ path: `${out}/ai-style-used.png` });

  // 4. try another style → a different card, the used one stays until "Use"
  await page.click('[data-testid="style-another"]');
  await sleep(300);
  await cardDone();
  const c2 = await page.$eval('[data-component="StyleCard"]', (e) => ({ ...e.dataset }));
  check("'Try another style' gives a different style", c2.layout !== c1.layout || c2.heading !== c1.heading, `${c1.layout}/${c1.heading} → ${c2.layout}/${c2.heading}`);
  check("the style in use is unchanged until 'Use'", (await state()).aiStyle.program === saved1.program && /Pakai gaya ini/.test(await page.$eval('[data-testid="style-use"]', (b) => b.textContent)));
  const prev2 = await previewSrc();
  await page.click('[data-testid="style-use"]');
  await waitPreviewChange(prev2);
  check("second style applied, the layout still the chosen template", /SectionStyle\("number"\)/.test((await state()).aiStyle.program) && (await state()).template === "boldname" && c2.layout === "boldname");

  // 5. reload keeps it
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector('[data-component="StyleCard"]', { timeout: 30000 });
  check("after reload: the saved style card is shown and in use", (await page.$eval('[data-testid="ai-style"]', (e) => e.dataset.active)) === "1" && /Sedang dipakai/.test(await page.$eval('[data-testid="style-use"]', (b) => b.textContent)));

  // 6. download: real text, shapes drawn before the text
  await page.waitForSelector('[data-testid="pdf-preview"]', { timeout: 60000 });
  await page.click('[data-testid="export-anyway"]');
  const pdfFile = await waitFile(".pdf");
  if (pdfFile) {
    const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dl, pdfFile))) }).promise;
    let text = "";
    for (let n = 1; n <= pdf.numPages; n++) text += (await (await pdf.getPage(n)).getTextContent()).items.map((i) => i.str).join(" ") + " ";
    text = text.replace(/\s+/g, " ");
    const ops = await (await pdf.getPage(1)).getOperatorList();
    const firstText = ops.fnArray.findIndex((f) => f === OPS.showText || f === OPS.showSpacedText);
    const accentAt = ops.fnArray.findIndex((f, i) => f === OPS.setFillRGBColor && String(ops.argsArray[i]?.[0] ?? ops.argsArray[i]).toLowerCase().includes("2f6b3a"));
    check("downloaded PDF: text can be copied (name, jobs, skills)", /BIMA/.test(text) && text.includes("Looker Studio") && text.includes("PT Niaga Digital Nusantara") && text.includes("Meta Ads"), text.slice(0, 80));
    check("downloaded PDF: accent shapes drawn before the first text", accentAt >= 0 && accentAt < firstText, `${accentAt} < ${firstText}`);
  } else check("downloaded PDF", false, "no file");

  // 7. backup → wipe → restore keeps the style
  await page.goto(BASE + "/privacy", { waitUntil: "networkidle0" });
  await clickText(page, "Unduh cadangan data");
  const bk = await waitFile(".json");
  const backup = bk ? JSON.parse(fs.readFileSync(path.join(dl, bk), "utf8")) : null;
  check("backup JSON contains the AI style", /StyleCard\(/.test(backup?.data?.["iwantwork-data"]?.state?.aiStyle?.program ?? ""));
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle0" });
  await (await page.$('[data-testid="backup-input"]')).uploadFile(path.join(dl, bk));
  await sleep(2000);
  await page.goto(BASE + "/design", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="ai-style"]', { timeout: 30000 });
  check("after restoring the backup the style is back", (await page.$eval('[data-testid="ai-style"]', (e) => e.dataset.active)) === "1" && /SectionStyle\("number"\)/.test((await state()).aiStyle?.program ?? ""));

  // 7b. another template while the style is on: the same colour, fonts and shapes move to it
  const prev7 = await previewSrc();
  await page.click('[data-template="minimal"]');
  const after7 = await waitPreviewChange(prev7);
  const s7 = await state();
  const c7 = await page.$eval('[data-component="StyleCard"]', (e) => ({ ...e.dataset })).catch(() => ({}));
  check("template change keeps the AI style and moves it to the new template", s7.template === "minimal" && !!s7.aiStyle && c7.layout === "minimal" && c7.heading === "number" && !!after7, `${s7.template} ${c7.layout}/${c7.heading}`);
  check("'Back to the original template' still offered", !!(await page.$('[data-testid="style-back-top"]')) && !!(await page.$('[data-testid="style-back"]')));
  await sleep(4000);
  await page.screenshot({ path: `${out}/ai-style-moved.png` });
  // the same wish again → a new request for the new template, not the cached one
  const sent = [];
  const onReq = (r) => r.url().endsWith("/api/ai") && r.method() === "POST" && sent.push(JSON.parse(r.postData() || "{}"));
  page.on("request", onReq);
  await page.click('[data-testid="style-make"]');
  await sleep(300);
  await cardDone();
  page.off("request", onReq);
  const c7b = await page.$eval('[data-component="StyleCard"]', (e) => ({ ...e.dataset }));
  check("'Make a style' with the same words after a template change follows the new template", sent.length === 1 && sent[0].current.template === "minimal" && c7b.layout === "minimal", `${sent.length} request(s), ${sent[0]?.current?.template}, card ${c7b.layout}`);

  // 8. back to the original template
  await page.click('[data-testid="style-back"]');
  await sleep(400);
  const s8 = await state();
  check("'Back to the original template' removes the style, keeps the template", s8.aiStyle === null && s8.template === "minimal" && !!(await page.$("button[data-accent]")));

  // 9. an ATS template never keeps a style
  await page.click('[data-testid="style-use"]');
  await sleep(300);
  check("style used again", !!(await state()).aiStyle);
  await page.click('[data-template="modern"]');
  await sleep(400);
  check("picking an ATS template leaves the AI style (and shows the note)", (await state()).aiStyle === null && !!(await page.$('[data-testid="ai-style-ats-note"]')));
} catch (e) {
  fails++;
  console.log("FAIL exception", e.message);
  await page.screenshot({ path: `${out}/ai-style-error.png` }).catch(() => {});
} finally {
  const errs = logs.filter((l) => /error/i.test(l)).slice(0, 5);
  if (errs.length) console.log("console:", errs);
  await close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
