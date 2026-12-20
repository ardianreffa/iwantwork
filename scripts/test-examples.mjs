// "Try an example" → four fictional people → one click to /result (server with AI_MOCK=ok, or a
// real AI with REAL=1 and ONLY=<ids>). For each: the picker (4 cards, closable), the story and
// its CV language filled, consent still the user's, identity found, "Add all" leaves 0 facts
// missing, the PDF on /result speaks the CV language only (titles, skill categories, languages)
// and = the CV opened in Edit, no stray "|-" in the contact line.
// Also cross-language: an Indonesian story with an English CV, and the reverse.
// Usage: node scripts/test-examples.mjs <outdir>
import fs from "node:fs";
import path from "node:path";

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { BASE, launch, sleep } from "./browser.mjs";

const out = path.resolve(process.argv[2] || ".test-build");
const { page, logs, close } = await launch();
let fails = 0;
const check = (ok, msg) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const { EXAMPLES } = await import("../.test-build/sample-story.mjs");
// [example, UI language, CV language (null = the example's own), width]
const ALL = [
  ["bima", "id", null, 1280],
  ["sari", "en", null, 1440],
  ["miguel", "en", null, 1366],
  ["aisyah", "id", null, 1440],
  ["bima", "en", "en", 1440], // Indonesian story, English CV
  ["miguel", "id", "id", 1280], // English story, Indonesian CV
  ["linh", "en", null, 1366], // Vietnam, a hands-on job (barista / cashier)
  ["jordan", "id", null, 1280], // a US résumé: US format, 1 page
];
const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
const runs = only.length ? ALL.filter((r) => only.includes(`${r[0]}:${r[2] ?? "own"}`) || only.includes(r[0])) : ALL;

