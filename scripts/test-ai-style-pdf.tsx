// AI Style in the PDF, with the tester's long CV "Bima" (no AI calls unless PROGRAMS is given):
//  - the text is real text: every word of the plain template is still there (copyable),
//  - no text touches a solid shape (pdf.js text boxes vs the drawn shapes),
//  - soft shapes are pale enough for every text colour, and every shape is drawn before the
//    first text of the page (so it lies behind the text),
//  - no two text lines overlap, the page count stays sane.
// Styles: the 3 mock styles, a "stress" style per layout (5 shapes on every position + a band)
// and, with PROGRAMS=<file.json> (an array of OpenUI Lang programs), real AI styles.
// Usage: npm run test:ai-style-pdf [outDir]
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

import { applyAiStyle, CvDocument, type CvDocumentProps, type CvLabels } from "../src/components/pdf/cv-document";
import { fitCv } from "../src/components/pdf/fit";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { mockFor } from "../src/lib/ai-mock";
import { AI_LAYOUTS, type AiStyle, contrast, drawStyle, HEADING_STYLES, softFill, styleFromProgram, TEXT_INK } from "../src/lib/ai-style";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";

registerCvFonts(path.resolve("public/fonts"));
const out = process.argv[2] || ".test-build/ai-style-pdf";
fs.mkdirSync(out, { recursive: true });
const photo = `data:image/png;base64,${fs.readFileSync("scripts/assets/sample-photo.png").toString("base64")}`;
const labels: CvLabels = { summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek", activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir" };
const cv = normalizeCv(bimaCv as unknown as Cv);
const base: CvDocumentProps = { cv, profile: { ...bimaProfile, photo }, template: "boldname", format: "id", labels, accent: "#1f5fbf", showPhoto: true, custom: {}, paper: "a4" };

let fails = 0;
const check = (label: string, ok: boolean, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};

// ---- the styles
const styles: { name: string; style: AiStyle; program?: string }[] = [];
process.env.AI_MOCK = "ok";
for (let n = 0; n < 3; n++) {
  const plan = mockFor({ task: "cv-style", lang: "id", wish: "lebih berani, nuansa hijau", current: { template: "boldname", accent: "#1f5fbf", font: "display" }, jobTypes: [], avoid: Array.from({ length: n }, () => "x"), layoutFree: true })({} as never);
  styles.push({ name: `mock${n + 1}`, style: styleFromProgram(plan.program!)!, program: plan.program });
}
AI_LAYOUTS.forEach((layout, i) =>
  styles.push({
    name: `stress-${layout}`,
    style: styleFromProgram(
      [
        "root = Col([card])",
        `card = StyleCard("stress", "#8a2236", l, f, s, [a, b, c, d, e], band)`,
        `l = Layout("${layout}")`,
        `f = FontPair("${["display", "serif", "tinos", "arimo"][i % 4]}")`,
        `s = SectionStyle("${HEADING_STYLES[i % 4]}")`,
        `band = AccentBand("${["top", "bottom", "left"][i % 3]}", "thick")`,
        `a = Shape("circle", "top-right", "solid", "l")`,
        `b = Shape("dot-grid", "top-left", "solid", "l")`,
        `c = Shape("corner-block", "bottom", "solid", "l")`,
        `d = Shape("band", "side-left", "solid", "l")`,
        `e = Shape("${["circle", "corner-block", "band", "dot-grid"][i % 4]}", "behind-name", "soft", "l")`,
      ].join("\n"),
    )!,
  }),
);
if (process.env.PROGRAMS) {
  const programs = JSON.parse(fs.readFileSync(process.env.PROGRAMS, "utf8")) as string[];
  programs.forEach((p, i) => {
    const st = styleFromProgram(p, { layout: "boldname", accent: "#1f5fbf" });
    check(`real AI program ${i + 1} reads as a style`, !!st, st ? `${st.layout} ${st.heading} ${st.font} ${st.accent} ${st.shapes.length} shapes, fixes: ${st.fixes.join("; ") || "none"}` : p.slice(0, 120));
    if (st) styles.push({ name: `ai${i + 1}`, style: st, program: p });
  });
}

