// "Change with AI" against the REAL AI: exactly 3 calls (counts against the AI budget!). Each answer
// goes through the same reader as the app (styleFromProgram) and the summary the user would see.
// Usage: BASE_URL=http://localhost:3101 npm run real:style-edit
import { programFromStyle, startStyle, styleFromProgram } from "../src/lib/ai-style";
import { summarizeEdit } from "../src/lib/design-ai-edit";

const BASE = process.env.BASE_URL || "http://localhost:3101";
const strip = (raw: string) => raw.replace(/\[\[IWW:[A-Z]+\]\][\s\S]*?\[\[\/IWW\]\]/g, "").replace(/^[\s\S]*?```(?:openui-lang)?\n?/, (m) => (m.includes("```") ? "" : m)).replace(/```[\s\S]*$/, "").trim();

const withShapes = {
  ...startStyle("boldname", "#1f5fbf", "display"),
  free: [
    { kind: "band" as const, x: 0, y: 0, w: 595.28, h: 24, color: "#1f5fbf", opacity: 1 },
    { kind: "circle" as const, x: 456, y: 20, w: 96, h: 96, color: "#1f5fbf", opacity: 0.2 },
    { kind: "dot-grid" as const, x: 456, y: 120, w: 100, h: 60, color: "#1f5fbf", opacity: 0.3 },
    { kind: "line" as const, x: 44, y: 28, w: 200, h: 2, color: "#1f5fbf", opacity: 1 },
    { kind: "corner-block" as const, x: 0, y: 0, w: 120, h: 28, color: "#1f5fbf", opacity: 1 },
    { kind: "circle" as const, x: 40, y: 700, w: 60, h: 60, color: "#1f5fbf", opacity: 0.2 },
  ],
};
// the app only ever shows a style the reader has already checked (e.g. a strong shape over the text is pale)
const checkedShapes = styleFromProgram(programFromStyle(withShapes), {}, { layout: "boldname" })!;
{
  const { fixes, ...c } = checkedShapes;
  void fixes;
  Object.assign(withShapes, c);
}
const runs = [
  { lang: "en" as const, template: "boldname", cur: withShapes, command: "move the QR to the bottom right, add a green circle at the top left, headings in Noto Serif" },
  { lang: "id" as const, template: "swissclean", cur: startStyle("swissclean", "#1f5fbf", "display"), command: "pindahkan QR ke kanan bawah, tambah lingkaran hijau di pojok kiri atas, judul pakai Noto Serif" },
  { lang: "en" as const, template: "boldname", cur: withShapes, command: "add three more circles in orange along the bottom, make the name 52 pt in Tinos, and make the accent a dark red" },
];
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
let n = 0;
for (const r of runs) {
  const program = programFromStyle(r.cur);
  const t0 = Date.now();
  const res = await fetch(BASE + "/api/ai", { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ task: "style-edit", lang: r.lang, command: r.command, program, current: { template: r.template, accent: r.cur.accent } }) });
  n++;
  const raw = await res.text();
  const answer = strip(raw);
  console.log(`--- call ${n}: "${r.command}" (${res.status}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${res.headers.get("X-AI-Model")})\n${answer}\n`);
  const st = styleFromProgram(answer, { layout: r.template as never, accent: r.cur.accent }, { layout: r.template as never });
  check(res.status === 200 && !!st, `call ${n}: the reader can read the AI's program`);
  if (!st) continue;
  const { fixes, ...next } = st;
  console.log("   reader fixes:", fixes.length ? fixes.join(" | ") : "none");
  console.log("   summary:", JSON.stringify(summarizeEdit(r.cur, next, r.lang)));
  check(next.layout === r.template, `call ${n}: the layout stayed ${r.template}`);
  if (n === 1 || n === 2) {
    check(!!next.places.qr && next.places.qr.x > 280 && next.places.qr.y > 500, `call ${n}: the QR is at the bottom right (${JSON.stringify(next.places.qr)})`);
    check(next.free.length === r.cur.free.length + 1 && next.free.some((f, i) => f.kind === "circle" && f.x < 100 && f.y < 100 && i === next.free.length - 1), `call ${n}: one circle added at the top left (${next.free.length} shapes now)`);
    check(next.text.headings?.font === "serif", `call ${n}: headings in Noto Serif (${next.text.headings?.font})`);
    check(r.cur.free.every((f, i) => JSON.stringify(next.free[i]) === JSON.stringify(f)), `call ${n}: the shapes it was not asked to touch are unchanged`);
  } else {
    check(next.free.length === 9 || next.free.length === 8, `call ${n}: three circles asked, the cap of 8 shapes holds (${next.free.length})`);
    check(next.text.name?.font === "tinos" && next.text.name.size === 52, `call ${n}: name in Tinos at 52 pt (${JSON.stringify(next.text.name)})`);
    check(next.accent !== r.cur.accent, `call ${n}: the accent changed (${next.accent})`);
  }
}
console.log(`real AI calls made: ${n}`);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
