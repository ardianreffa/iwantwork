// Small layout rules in every template: no "Contact" heading when there is nothing to contact;
// Highlight and Swiss Clean keep sections at their normal distance (no big empty band between
// Work Experience and Education; free space only at the end of the page).
// Run: npm run test:pdf-layout [outDir]
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { EMPTY_PROFILE, type Cv } from "../src/lib/cv";
import type { TemplateId } from "../src/lib/store";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";

registerCvFonts(path.resolve("public/fonts"));
const out = process.argv[2] || ".test-build/pdf-layout";
fs.mkdirSync(out, { recursive: true });
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const labels = { summary: "Summary", experience: "Work Experience", education: "Education", skills: "Skills", projects: "Projects", activities: "Activities", extras: "Other", contact: "Contact", birthDate: "Born" } as CvLabels;
type Line = { y: number; h: number; x: number; s: string };
async function lines(buf: Buffer, n = 1) {
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const items = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim()) as { str: string; transform: number[]; height: number }[];
  return { pages: doc.numPages, height: vp.height, items: items.map((i) => ({ s: i.str, x: i.transform[4], y: vp.height - i.transform[5], h: i.height || 8 }) as Line) };
}

// 1. no contact details → no "Contact" heading
const noContact = { ...EMPTY_PROFILE, fullName: "Bima Aditya Pratama" };
for (const template of Object.keys(TEMPLATE_RENDERERS) as TemplateId[]) {
  const buf = await renderToBuffer(<CvDocument cv={bimaCv as Cv} profile={noContact as never} template={template} format="intl" labels={labels} />);
  const { items } = await lines(buf);
  const heading = items.some((i) => /^contact$/i.test(i.s.trim()));
  check(!heading, `${template}: no "Contact" heading without contact details`);
  const withIt = await lines(await renderToBuffer(<CvDocument cv={bimaCv as Cv} profile={{ ...bimaProfile, photo: "" } as never} template={template} format="intl" labels={labels} />));
  check(withIt.items.some((i) => i.s.includes("bima.pratama@gmail.com")), `${template}: contact shown when given`);
}

// 2. Highlight and Swiss Clean: a short CV keeps its sections together
const short: Cv = { ...(bimaCv as Cv), experiences: (bimaCv as Cv).experiences.slice(0, 2).map((e) => ({ ...e, bullets: e.bullets.slice(0, 1) })), extras: [] };
for (const template of ["highlight", "swissclean"] as TemplateId[]) {
  for (const [name, cv] of [["short", short], ["full", bimaCv as Cv]] as const) {
    const buf = await renderToBuffer(<CvDocument cv={cv} profile={{ ...bimaProfile, photo: "" } as never} template={template} format="intl" labels={labels} />);
    fs.writeFileSync(`${out}/${template}-${name}.pdf`, buf);
    const { items } = await lines(buf);
    // the space above each section heading (to the text before it in the same column)
    const sorted = items.filter((i) => !/^(\S )+\S$/.test(i.s.trim())).sort((a, b) => a.y - b.y);
    const names = Object.values(labels).map((x) => x.toUpperCase());
    const gaps: [string, number][] = [];
    for (const h of sorted.filter((i) => names.includes(i.s.trim().toUpperCase()) && !/^contact$/i.test(i.s.trim()))) {
      const prev = sorted.filter((i) => i.y < h.y - 1 && Math.abs(i.x - h.x) < 20).pop();
      if (prev && h.y - prev.y < 200) gaps.push([h.s.trim(), h.y - h.h - prev.y]);
    }
    const max = Math.max(...gaps.map((g) => g[1]));
    const min = Math.min(...gaps.map((g) => g[1]));
    check(gaps.length >= 2 && max < 40 && max - min < 14, `${template}/${name}: space above section headings ${gaps.map(([n, g]) => `${n} ${g.toFixed(0)}`).join(", ")} (normal and even)`);
  }
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