// ---- helpers
type Item = { str: string; transform: number[]; width: number; height: number };
const words = (t: string) => t.split(/\s+/).map((w) => w.replace(/[·•,.;:()]/g, "")).filter((w) => w && !/^\d{2}$/.test(w));
async function render(p: CvDocumentProps) {
  const fitted = await fitCv(p, async (q) => new Uint8Array(await renderToBuffer(<CvDocument {...q} />)));
  return fitted;
}
async function pageData(bytes: Uint8Array) {
  const pdf = await getDocument({ data: bytes.slice(), useSystemFonts: true }).promise;
  const pages: { items: Item[]; text: string; ops: { fnArray: number[]; argsArray: unknown[][] } }[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pg = await pdf.getPage(n);
    const c = await pg.getTextContent({ disableNormalization: true });
    const items = c.items.filter((i) => "str" in i) as Item[];
    pages.push({ items, text: items.map((i) => i.str).join(" "), ops: (await pg.getOperatorList()) as never });
  }
  return { pages, H: (await pdf.getPage(1)).view[3] };
}
function overlaps(items: Item[]) {
  const boxes = items.filter((i) => i.str.trim() && i.transform[1] === 0).map((i) => ({ s: i.str, x0: i.transform[4], y0: i.transform[5], x1: i.transform[4] + i.width, y1: i.transform[5] + i.height * 0.72 }));
  const found: string[] = [];
  for (let a = 0; a < boxes.length; a++)
    for (let b = a + 1; b < boxes.length; b++) {
      const A = boxes[a], B = boxes[b];
      const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
      const h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (w <= 1 || h <= 1) continue;
      const small = Math.min((A.x1 - A.x0) * (A.y1 - A.y0), (B.x1 - B.x0) * (B.y1 - B.y0));
      if (small > 0 && (w * h) / small > 0.25) found.push(`"${A.s.slice(0, 18)}" × "${B.s.slice(0, 18)}"`);
    }
  return found;
}
const hex = (a: unknown) => (typeof a === "string" ? a.toLowerCase() : Array.isArray(a) ? `#${a.map((x) => Number(x).toString(16).padStart(2, "0")).join("")}` : "");

// ---- the plain template text (reference for "nothing lost")
const plainWords = new Map<string, string[]>();
for (const layout of AI_LAYOUTS) {
  const { bytes } = await render({ ...base, template: layout });
  const d = await pageData(bytes);
  plainWords.set(layout, words(d.pages.map((p) => p.text).join(" ")));
}

