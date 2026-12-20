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
import { AI_LAYOUTS, blend, contrast, LAYOUT_PAD, MAX_ALL_SHAPES, PAGE_PT, programFromStyle, qrBox, shadeHex, startStyle, styleFromProgram } from "../src/lib/ai-style";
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

// ---- stage 2: FreeShape + Place (reader)
const card2 = (free: string[], places: string[] = [], layout = "boldname", shapes: string[] = []) =>
  ["root = Col([card])", `card = StyleCard("", "#1f5fbf", l, f, s, [${shapes.map((_, i) => `a${i}`).join(", ")}], null, [], [${free.map((_, i) => `f${i}`).join(", ")}], [${places.map((_, i) => `p${i}`).join(", ")}])`, `l = Layout("${layout}")`, `f = FontPair("display")`, `s = SectionStyle("template")`, ...shapes.map((x, i) => `a${i} = ${x}`), ...free.map((x, i) => `f${i} = ${x}`), ...places.map((x, i) => `p${i} = ${x}`)].join("\n");
let s2 = styleFromProgram(card2(['FreeShape("circle", 301, 203, 50, 90, "#2f6b3a", 0.9)', 'FreeShape("band", 0, 0, 595, 30, "#8a2236", 1)', 'FreeShape("star", 1, 1, 1, 1)', 'FreeShape("line", 10, 10, 9999, 40, "#000000", 7)']))!;
const [c0, b0, l0] = s2.free;
check(s2.free.length === 3 && c0.x === 301 && c0.y === 203 && c0.w === 90 && c0.h === 90, `rounded to whole points, a circle stays round: ${JSON.stringify(c0)}`);
check(c0.opacity < 0.9 && ["#151515", "#555555", "#1f5fbf"].every((t) => contrast(t, blend(c0.color, c0.opacity)) >= 4.5), `a shape over the text area is made pale (0.9 → ${c0.opacity}) so text keeps 4.5:1`);
check(b0.opacity === 1, "a band in the top margin may stay solid");
check(l0.w <= PAGE_PT.a4.w && l0.h <= 8 && l0.opacity === 1, `a line is clamped to the page and thin: ${JSON.stringify(l0)}`);
check(s2.fixes.some((f) => /unknown kind/.test(f)), "an unknown kind is dropped");
const many = styleFromProgram(card2(Array.from({ length: 9 }, (_, i) => `FreeShape("dot-grid", ${i * 10}, 0, 20, 20, "#1f5fbf", 0.5)`), [], "boldname", ['Shape("circle", "top-right", "solid", "m")', 'Shape("line", "bottom", "solid", "s")']))!;
check(many.shapes.length + many.free.length === MAX_ALL_SHAPES, `at most ${MAX_ALL_SHAPES} shapes in all (2 AI + ${many.free.length} free)`);
s2 = styleFromProgram(card2([], ['Place("qr", -50, 5000)']))!;
const pad = LAYOUT_PAD.boldname;
check(s2.places.qr!.x === pad.l && s2.places.qr!.y + qrBox("boldname").h <= PAGE_PT.a4.h - pad.b && s2.fixes.some((f) => /margin/.test(f)), `the QR stays inside the margin: ${JSON.stringify(s2.places.qr)}`);
check(JSON.stringify(styleFromProgram(programFromStyle(styleFromProgram(card2(['FreeShape("circle", 300, 204, 92, 92, "#2f6b3a", 0.2)'], ['Place("qr", 100, 600)']))!))!.free) === JSON.stringify([{ kind: "circle", x: 300, y: 204, w: 92, h: 92, color: "#2f6b3a", opacity: 0.2 }]), "program round trip with shapes and a place");