// words that must not appear in a CV of the other language (titles, categories, languages, months)
const FOREIGN = {
  en: /\b(RINGKASAN|PENGALAMAN|PENDIDIKAN|KEAHLIAN|SERTIFIKASI|BAHASA|KEGIATAN|ORGANISASI|PENGALAMAN ORGANISASI|KONTAK|Bahasa (Indonesia|Inggris|Filipina|Melayu|Mandarin)|bahasa ibu|aktif\b|sekarang|Iklan digital|Analitik|Alat kerja|Pemasaran|Lainnya|Des \d{4}|Agu \d{4}|Okt \d{4}|Mei \d{4})/,
  id: /\b(SUMMARY|EXPERIENCE|EDUCATION|SKILLS|CERTIFICATIONS|LANGUAGES|ACTIVITIES|ORGANISATIONAL|CONTACT|Indonesian|English \(|Filipino \(|native|fluent|present\b|Digital advertising|(?<!Google )Analytics|Tools\b|Dec \d{4}|Aug \d{4}|Oct \d{4}|May \d{4})/,
};
// the CV language of a sentence: the AI writes the content, so a whole sentence in the other
// language is a mixed CV (a few common words of each)
const ID_W = /\b(dan|yang|dengan|untuk|lewat|menaikkan|menurunkan|memimpin|mengelola|membangun|selama|setiap|tahun)\b/gi;
const EN_W = /\b(and|the|with|for|through|raised|cut|led|managed|built|years|of)\b/gi;
const mixedSentences = (lines, lang) => lines.map((l) => l.replace(/\p{Lu}[\p{L}.]*(?:(?:\s+(?:of|the|and|de|dan|&))+\s+\p{Lu}[\p{L}.]*)+/gu, "")).filter((l) => {
  const id = (l.match(ID_W) ?? []).length;
  const en = (l.match(EN_W) ?? []).length;
  return lang === "en" ? id >= 2 && id > en : en >= 2 && en > id;
});

async function pdfText() {
  const b64 = await page.evaluate(async () => {
    const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const pdf = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  const lines = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const items = (await (await pdf.getPage(n)).getTextContent()).items;
    let line = "";
    for (const i of items) {
      line += i.str;
      if (i.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
  }
  return { lines, text: lines.join("\n"), pages: pdf.numPages };
}

// link annotations of page 1 of the PDF on /result: [clickable addresses, square QR links]
async function pdfLinks() {
  const b64 = await page.evaluate(async () => {
    const src = document.querySelector('[data-testid="pdf-preview"]').src.split("#")[0];
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  const pdf = await getDocument({ data: new Uint8Array(Buffer.from(b64, "base64")) }).promise;
  const ann = (await (await pdf.getPage(1)).getAnnotations()).filter((a) => a.subtype === "Link" && a.url);
  return { urls: ann.map((a) => a.url), qr: ann.filter((a) => Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40).map((a) => a.url) };
}
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 };
const digitsOf = (t) => [...t.matchAll(/\d[\d.,]*/g)].map((m) => m[0].replace(/\D/g, "")).filter(Boolean);

// REAL=1 (a real AI): only the CV itself and the fact translation are asked; the side screens
// of /result (missing-info form, CV check) are answered "rate limited" so they use no call
if (process.env.REAL) {
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/ai") && !/"task":"(cv-quick|fact-translate)"/.test(r.postData() || ""))
      r.respond({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { type: "rate_limited", scope: "minute", message: "test: side screen skipped" } }) });
    else r.continue();
  });
}
try {
  for (const [exId, ui, cvOver, width] of runs) {
    const ex = EXAMPLES.find((e) => e.id === exId);
    const cvLang = cvOver ?? ex.lang;
    const tag = `[${exId} · UI ${ui} · story ${ex.lang} → CV ${cvLang} · ${width}px]`;
    await page.setViewport({ width, height: 900 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate((lang) => {
      localStorage.clear();
      localStorage.setItem("iwantwork-data", JSON.stringify({ state: { lang }, version: 6 }));
    }, ui);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="hero-story"]');

    // the picker: label, 4 cards, closable
    const label = await page.$eval('[data-testid="hero-example"]', (b) => b.textContent.trim());
    check(label === (ui === "en" ? "Try an example" : "Coba contoh"), `${tag} button label: ${label}`);
    await page.click('[data-testid="hero-example"]');
    await page.waitForSelector('[data-testid="example-picker"]');
    const cards = await page.$$eval(".example-card", (x) => x.map((c) => c.innerText.replace(/\s+/g, " ")));
    check(cards.length === EXAMPLES.length && cards.length === 6 && cards.every((c) => /English|Indonesia/.test(c)), `${tag} ${cards.length} cards: ${cards.join(" / ")}`);
    if (exId === "bima" && !cvOver) await page.screenshot({ path: `${out}/examples-picker-${ui}.png` });
    await page.click('[data-testid="example-close"]');
    await sleep(100);
    check(!(await page.$('[data-testid="example-picker"]')), `${tag} the cards can be closed`);
    await page.click('[data-testid="hero-example"]');
    await page.click(`[data-testid="example-${exId}"]`);
    await sleep(200);
    const filled = await page.evaluate(() => ({
      story: document.querySelector('[data-testid="hero-story"]').value,
      cv: document.querySelector('[data-testid^="cvlang-"][aria-pressed="true"], [data-testid^="cvlang-"].active, [data-testid^="cvlang-"][data-on="1"]')?.dataset.testid,
      consent: document.querySelector('[data-testid="hero-consent"]').checked,
      make: document.querySelector('[data-testid="hero-make"]').disabled,
      picker: !!document.querySelector('[data-testid="example-picker"]'),
    }));
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cvLang);
    check(filled.story === ex.story && !filled.picker, `${tag} card click fills the story and closes the cards`);
    check(stored === ex.lang || filled.cv === `cvlang-${ex.lang}`, `${tag} CV language follows the example: ${stored ?? filled.cv}`);
    check(!filled.consent && filled.make, `${tag} consent is still the user's (unticked, button waits)`);
    if (cvOver && cvOver !== ex.lang) await page.click(`[data-testid="cvlang-${cvOver}"]`);
    await page.click('[data-testid="hero-consent"]');
    await sleep(150);
    const found = await page.$$eval('[data-testid="story-found"] .story-box-found span', (x) => x.map((e) => e.textContent));
    check(found.length >= 4 && !(await page.$('[data-testid="name-ask"]')), `${tag} identity found: ${found.join(", ")}`);

    const sent = [];
    const onReq = (r) => r.url().endsWith("/api/ai") && r.method() === "POST" && sent.push(JSON.parse(r.postData() || "{}"));
    page.on("request", onReq);
    await page.click('[data-testid="hero-make"]');
    await page.waitForFunction(() => location.pathname === "/result", { timeout: 15000 });
    await page.waitForSelector('[data-testid="cv-result"][data-ready="1"]', { timeout: 180000 });
    await page.waitForSelector('[data-testid="pdf-preview"]', { timeout: 60000 });
    const quick = sent.filter((b) => b.task === "cv-quick");
    const pii = [...ex.name.split(" "), "example.com", "-example", "0000-000", "000 000"];
    const leaks = pii.filter((x) => (quick[0]?.text ?? "").includes(x));
    check(quick.length === 1 && quick[0].lang === cvLang && !leaks.length, `${tag} one AI request in the CV language, nothing personal${leaks.length ? ": " + leaks : ""}`);
    const card = await page.evaluate(() => ({
      name: document.querySelector('[data-testid="identity-fullName"]').value,
      email: document.querySelector('[data-testid="identity-email"]').value,
      phone: document.querySelector('[data-testid="identity-phone"]').value,
      city: document.querySelector('[data-testid="identity-city"]').value,
      links: [...document.querySelectorAll('[data-testid="identity-links"] .chip')].map((x) => x.textContent),
      facts: document.querySelector('[data-testid="missing-facts"]')?.dataset.count ?? "0",
      template: document.querySelector('[data-testid="cv-result"]').dataset.template,
    }));
    check(card.name === ex.name && /@example\.com$/.test(card.email) && /000/.test(card.phone) && card.city && card.links.length >= 1 && card.links.every((l) => /example/.test(l)), `${tag} identity card: ${card.name} | ${card.email} | ${card.phone} | ${card.city} | ${card.links.join(", ")}`);

    // add the missing facts (translated first when the story is in another language)
    if (await page.$('[data-testid="missing-facts"]')) {
      const n = Number(card.facts);
      if (n > 1) await page.click('[data-testid="facts-add-all"]');
      else await page.click('[data-testid="fact-add"]');
      await page.waitForFunction(() => !document.querySelector('[data-testid="missing-facts"]'), { timeout: 120000 }).catch(() => {});
    }
    const left = await page.evaluate(() => document.querySelector('[data-testid="missing-facts"]')?.dataset.count ?? "0");
    const tr = sent.filter((b) => b.task === "fact-translate");
    check(left === "0", `${tag} facts missing: ${card.facts} → ${left}${tr.length ? ` (translated first: ${tr[0].lines.length} line(s), CV ${tr[0].lang})` : ""}`);
    await sleep(3500);
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state);
    const cvText = JSON.stringify(state.cv);
    // the number on its own (not a digit of an id, a year or another number)
    const lost = ex.facts.filter((w) => !new RegExp(`(?<![\\d.,])${w}(?![\\d])`).test(cvText));
    check(!lost.length, `${tag} every number of the story in the CV${lost.length ? " — lost: " + lost : ""}`);

    // the PDF on /result: one language, the same CV as Edit, a clean contact line
    const pdf = await pdfText();
    if (ex.format === "intl") {
      // a US résumé: US format, one page, no photo, no date of birth or marital status
      check(state.format === "intl" && pdf.pages === 1 && !/date of birth|tanggal lahir|marital|status:|born /i.test(pdf.text) && !state.showPhoto, `${tag} US résumé: format ${state.format}, ${pdf.pages} page, no date of birth / status / photo`);
    }
    const foreign = pdf.text.match(FOREIGN[cvLang]);
    check(!foreign, `${tag} PDF in ${cvLang} only${foreign ? ` — found "${foreign[0]}"` : ""}`);
    const mixed = mixedSentences(pdf.lines, cvLang);
    check(!mixed.length, `${tag} no sentence in the other language${mixed.length ? ": " + mixed.slice(0, 2).join(" | ") : ""}`);
    check(!/\|\s*-|-\s*\|/.test(pdf.text), `${tag} contact line without "|-"`);
    const summary = state.cv.summary ?? "";
    const sents = summary.split(/(?<=[.!?])\s+/).filter(Boolean);
    check(sents.length >= 2 && sents.length <= 3, `${tag} summary is a 2-3 sentence profile (${sents.length}): ${summary.slice(0, 120)}`);
    // the summary is one paragraph (no points), starts with a profile sentence, and its years are the counted ones
    const counted = await page.$eval('[data-testid="stat-years"]', (e) => Number(e.dataset.value));
    const yearsClaims = [...summary.matchAll(/(\d+|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\b)\+?\s+(?:years?|tahun)/gi)].map((m) => Number(m[1]) || NUMW[m[1].toLowerCase()]);
    check(!/\n|^\s*[-•*]/m.test(summary) && /(years|tahun|experience|pengalaman|graduate|lulusan)/i.test(sents[0] ?? "") && yearsClaims.every((y) => y === counted), `${tag} summary: one paragraph, profile first, years = counted ${counted}${yearsClaims.length ? ` (says ${yearsClaims})` : ""}`);
    // no invented number: every number of the CV is in the story (digits or as a word) or is a counted year
    const storyNums = new Set([...digitsOf(ex.story), ...[...ex.story.toLowerCase().matchAll(/\b[a-z]+\b/g)].map((m) => NUMW[m[0]]).filter(Boolean).map(String)]);
    const cvNums = digitsOf(JSON.stringify({ ...state.cv, id: 0, experiences: state.cv.experiences.map((e) => ({ ...e, id: "" })), education: state.cv.education.map((e) => ({ ...e, id: "" })), extras: state.cv.extras.map((x) => ({ ...x, id: "" })) }).replace(/"(id|order)":(\[[^\]]*\]|"[^"]*"|\d+)/g, ""));
    const invented = [...new Set(cvNums)].filter((n) => !storyNums.has(n) && !(Number(n) >= 1 && Number(n) <= counted) && !(n.length === 4 && /^(19|20)/.test(n) && ex.story.includes(n)));
    check(!invented.length, `${tag} no number outside the story${invented.length ? ": " + invented : ""}`);
    // links of the story are in the PDF text and clickable (creative templates also carry a QR to the portfolio)
    const pl = await pdfLinks();
    const flatText = pdf.text.replace(/\s+/g, "");
    const want = card.links.map((x) => x.trim());
    check(want.every((u) => flatText.includes(u.replace(/\s+/g, ""))), `${tag} every link of the story is in the PDF: ${want.join(", ")}`);
    const creative = !["classic", "modern", "professional", "compact"].includes(card.template);
    const qrPick = want.find((u) => /^(?!.*linkedin)/i.test(u) && !/linkedin/i.test(u));
    check(creative ? (qrPick ? pl.qr.length === 1 : pl.qr.length === 0) : pl.qr.length === 0, `${tag} template ${card.template}: QR ${pl.qr.length} (${creative ? (qrPick ? "wanted 1" : "no portfolio link, wanted 0") : "ATS, wanted 0"})`);
    if (exId === "aisyah") check(creative, `${tag} a designer with Behance/Dribbble gets a creative template (${card.template})`);
    const why = await page.$eval('[data-testid="cv-result-template"]', (e) => e.textContent).catch(() => "");
    if (exId === "aisyah") check(/ATS/.test(why), `${tag} the reason names the ATS alternative: ${why.slice(0, 120)}`);
    // languages the story names are all in the CV (Aisyah: Malay)
    if (exId === "aisyah") check(/Malay|Melayu/.test(pdf.text) && /Mandarin/.test(pdf.text) && /Malay|Melayu/.test(JSON.stringify(state.cv.extras)), `${tag} Malay (native language) is in the CV languages`);
    // Sari: the student association is Organisational Experience, not a job, and not a job keyword
    if (exId === "sari") {
      const title = cvLang === "en" ? /Organisational Experience/i : /Pengalaman Organisasi/i;
      check(!state.cv.experiences.some((e) => /Bendahara|Treasurer/i.test(e.role)) && title.test(pdf.text) && state.cv.extras.some((x) => /Bendahara|Treasurer/i.test(x.items.join(" "))), `${tag} treasurer role is under "${title.source}", not Work Experience`);
    }
    check(pdf.text.replace(/\s+/g, " ").includes(state.cv.experiences[0].bullets[0].slice(0, 30)) || state.cv.experiences[0].bullets.length === 0, `${tag} PDF = the saved CV (first bullet)`);
    fs.writeFileSync(`${out}/examples-${exId}-${cvLang}.txt`, pdf.text);
    fs.writeFileSync(`${out}/examples-${exId}-${cvLang}.program.txt`, state.quickProgram ?? "");
    await page.screenshot({ path: `${out}/examples-result-${exId}-${cvLang}-${ui}.png` });

    await page.goto(BASE + "/edit", { waitUntil: "networkidle0" });
    await sleep(500);
    const editVals = await page.evaluate(() => document.querySelector("main").innerText + "\n" + [...document.querySelectorAll("main input, main textarea")].map((e) => e.value).join("\n"));
    const flat = (x) => x.replace(/\s+/g, " ");
    check(flat(editVals).includes(flat(sents[0] ?? "").slice(0, 30)) && flat(editVals).includes(flat(state.cv.experiences[0].bullets[0] ?? "").slice(0, 30)), `${tag} Edit opens the same CV (summary, first bullet)`);
    if (exId === "sari") {
      await page.goto(BASE + "/jobs", { waitUntil: "networkidle0" });
      await sleep(400);
      const jobsText = await page.evaluate(() => document.querySelector("main").innerText);
      check(!/Bendahara|Treasurer/i.test(jobsText) && /Audit/i.test(jobsText), `${tag} /jobs keywords: the audit job yes, the organisation role no`);
    }
    page.off("request", onReq);
  }
} catch (e) {
  fails++;
  console.log("ERROR", e.message);
  await page.screenshot({ path: `${out}/examples-error.png`, fullPage: true });
}
const errs = logs.filter((l) => !/favicon|Download the React DevTools/.test(l) && !(process.env.REAL && /429/.test(l)));
check(!errs.length, `no console errors${errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""}`);
await close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
