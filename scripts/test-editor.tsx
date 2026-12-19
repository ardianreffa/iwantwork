// Design editor, stage 1 (TextStyle: fonts, name size, colours), no AI calls:
//  - the reader: targets, fonts, size limits, colours made readable (also on the dark sidebar),
//    old AI programs unchanged, programFromStyle → styleFromProgram round trip
//  - the PDF in all 8 creative templates: the chosen fonts are embedded, the name has the chosen
//    size (or the template's own limit for a long name) and colour, the headings' colour, every
//    word is still real text, text colours keep contrast >= 4.5:1, nothing hangs
// Usage: npm run test:editor [outDir]
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

import { applyAiStyle, CvDocument, type CvDocumentProps, type CvLabels } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { AI_LAYOUTS, contrast, programFromStyle, shadeHex, startStyle, styleFromProgram } from "../src/lib/ai-style";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";

registerCvFonts(path.resolve("public/fonts"));
const out = process.argv[2] || ".test-build/editor";
fs.mkdirSync(out, { recursive: true });
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const card = (texts: string[], layout = "boldname", accent = "#1f5fbf") =>
  ["root = Col([card])", `card = StyleCard("", "${accent}", l, f, s, [], null, [${texts.map((_, i) => `t${i}`).join(", ")}])`, `l = Layout("${layout}")`, `f = FontPair("display")`, `s = SectionStyle("template")`, ...texts.map((t, i) => `t${i} = ${t}`)].join("\n");

// ---- the reader
let st = styleFromProgram(card(['TextStyle("name", "serif", 44, "#8a2236")', 'TextStyle("headings", "tinos", null, "#0b6e69")', 'TextStyle("body", "arimo")']))!;
check(st.text.name?.font === "serif" && st.text.name.size === 44 && st.text.name.color === "#8a2236", `name: ${JSON.stringify(st.text.name)}`);
check(st.text.headings?.font === "tinos" && st.text.headings.color === "#0b6e69" && st.text.body?.font === "arimo" && st.heading === "template", `headings + body: ${JSON.stringify(st.text)}`);
st = styleFromProgram(card(['TextStyle("name", "comic", 200, "#ffff00")', 'TextStyle("footer", "serif")', 'TextStyle("body", "sans", 30, "#ff0000")']))!;
check(!st.text.name?.font && st.text.name?.size === 64 && contrast(st.text.name!.color!, "#ffffff") >= 4.5, `wrong font dropped, size 200 → 64, yellow made readable: ${JSON.stringify(st.text.name)}`);
check(!("footer" in st.text) && st.text.body?.font === "sans" && !("color" in (st.text.body ?? {})), "unknown target dropped; body keeps the ink colour");
check(st.fixes.some((f) => /readable/.test(f)) && st.fixes.some((f) => /200 → 64/.test(f)), `fixes listed: ${st.fixes.join(" | ")}`);
st = styleFromProgram(card(['TextStyle("name", null, null, "#1a1a1a")'], "sidebar", "#1f5fbf"))!;
const dark = shadeHex("#1f5fbf", 0.74);
check(contrast(st.text.name!.color!, dark) >= 4.5, `sidebar: a dark name colour is lightened on the dark sidebar (${st.text.name!.color}, ${contrast(st.text.name!.color!, dark).toFixed(1)}:1)`);
const old = styleFromProgram(['root = Col([card])', 'card = StyleCard("x", "#2f6b3a", l, f, s, [a])', 'l = Layout("grid")', 'f = FontPair("serif")', 's = SectionStyle("caps")', 'a = Shape("circle", "top-right", "solid", "m")'].join("\n"))!;
check(old && JSON.stringify(old.text) === "{}" && old.shapes.length === 1 && old.heading === "caps", "an older AI program reads as before (no text styles)");
const rt = { ...startStyle("accentgrid", "#2f6b3a", "display"), text: { name: { font: "carlito" as const, size: 30, color: "#123456" }, headings: { color: "#0b6e69" }, body: { font: "tinos" as const } } };
const back = styleFromProgram(programFromStyle(rt))!;
check(JSON.stringify(back.text) === JSON.stringify(rt.text) && back.layout === "accentgrid" && back.heading === "template" && back.accent === rt.accent, `program round trip:\n${programFromStyle(rt)}`);
check(styleFromProgram(programFromStyle(old))!.shapes.length === 1, "round trip keeps AI shapes");