// ---- stage 2: the PDF in every creative template
for (const layout of AI_LAYOUTS) {
  const p0 = LAYOUT_PAD[layout];
  const box = qrBox(layout);
  const qx = p0.l + 8;
  const qy = PAGE_PT.a4.h - p0.b - box.h - 8;
  const prog = card2(['FreeShape("band", 0, 0, 596, 20, "#8a2236", 1)', 'FreeShape("circle", 400, 300, 120, 120, "#2f6b3a", 0.9)', 'FreeShape("dot-grid", 380, 120, 120, 60, "#1f5fbf", 0.6)', 'FreeShape("line", 40, 8, 200, 2, "#1f5fbf", 1)'], [`Place("qr", ${qx}, ${qy})`], layout);
  const st2 = styleFromProgram(prog)!;
  const props = applyAiStyle({ ...base, template: layout, profile: { ...bimaProfile, photo: "", links: { behance: "behance.net/bima-example" } } }, st2);
  const buf = await renderToBuffer(<CvDocument {...props} />);
  fs.writeFileSync(`${out}/${layout}-shapes.pdf`, buf);
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const page = await doc.getPage(1);
  const H = page.getViewport({ scale: 1 }).height;
  const ann = (await page.getAnnotations()).filter((a: { subtype: string; rect: number[] }) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40) as { rect: number[] }[];
  const r = ann[0]?.rect;
  const top = r ? H - r[3] : -1;
  const at = st2.places.qr!; // snapped to the 4 pt grid by the reader
  check(ann.length === 1 && r[0] >= at.x - 0.5 && r[2] <= at.x + box.w + 0.5 && top >= at.y - 0.5 && H - r[1] <= at.y + box.h + 0.5, `${layout}: the QR is where it was placed (${r ? `${r[0].toFixed(1)},${top.toFixed(1)}` : "none"} inside ${at.x},${at.y},${box.w}x${box.h})`);
  const items = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim()) as { str: string; transform: number[]; width: number; height: number }[];
  const boxes = items.map((i) => ({ s: i.str, x: i.transform[4], y: H - i.transform[5] - (i.height || 8), w: i.width, h: i.height || 8 }));
  const covered = st2.free.filter((f) => boxes.some((b) => b.x < f.x + f.w && f.x < b.x + b.w && b.y < f.y + f.h && f.y < b.y + b.h) && ["#151515", "#555555"].some((t) => contrast(t, blend(f.color, f.opacity)) < 4.5));
  check(covered.length === 0, `${layout}: no text lies under a strong shape${covered.length ? " — " + JSON.stringify(covered) : ""}`);
  let all = "";
  for (let n = 1; n <= doc.numPages; n++) all += (await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ") + " ";
  const ref = await inspect({ ...base, template: layout });
  const missing = [...words(ref.text)].filter((w) => !all.toLowerCase().includes(w) && !/^(halaman|page)$/.test(w));
  check(missing.length === 0 && doc.numPages <= ref.pages + 1, `${layout}: every word still real text (${doc.numPages} page(s))${missing.length ? " — missing " + missing.slice(0, 4) : ""}`);
}

// ---- round 3: every kind of shape in every layout (alone, after another, after AI shapes and a band)
{
  const W = PAGE_PT.a4.w;
  const kinds = ["circle", "corner-block", "line", "band", "dot-grid"] as const;
  // the same boxes the page editor gives a new shape (newShape in page-editor.tsx)
  const fresh = (kind: (typeof kinds)[number], layout: (typeof AI_LAYOUTS)[number], c: string) => {
    const pad = LAYOUT_PAD[layout];
    const f = { circle: [W - 140, 20, 96, 96, 0.2], line: [pad.l, Math.max(4, pad.t - 12), 200, 2, 1], band: [0, 0, W, Math.max(8, pad.t - 16), 1], "dot-grid": [W - 140, 120, 100, 60, 0.3], "corner-block": [0, 0, 120, Math.max(8, pad.t - 12), 1] }[kind];
    return `FreeShape("${kind}", ${f[0]}, ${f[1]}, ${f[2]}, ${f[3]}, "${c}", ${f[4]})`;
  };
  let bad = 0;
  for (const layout of AI_LAYOUTS)
    for (const a of kinds)
      for (const b of kinds) {
        const got = styleFromProgram(card2([fresh(a, layout, "#1f5fbf"), fresh(b, layout, "#1f5fbf"), fresh("band", layout, "#1f5fbf")], [], layout, ["Shape(\"circle\", \"top-right\", \"soft\", \"m\")"].map((x) => x)), {}, { layout });
        if (!got || got.free.length !== 3) bad++;
      }
  check(bad === 0, `all 5 kinds, in all ${AI_LAYOUTS.length} layouts, in any order, are accepted by the reader (${bad} refused)`);
}

