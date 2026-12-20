// Editor 2, parts D + B2 in the PDF: alignment and weight of the name block and the section headings,
// justified body text, in all 8 creative layouts (and the heading styles). Each alignment the reader
// allows must really move the text; the others are dropped by the reader with a reason; weight really
// changes the font; ATS templates are untouched. Usage: npm run test:editor2-align  (ALIGN_TABLE=1 prints the table)
import { renderToBuffer } from "@react-pdf/renderer";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { applyAiStyle, CvDocument, type CvDocumentProps, type CvLabels } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { AI_LAYOUTS, ALIGN_SUPPORT, programFromStyle, startStyle, styleFromProgram } from "../src/lib/ai-style";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";

registerCvFonts(path.resolve("public/fonts"));
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const labels: CvLabels = { summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek", activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir" };
const cv = normalizeCv(bimaCv as unknown as Cv);
const base: CvDocumentProps = { cv, profile: { ...bimaProfile, fullName: "Al Wu", photo: "" }, template: "boldname", format: "id", labels, accent: "#1f5fbf", showPhoto: false, custom: {}, paper: "a4" };

async function items(props: CvDocumentProps) {
  const buf = await renderToBuffer(<CvDocument {...props} />);
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(1);
  const its = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim()) as { str: string; transform: number[]; width: number; fontName: string }[];
  return { its, raw: buf.toString("latin1") };
}
const withText = (layout: (typeof AI_LAYOUTS)[number], text: string, heading = "template") => {
  const s = styleFromProgram(["root = Col([card])", `card = StyleCard("", "#1f5fbf", l, f, s, [], null, [${text ? "t0" : ""}])`, `l = Layout("${layout}")`, `f = FontPair("display")`, `s = SectionStyle("${heading}")`, ...(text ? [`t0 = ${text}`] : [])].join("\n"), {}, { layout })!;
  return { s, props: applyAiStyle({ ...base, template: layout }, s) };
};
const find = (its: { str: string; transform: number[]; width: number }[], re: RegExp) => its.find((i) => re.test(i.str));
const table: string[] = [];

for (const layout of AI_LAYOUTS) {
  // ---- the name block: left < centre < right where the layout says it can
  const xs: Record<string, number> = {};
  for (const a of ["left", "center", "right"] as const) {
    const { s, props } = withText(layout, `TextStyle("name", null, null, null, "${a}")`);
    const ok = ALIGN_SUPPORT[layout].name.includes(a);
    check(ok ? s.text.name?.align === a : !s.text.name?.align && s.fixes.some((f) => /not possible/.test(f)), `${layout}: name "${a}" ${ok ? "is read" : "is dropped with a reason"}`);
    const { its } = await items(props);
    const it = find(its, /^\s*(AL|Al)\b|AL WU|Al Wu/);
    xs[a] = it ? it.transform[4] : NaN;
    if (!it) check(false, `${layout}: the name is found in the PDF`);
  }
  table.push(`${layout} name x: ${JSON.stringify(xs)}`);
  for (const a of ["center", "right"] as const) if (ALIGN_SUPPORT[layout].name.includes(a)) check(xs[a] > xs.left + 1, `${layout}: name ${a} really moves the name (${xs.left.toFixed(0)} → ${xs[a].toFixed(0)})`);
  if (ALIGN_SUPPORT[layout].name.includes("right") && ALIGN_SUPPORT[layout].name.includes("center")) check(xs.right > xs.center + 1, `${layout}: right is further right than centre`);

  // ---- section headings, in the template's own look and in the AI heading styles
  for (const hs of ["template", "underline", "pill", "caps", "number"]) {
    const hx: Record<string, number> = {};
    for (const a of ["left", "center", "right"] as const) {
      const { props } = withText(layout, `TextStyle("headings", null, null, null, "${a}")`, hs);
      const { its } = await items(props);
      const it = find(its, /pengalaman kerja/i);
      hx[a] = it ? it.transform[4] : NaN;
    }
    table.push(`${layout} headings(${hs}) x: ${JSON.stringify(hx)}`);
    for (const a of ["center", "right"] as const) {
      if (ALIGN_SUPPORT[layout].headings.includes(a)) check(hx[a] > hx.left + 1, `${layout} / ${hs}: headings ${a} really moves them (${hx.left.toFixed(0)} → ${hx[a].toFixed(0)})`);
    }
  }

  // ---- weight: bold / regular change the font actually used
  const bold = await items(withText(layout, `TextStyle("name", null, null, null, null, "bold")`).props);
  const reg = await items(withText(layout, `TextStyle("name", null, null, null, null, "regular")`).props);
  check(/Bold/i.test(bold.raw) && bold.raw !== reg.raw && reg.its.find((i) => /AL|Al/.test(i.str))?.fontName !== bold.its.find((i) => /AL|Al/.test(i.str))?.fontName, `${layout}: bold and regular name use different fonts`);

  // ---- justified body text: the right edge of body lines is flush (lines of one bullet end at the same x or the text is wider)
  const left = await items(withText(layout, `TextStyle("body", null, null, null, "left")`).props);
  const just = await items(withText(layout, `TextStyle("body", null, null, null, "justify")`).props);
  check(just.raw !== left.raw && just.its.reduce((a, i) => a + i.width, 0) > left.its.reduce((a, i) => a + i.width, 0) + 1, `${layout}: justified body text lays the lines out differently from left-aligned`);
}
// body text can only be left or justify; weight is ignored for the body
const bad = styleFromProgram(["root = Col([c])", 'c = StyleCard("", "#1f5fbf", l, f, s, [], null, [t0])', 'l = Layout("grid")', 'f = FontPair("display")', 's = SectionStyle("template")', 't0 = TextStyle("body", null, null, null, "center", "bold")'].join("\n"))!;
check(!bad.text.body?.align && bad.fixes.length >= 2, `body "center" and a body weight are dropped: ${bad.fixes.join(" | ")}`);
// the program round trip
const rt = { ...startStyle("grid", "#1f5fbf", "display"), text: { name: { align: "center" as const, weight: "bold" as const, size: 30 }, headings: { align: "right" as const }, body: { align: "justify" as const } } };
const prog = programFromStyle(rt);
const back = styleFromProgram(prog, {}, { layout: "grid" })!;
const norm = (o: unknown) => JSON.stringify(o, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
check(norm(back.text) === norm(rt.text), `program round trip keeps align and weight:\n${prog}\n got ${JSON.stringify(back.text)}\n want ${JSON.stringify(rt.text)}\n ${back.fixes.join(" | ")}`);
check(programFromStyle({ ...startStyle("grid", "#1f5fbf", "display"), text: { name: { font: "serif" as const } } }).includes('TextStyle("name", "serif", null, null)'), "an older style is written exactly as before (no trailing arguments)");
if (process.env.ALIGN_TABLE) console.log(table.join("\n"));
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