// ---- the PDF in every creative template
const labels: CvLabels = { summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek", activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir" };
const cv = normalizeCv(bimaCv as unknown as Cv);
const base: CvDocumentProps = { cv, profile: { ...bimaProfile, photo: "" }, template: "boldname", format: "id", labels, accent: "#1f5fbf", showPhoto: false, custom: {}, paper: "a4" };
const hex = (a: number[]) => `#${a.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
async function inspect(props: CvDocumentProps) {
  const buf = await renderToBuffer(<CvDocument {...props} />);
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(1);
  const items = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim()) as { str: string; transform: number[]; fontName: string }[];
  const ops = await page.getOperatorList();
  const fills = new Set<string>();
  for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === OPS.setFillRGBColor) fills.add(typeof ops.argsArray[i][0] === "string" ? String(ops.argsArray[i][0]).toLowerCase() : hex(ops.argsArray[i]));
  let text = "";
  for (let n = 1; n <= doc.numPages; n++) text += (await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ") + " ";
  return { buf, items, fills, text: text.replace(/\s+/g, " "), pages: doc.numPages, raw: buf.toString("latin1") };
}
const plain = await inspect({ ...base, template: "boldname" });
const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
for (const layout of AI_LAYOUTS) {
  const s = styleFromProgram(card(['TextStyle("name", "tinos", 40, "#8a2236")', 'TextStyle("headings", "carlito", null, "#0b6e69")', 'TextStyle("body", "arimo")'], layout, "#2f6b3a"))!;
  const props = applyAiStyle({ ...base, template: layout }, s);
  const t0 = Date.now();
  const r = await inspect(props);
  fs.writeFileSync(`${out}/${layout}.pdf`, r.buf);
  const ref = await inspect({ ...base, template: layout });
  check(r.pages <= ref.pages + 1 && Date.now() - t0 < 20000, `${layout}: rendered (${r.pages} page(s), plain ${ref.pages})`);
  check(/Tinos/.test(r.raw) && /Carlito/.test(r.raw) && /Arimo/.test(r.raw), `${layout}: name, heading and body fonts embedded (Tinos, Carlito, Arimo)`);
  const nameColor = s.text.name!.color!;
  const headColorOk = r.fills.has("#0b6e69") || layout === "sidebar";
  check(r.fills.has(nameColor) && headColorOk, `${layout}: name colour ${nameColor}${layout === "sidebar" ? " (lightened on the sidebar)" : ""} and headings colour used — fills: ${[...r.fills].slice(0, 8).join(" ")}`);
  // the name: the largest text on page 1 that is part of the name, at most 40 pt
  const nameParts = bimaProfile.fullName.toUpperCase().split(" ");
  const sizes = r.items.filter((i) => nameParts.some((w) => i.str.toUpperCase().includes(w))).map((i) => Math.hypot(i.transform[0], i.transform[1]));
  const max = Math.max(...sizes);
  check(sizes.length > 0 && max <= 40.5 && max >= (["swissclean", "minimal"].includes(layout) ? 10 : 20), `${layout}: name size ${max.toFixed(1)} pt (asked 40, a template may cap a long name)`);
  // (the running head "Halaman 2" only exists when the CV has a second page)
  const missing = [...words(ref.text)].filter((w) => !r.text.toLowerCase().includes(w) && !/^(halaman|page)$/.test(w));
  check(missing.length === 0, `${layout}: every word is still real, copyable text${missing.length ? " — missing " + missing.slice(0, 5) : ""}`);
  check(contrast(nameColor, layout === "sidebar" ? shadeHex("#2f6b3a", 0.74) : "#ffffff") >= 4.5 && contrast("#0b6e69", "#ffffff") >= 4.5, `${layout}: text colours keep contrast >= 4.5:1`);
}
void plain;
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