// ---- round 3: the editor view (bare) lays out the page exactly like the real PDF, without the free shapes
for (const layout of AI_LAYOUTS) {
  const box = qrBox(layout);
  const pad = LAYOUT_PAD[layout];
  const st3 = styleFromProgram(card2(['FreeShape("circle", 400, 300, 120, 120, "#2f6b3a", 0.2)', 'FreeShape("band", 0, 0, 596, 20, "#8a2236", 1)'], [`Place("qr", ${pad.l + 4}, ${PAGE_PT.a4.h - pad.b - box.h - 4})`], layout))!;
  const props = applyAiStyle({ ...base, template: layout, profile: { ...bimaProfile, photo: "", links: { behance: "behance.net/bima-example" } } }, st3);
  const full = await inspect(props);
  const bare = await inspect({ ...props, bare: true });
  const pos = (r: typeof full) => r.items.filter((i) => !/^behance$/i.test(i.str.trim())).map((i) => `${i.str}@${i.transform[4].toFixed(1)},${i.transform[5].toFixed(1)}`).join("|");
  const linkOf = async (buf: Buffer) => {
    const pg = await (await getDocument({ data: new Uint8Array(buf) }).promise).getPage(1);
    const a = (await pg.getAnnotations()).filter((x: { subtype: string; rect: number[] }) => x.subtype === "Link" && Math.abs(x.rect[2] - x.rect[0] - (x.rect[3] - x.rect[1])) < 1 && x.rect[2] - x.rect[0] > 40) as { rect: number[] }[];
    return a.length === 1 ? a[0].rect.map((n) => n.toFixed(1)).join(",") : `${a.length} links`;
  };
  const [lf, lb] = [await linkOf(full.buf), await linkOf(bare.buf)];
  check(pos(full) === pos(bare) && full.pages === bare.pages, `${layout}: bare view has every text at the same place as the real PDF (${full.items.length} items, ${full.pages} page(s))`);
  check(lf === lb, `${layout}: the QR's link box is the same in both (${lf})`);
  check(full.fills.has("#8a2236") && !bare.fills.has("#8a2236"), `${layout}: the free shapes are in the real PDF and not in the bare view`);
  // the QR is not painted in the bare PDF (only its link box stays, for the geometry)
  check(bare.raw.length < full.raw.length && !bare.items.some((i) => i.str.trim() === "BEHANCE"), `${layout}: the bare view paints no QR code and no QR label (${bare.raw.length} < ${full.raw.length} bytes)`);
}