for (const { name, style } of styles) {
  const props = applyAiStyle({ ...base, template: "classic" }, style);
  const { bytes, pages, fit } = await render(props);
  fs.writeFileSync(path.join(out, `ai-${name}.pdf`), bytes);
  const d = await pageData(bytes);
  const p1 = d.pages[0];
  const H = d.H;
  const issues: string[] = [];

  // text: every word of the plain template is still there, as text
  const have = new Set(words(d.pages.map((p) => p.text).join(" ")).map((w) => w.toLowerCase()));
  const lost = (plainWords.get(style.layout) ?? []).filter((w) => !have.has(w.toLowerCase()));
  if (lost.length) issues.push(`lost words: ${[...new Set(lost)].slice(0, 6).join(", ")}`);
  for (const must of ["BIMA", "Digital Marketing Specialist", "Meta Ads", "Looker Studio"]) if (!d.pages.map((p) => p.text).join(" ").replace(/\s+/g, " ").toLowerCase().includes(must.toLowerCase())) issues.push(`missing "${must}"`);

  // geometry: no text box on page 1 touches a solid shape
  const drawn = drawStyle(style, "a4", props.custom?.side === "right");
  let hits = 0;
  const hitWords: string[] = [];
  for (const it of p1.items) {
    if (!it.str.trim()) continue;
    const x0 = it.transform[4];
    const x1 = x0 + it.width;
    const yb = H - it.transform[5];
    const box = { x0, x1, y0: yb - it.height * 0.8, y1: yb + it.height * 0.2 };
    for (const dr of drawn) {
      if (dr.tone !== "solid") continue;
      for (const pr of dr.prims) {
        const hit =
          pr.type === "rect"
            ? pr.x < box.x1 && pr.x + pr.w > box.x0 && pr.y < box.y1 && pr.y + pr.h > box.y0
            : Math.hypot(Math.max(box.x0 - pr.cx, 0, pr.cx - box.x1), Math.max(box.y0 - pr.cy, 0, pr.cy - box.y1)) < pr.r;
        if (hit) {
          hits++;
          if (hitWords.length < 4) hitWords.push(it.str.slice(0, 20));
          break;
        }
      }
    }
  }
  if (hits) issues.push(`${hits} text items touch a solid shape: ${hitWords.join(" | ")}`);

  // soft shapes: pale enough for ink and accent text
  const soft = softFill(style.accent);
  if (drawn.some((x) => x.tone === "soft") && !(contrast(soft, TEXT_INK) >= 12 && contrast(soft, style.accent) >= 4.2)) issues.push(`soft fill ${soft} too dark`);

  // z-order: the shape colours are filled before the first text on page 1
  const firstText = p1.ops.fnArray.findIndex((f) => f === OPS.showText || f === OPS.showSpacedText);
  const fills = p1.ops.fnArray.map((f, i) => (f === OPS.setFillRGBColor ? hex(p1.ops.argsArray[i]?.[0] ?? p1.ops.argsArray[i]) : null));
  const softAt = fills.map((c, i) => (c === soft ? i : -1)).filter((i) => i >= 0);
  if (drawn.some((x) => x.tone === "soft") && (!softAt.length || softAt.some((i) => i > firstText))) issues.push(`soft fill drawn after text (${softAt.slice(0, 3)} vs ${firstText})`);
  const accentAt = fills.indexOf(style.accent.toLowerCase());
  if (drawn.some((x) => x.tone === "solid") && (accentAt < 0 || accentAt > firstText)) issues.push(`shapes not drawn before the text (${accentAt} vs ${firstText})`);

  // numbered headings: 01, 02, … once each, no gaps; in reading order on page 1 columns
  if (style.heading === "number") {
    const numOf = (x: string) => /^(\d{2})(\s|$)/.exec(x.trim())?.[1];
    const nums = d.pages.flatMap((p) => p.items.map((i) => numOf(i.str)).filter(Boolean)).map(Number);
    const sorted = [...nums].sort((a, b) => a - b);
    if (!nums.length || new Set(nums).size !== nums.length || sorted.some((n, i) => n !== i + 1)) issues.push(`heading numbers ${nums.join(",")}`);
    // inside one column (same x) the numbers go down the page in order
    const byX = new Map<number, { y: number; n: number }[]>();
    for (const it of p1.items) if (numOf(it.str)) { const x = Math.round(it.transform[4]); byX.set(x, [...(byX.get(x) ?? []), { y: H - it.transform[5], n: Number(numOf(it.str)) }]); }
    for (const col of byX.values()) { col.sort((a, b) => a.y - b.y); if (col.some((c, i) => i && c.n < col[i - 1].n)) issues.push(`numbers out of order in a column: ${col.map((c) => c.n).join(",")}`); }
  }
  const stacked = d.pages.flatMap((p) => overlaps(p.items));
  if (stacked.length) issues.push(`overlapping text: ${stacked.slice(0, 2).join(", ")}`);
  if (pages > 3) issues.push(`${pages} pages`);
  check(`${name} (${style.layout}, ${style.heading}, ${style.shapes.length} shapes${style.band ? " + band" : ""})`, issues.length === 0, issues.join("; ") || `pages=${pages}${fit < 1 ? ` fit=${fit.toFixed(2)}` : ""}`);
}

// ATS templates never get the style, even when asked
const ats = applyAiStyle({ ...base, template: "classic" }, { ...styles[0].style, layout: "classic" as never });
check("an ATS layout in a style is ignored (no shapes, ATS template unchanged)", !ats.aiStyle && ats.template === "classic");

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