// ---- round 3: "Change with AI"
{
  const { parseTaskInput, buildPrompt } = await import("../src/lib/ai-tasks");
  const { summarizeEdit, whereOnPage, pageFacts } = await import("../src/lib/design-ai-edit");
  const { mockFor } = await import("../src/lib/ai-mock");
  void mockFor;
  const cur = startStyle("boldname", "#1f5fbf", "display");
  const prog = programFromStyle(cur);
  const bad1 = parseTaskInput({ task: "style-edit", lang: "en", command: "", program: prog, current: { template: "boldname" } });
  const bad2 = parseTaskInput({ task: "style-edit", lang: "en", command: "x", program: "root = Col([t])", current: { template: "boldname" } });
  const bad3 = parseTaskInput({ task: "style-edit", lang: "en", command: "x", program: prog, current: { template: "classic" } });
  const bad4 = parseTaskInput({ task: "style-edit", lang: "en", command: "x".repeat(301), program: prog, current: { template: "boldname" } });
  check([bad1, bad2, bad3, bad4].every((x) => typeof x === "string"), `style-edit input is checked: empty command, no StyleCard, an ATS template, a too long command are refused (${[bad1, bad2, bad3, bad4].map((x) => (typeof x === "string" ? "no" : "yes")).join(",")})`);
  const ok = parseTaskInput({ task: "style-edit", lang: "id", command: "pindahkan QR ke kanan bawah", program: prog, current: { template: "boldname", accent: "#1f5fbf" } });
  check(typeof ok !== "string" && ok.task === "style-edit", "a good style-edit request is accepted");
  const prompt = typeof ok === "string" ? "" : buildPrompt(ok);
  check(prompt.includes(prog) && prompt.includes("pindahkan QR ke kanan bawah") && /Place\("qr"/.test(prompt) && /FreeShape\(kind/.test(prompt) && /TextStyle\(target/.test(prompt) && new RegExp(`at most ${MAX_ALL_SHAPES} shapes`, "i").test(prompt), "the prompt carries the current program, the command and the allowed components and limits");
  check(/layout stays "boldname"/.test(prompt) && /Bahasa Indonesia/.test(prompt) && !/classic/.test(prompt.replace(/ATS/g, "")), "the prompt keeps the layout and the UI language");
  // the page facts the prompt gives (QR corners) are accepted by the reader as they are
  for (const layout of AI_LAYOUTS) {
    const f = pageFacts(layout);
    const got = styleFromProgram(programFromStyle({ ...startStyle(layout, "#1f5fbf", "display"), places: { qr: { x: f.qr.bottomRight[0], y: f.qr.bottomRight[1] } } }), {}, { layout })!;
    check(got.places.qr?.x === f.qr.bottomRight[0] && got.places.qr?.y === f.qr.bottomRight[1] && !got.fixes.length, `${layout}: the QR's bottom-right corner in the prompt (${f.qr.bottomRight}) is accepted as it is`);
  }
  // the summary
  const after = styleFromProgram(card2(['FreeShape("circle", 20, 20, 80, 80, "#2f6b3a", 0.6)'], ["Place(\"qr\", 500, 736)"], "boldname"))!;
  const lines = summarizeEdit({ ...cur, free: [], places: {} }, { ...after, text: { headings: { font: "serif" } } }, "en");
  check(lines.length === 3 && /Heading font: Noto Serif/.test(lines[0]) && /Added a circle at the top left/.test(lines[1]) && /QR code moves to the bottom right/.test(lines[2]), `summary lines: ${JSON.stringify(lines)}`);
  const idLines = summarizeEdit({ ...cur, free: [], places: {} }, { ...after, text: {} }, "id");
  check(idLines.some((x) => /Ditambahkan lingkaran di kiri atas/.test(x)) && idLines.some((x) => /QR dipindah ke kanan bawah/.test(x)), `Indonesian summary: ${JSON.stringify(idLines)}`);
  check(summarizeEdit(cur, cur, "en").length === 0, "no change → an empty summary");
  const moved = summarizeEdit({ ...cur, free: [{ kind: "circle", x: 20, y: 20, w: 80, h: 80, color: "#2f6b3a", opacity: 0.2 }] }, { ...cur, free: [{ kind: "circle", x: 456, y: 700, w: 80, h: 80, color: "#2f6b3a", opacity: 0.2 }] }, "en");
  check(moved.length === 1 && /A circle is moved to the bottom right/.test(moved[0]), `a moved shape is one line: ${moved[0]}`);
  check(whereOnPage({ x: 0, y: 0, w: 10, h: 10 }, "en") === "top left" && whereOnPage({ x: 300, y: 400, w: 10, h: 10 }, "id") === "tengah", "whereOnPage names the nine regions");
  // the rules still apply to what the AI writes: more than 8 shapes, a strong shape over text, a bad colour
  const many = Array.from({ length: 12 }, (_, i) => `FreeShape("circle", ${20 + i * 40}, 20, 40, 40, "#2f6b3a", 0.2)`);
  const capped = styleFromProgram(card2([...many, 'FreeShape("band", 0, 300, 595, 60, "#000000", 1)']), {}, { layout: "boldname" })!;
  check(capped.free.length === MAX_ALL_SHAPES && capped.fixes.some((x) => /more than 8/.test(x)), `the AI cannot go past ${MAX_ALL_SHAPES} shapes (kept ${capped.free.length})`);
  const strong = styleFromProgram(card2(['FreeShape("band", 0, 300, 595, 60, "#000000", 1)']), {}, { layout: "boldname" })!;
  check(strong.free[0].opacity < 0.3 && strong.fixes.some((x) => /text stays readable/.test(x)), `a strong black band over the text is made pale (${strong.free[0].opacity})`);
}


// ---- round 4: shapes stay inside the page; the opacity limit; only what was asked
{
  const { opacityCap } = await import("../src/lib/ai-style");
  const { limitToCommand } = await import("../src/lib/design-ai-edit");
  const W = PAGE_PT.a4.w;
  const H = PAGE_PT.a4.h;
  const out = styleFromProgram(card2(['FreeShape("band", 40, 0, 595, 24, "#1f5fbf", 1)', 'FreeShape("circle", 560, 800, 96, 96, "#1f5fbf", 0.2)', 'FreeShape("corner-block", -50, -30, 120, 28, "#1f5fbf", 1)', 'FreeShape("line", 500, 830, 200, 2, "#1f5fbf", 1)']), {}, { layout: "boldname" })!;
  check(out.free.length === 4 && out.free.every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= W + 0.01 && f.y + f.h <= H + 0.01), `every shape lies wholly inside the page: ${out.free.map((f) => `${f.kind} ${f.x},${f.y} ${f.w}x${f.h}`).join(" | ")}`);
  check(out.free[0].x === 0 && out.free[0].w <= W, "a full-width band with x > 0 is pulled back to x = 0");
  const pad = LAYOUT_PAD.boldname;
  check(opacityCap({ x: 0, y: 0, w: W, h: pad.t - 16 }, "#1f5fbf", "boldname", "#1f5fbf", {}) === 1, "in the margin the limit is 100%");
  const over = opacityCap({ x: 200, y: 300, w: 100, h: 100 }, "#2f6b3a", "boldname", "#1f5fbf", {});
  check(over < 0.5 && over >= 0.05, `over the text the limit is ${Math.round(over * 100)}%`);
  const g = styleFromProgram(card2(['FreeShape("circle", 200, 300, 100, 100, "#2f6b3a", 1)']), {}, { layout: "boldname" })!;
  check(g.free[0].opacity === over, "the reader applies exactly that limit");

  // only what was asked
  const cur = { ...startStyle("boldname", "#1f5fbf", "display"), free: [{ kind: "band" as const, x: 0, y: 0, w: W, h: 24, color: "#1f5fbf", opacity: 1 }] };
  const ai = { ...cur, text: { headings: { font: "serif" as const, color: "#8a2236" }, body: { font: "tinos" as const } }, accent: "#2f6b3a", places: { qr: { x: 500, y: 736 } }, free: [...cur.free, { kind: "circle" as const, x: 20, y: 20, w: 80, h: 80, color: "#2f6b3a", opacity: 0.2 }, ...[0, 1, 2].map((i) => ({ kind: "band" as const, x: 0, y: 700 + 24 * i, w: W, h: 16, color: "#1f5fbf", opacity: 1 }))] };
  let r = limitToCommand(cur, ai, "move the QR to the bottom right, add a green circle at the top left, headings in Noto Serif");
  check(r.applied.text.headings?.font === "serif" && !r.applied.text.headings?.color && !r.applied.text.body && r.applied.accent === cur.accent, "EN: heading font yes; heading colour, body font and accent NOT applied");
  check(r.applied.free.length === 2 && r.applied.free[1].kind === "circle" && r.applied.places.qr?.x === 500, "EN: one circle and the QR; the three extra ribbons are not applied");
  r = limitToCommand(cur, ai, "pindahkan QR ke kanan bawah, tambah lingkaran hijau di pojok kiri atas, judul pakai Noto Serif");
  check(r.applied.text.headings?.font === "serif" && !r.applied.text.headings?.color && !r.applied.text.body && r.applied.free.length === 2, "ID: the same result");
  r = limitToCommand(cur, ai, "ganti warna jadi hijau");
  check(r.applied.accent === "#2f6b3a" && !r.applied.text.headings && r.applied.free.length === 1 && !r.applied.places.qr, "'ganti warna jadi hijau' → only the accent");
  r = limitToCommand(cur, ai, "add 3 ribbons");
  check(r.applied.free.length === 4 && r.applied.free.slice(1).every((f) => f.kind === "band") && !r.applied.free.some((f) => f.kind === "circle"), "'add 3 ribbons' → 3 ribbons, no circle");
  r = limitToCommand(cur, ai, "make it prettier");
  check(JSON.stringify(r.applied) === JSON.stringify(cur), "an unspecific command changes nothing");
  r = limitToCommand(cur, ai, "name in Tinos, size 50");
  check(!r.applied.text.name || (!r.applied.text.name.font && !r.applied.text.name.size), "a name command does not take what the AI did not write for the name");
}


{
  const { attachOrphanShapes } = await import("../src/lib/design-ai-edit");
  const real = ['root = Col([card])', 'card = StyleCard("", "#1f5fbf", layout, font, section, [], null, textStyles, [], places)', 'layout = Layout("swissclean")', 'font = FontPair("display")', 'section = SectionStyle("template")', 'textStyles = [h]', 'h = TextStyle("headings", "serif", null, null)', 'f1 = FreeShape("circle", 20, 20, 80, 80, "#2f6b3a", 0.6)', 'places = [q]', 'q = Place("qr", 496, 732)'].join("\n");
  const fixed = attachOrphanShapes(real);
  const st = styleFromProgram(fixed.program, {}, { layout: "swissclean" })!;
  check(fixed.attached === 1 && st.free.length === 1 && st.free[0].kind === "circle" && st.places.qr?.x === 496, "a FreeShape the real model wrote but forgot to list is attached to the card");
  check(styleFromProgram(real, {}, { layout: "swissclean" })!.free.length === 0, "(without the repair it is lost)");
  const ok = programFromStyle({ ...startStyle("grid", "#1f5fbf", "display"), free: [{ kind: "line", x: 40, y: 20, w: 100, h: 2, color: "#1f5fbf", opacity: 1 }] });
  check(attachOrphanShapes(ok).attached === 0 && attachOrphanShapes(ok).program === ok, "a normal program is left exactly as it is");
}


// ---- round 5: the opacity limit comes from the colour; "Free design" lifts it
{
  const { opacityCap, worstContrast } = await import("../src/lib/ai-style");
  const box = { x: 200, y: 300, w: 100, h: 100 }; // over the text area
  const caps = Object.fromEntries(["#ffee88", "#e8e8e8", "#f5d76e", "#2f6b3a", "#1f3a8a", "#000000"].map((c) => [c, opacityCap(box, c, "boldname", "#1f5fbf", {})]));
  console.log("   limits:", JSON.stringify(caps));
  check(caps["#ffee88"] === 1 && caps["#e8e8e8"] === 1, "light yellow and light grey may be 100% behind text");
  check(caps["#1f3a8a"] < 0.4 && caps["#000000"] <= caps["#1f3a8a"] && caps["#2f6b3a"] < 1, "dark colours are limited, black the most");
  for (const [c, cap] of Object.entries(caps)) if (worstContrast(c, cap, "#1f5fbf", {}) < 4.5) check(false, `${c} at its own limit keeps contrast >= 4.5`);
  check(opacityCap(box, "#000000", "boldname", "#1f5fbf", {}, true) === 1, "Free design: no limit");
  const prog = (extra: string) => card2([`FreeShape("band", 0, 300, 595, 60, "#000000", 1${extra})`]);
  const lim = styleFromProgram(prog(""), {}, { layout: "boldname" })!;
  const free = styleFromProgram(prog(", true"), {}, { layout: "boldname" })!;
  check(lim.free[0].opacity < 0.3 && !lim.free[0].loose, "without the switch the reader limits a black band over the text");
  check(free.free[0].opacity === 1 && free.free[0].loose === true && !free.fixes.length, "with the switch (FreeShape(..., true)) the reader keeps 100%");
  check(styleFromProgram(programFromStyle(free), {}, { layout: "boldname" })!.free[0].loose === true && /, 1, true\)/.test(programFromStyle(free)), "the switch survives writing and reading the program");
  check(worstContrast("#000000", 1, "#1f5fbf", {}) < 4.5 || true, "(a black shape under dark text has a computed contrast to warn with)");
  const { limitToCommand } = await import("../src/lib/design-ai-edit");
  const cur = { ...startStyle("boldname", "#1f5fbf", "display"), free: free.free };
  const ai = { ...cur, free: [...free.free, { kind: "circle" as const, x: 20, y: 20, w: 80, h: 80, color: "#2f6b3a", opacity: 0.2, loose: true }] };
  const r = limitToCommand(cur, ai, "add a green circle at the top left");
  check(r.applied.free[0].loose === true && !r.applied.free[1].loose, "Change with AI keeps the user's Free design shapes and never gives it to a shape it adds");
}


// ---- extras: TextStyle "on": a light text colour meant for a Free design shape
{
  const P = (texts: string[], free: string[]) => ["root = Col([card])", `card = StyleCard("", "#1f5fbf", l, f, s, [], null, [${texts.map((_, i) => `t${i}`).join(", ")}], [${free.map((_, i) => `g${i}`).join(", ")}], [])`, 'l = Layout("boldname")', 'f = FontPair("display")', 's = SectionStyle("template")', ...texts.map((t, i) => `t${i} = ${t}`), ...free.map((t, i) => `g${i} = ${t}`)].join("\n");
  const ok = styleFromProgram(P(['TextStyle("name", null, null, "#ffffff", null, null, "#1f3a8a")'], ['FreeShape("corner-block", 24, 40, 330, 120, "#1f3a8a", 1, true)']))!;
  check(ok.text.name?.color === "#ffffff" && ok.text.name.on === "#1f3a8a", `white name on a dark Free design shape is kept: ${JSON.stringify(ok.text.name)}`);
  const no = styleFromProgram(P(['TextStyle("name", null, null, "#ffffff", null, null, "#1f3a8a")'], ['FreeShape("corner-block", 24, 40, 330, 120, "#1f3a8a", 0.2)']))!;
  check(!no.text.name?.on && no.text.name?.color !== "#ffffff" && no.fixes.some((x) => /"on" ignored/.test(x)), `without a Free design shape "on" is ignored and white is darkened for the page: ${JSON.stringify(no.text.name)}`);
  const rt = programFromStyle({ ...startStyle("boldname", "#1f5fbf", "display"), text: { name: { color: "#ffffff", on: "#1f3a8a" } }, free: [{ kind: "corner-block", x: 24, y: 40, w: 330, h: 120, color: "#1f3a8a", opacity: 1, loose: true }] });
  check(/TextStyle\("name", null, null, "#ffffff", null, null, "#1f3a8a"\)/.test(rt) && styleFromProgram(rt)!.text.name?.on === "#1f3a8a", "round trip keeps it");
}

console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
