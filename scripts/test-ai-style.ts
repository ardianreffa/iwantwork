// AI Style reader (no AI calls): styleFromProgram keeps every rule whatever the AI wrote, and
// drawStyle keeps solid shapes inside the page margin for every layout, kind, position and size.
// Usage: npm run test:ai-style
import { wishChangesLayout } from "@/lib/ai-style";
import { AI_LAYOUTS, contrast, drawStyle, LAYOUT_PAD, MAX_SHAPES, PAGE_PT, SHAPE_KINDS, SHAPE_POSITIONS, softFill, styleFromProgram, TEXT_INK, type AiStyle } from "@/lib/ai-style";
import { buildPrompt, parseTaskInput } from "@/lib/ai-tasks";
import { mockFor } from "@/lib/ai-mock";

let fails = 0;
const check = (label: string, ok: boolean, extra = "") => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);
};

const card = (args: string, parts: string[]) => ["root = Col([card])", `card = StyleCard(${args})`, ...parts].join("\n");

// 1. a normal program
const good = styleFromProgram(
  card(`"Hijau tegas untuk pemasar digital.", "#2f6b3a", l, f, s, [a, b], band`, [`l = Layout("accentgrid")`, `f = FontPair("serif")`, `s = SectionStyle("number")`, `band = AccentBand("left", "thick")`, `a = Shape("circle", "top-right", "solid", "l")`, `b = Shape("dot-grid", "bottom", "soft")`]),
);
check("reads layout, accent, font, heading, band, shapes", !!good && good.layout === "accentgrid" && good.accent === "#2f6b3a" && good.font === "serif" && good.heading === "number" && good.band?.edge === "left" && good.shapes.length === 2 && good.fixes.length === 0, JSON.stringify(good));

// 2. rules the reader enforces
const many = styleFromProgram(card(`"x", "#2f6b3a", l, f, s, [a, b, c, d, e, g, h]`, [`l = Layout("grid")`, `f = FontPair("display")`, `s = SectionStyle("pill")`, ...["a", "b", "c", "d", "e", "g", "h"].map((n) => `${n} = Shape("circle", "top-left")`)]));
check(`more than ${MAX_SHAPES} shapes → ${MAX_SHAPES}`, many?.shapes.length === MAX_SHAPES, String(many?.shapes.length));
const ats = styleFromProgram(card(`"x", "#2f6b3a", l`, [`l = Layout("classic")`]), { layout: "classic" });
check("ATS layout is refused (falls back to a creative layout)", !!ats && ats.layout !== ("classic" as string) && AI_LAYOUTS.includes(ats.layout), ats?.layout);
const neon = styleFromProgram(card(`"x", "#7CFF6B", l`, [`l = Layout("minimal")`]));
check("a light / neon accent is darkened to contrast >= 4.5 with white", !!neon && contrast(neon.accent, "#ffffff") >= 4.5 && neon.fixes.some((f) => f.includes("darkened")), `${neon?.accent} ${neon && contrast(neon.accent, "#ffffff").toFixed(2)}`);
const named = styleFromProgram(card(`"x", "green", l`, [`l = Layout("minimal")`]), { accent: "#0b6e69" });
check("an accent that is not #rrggbb → the current accent", named?.accent === "#0b6e69", named?.accent);
const long = styleFromProgram(card(`"satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas dua belas tiga belas empat belas lima belas", "#2f6b3a", l`, [`l = Layout("grid")`]));
check("reason cut to 14 words", long?.reason.split(" ").length === 14, long?.reason);
const behind = styleFromProgram(card(`"x", "#2f6b3a", l, f, s, [a, b]`, [`l = Layout("boldname")`, `f = FontPair("arimo")`, `s = SectionStyle("caps")`, `a = Shape("corner-block", "behind-name", "solid")`, `b = Shape("star", "top-left")`]));
check("behind-name is always soft; an unknown kind is dropped", behind?.shapes.length === 1 && behind.shapes[0].tone === "soft", JSON.stringify(behind?.shapes));
const side = styleFromProgram(card(`"x", "#1f5fbf", l, f, s, [a, b, c]`, [`l = Layout("sidebar")`, `f = FontPair("display")`, `s = SectionStyle("caps")`, `a = Shape("circle", "behind-name")`, `b = Shape("band", "side-left")`, `c = Shape("circle", "top-right")`]));
check("sidebar: no shapes under the dark sidebar", side?.shapes.length === 1 && side.shapes[0].position === "top-right", JSON.stringify(side?.shapes));
const noReason = styleFromProgram(card(`reason, "#2f6b3a", l`, [`l = Layout("grid")`]));
check("an undefined reason does not drop the card", noReason?.layout === "grid" && noReason.reason === "", JSON.stringify(noReason));
check("no StyleCard → null (nothing applied)", styleFromProgram(`root = Col([t])\nt = Title("hi")`) === null && styleFromProgram("") === null);
check("a half-streamed program does not crash", (() => { try { styleFromProgram(`root = Col([card])\ncard = StyleCard("x", "#2f6b3a", l, f`); return true; } catch { return false; } })());

// 3. geometry: solid shapes never reach the content area, soft fills keep contrast
let solidOut = 0;
let total = 0;
const bad: string[] = [];
for (const layout of AI_LAYOUTS)
  for (const paper of ["a4", "letter"] as const)
    for (const flip of [false, true])
      for (const kind of SHAPE_KINDS)
        for (const position of SHAPE_POSITIONS)
          for (const size of ["s", "m", "l"] as const) {
            const st: AiStyle = { layout, accent: "#2f6b3a", font: "display", heading: "caps", band: { edge: "top", thickness: "thick" }, shapes: [{ kind, position, tone: position === "behind-name" ? "soft" : "solid", size }], reason: "", text: {}, free: [], places: {}, fixes: [] };
            const { w: W, h: H } = PAGE_PT[paper];
            const pad = { ...LAYOUT_PAD[layout] };
            if (layout === "sidebar") {
              pad.l = flip ? 30 : 196;
              pad.r = flip ? 196 : 30;
            }
            const content = { x0: pad.l, y0: pad.t, x1: W - pad.r, y1: H - pad.b };
            for (const d of drawStyle(st, paper, flip)) {
              if (d.tone !== "solid") continue;
              total++;
              for (const p of d.prims) {
                const [a, b, c, e] = p.type === "rect" ? [p.x, p.y, p.x + p.w, p.y + p.h] : [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r];
                // a circle's bounding box may touch the content corner while the circle does not; test the circle itself
                const hit =
                  p.type === "rect"
                    ? a < content.x1 && c > content.x0 && b < content.y1 && e > content.y0
                    : Math.hypot(Math.max(content.x0 - p.cx, 0, p.cx - content.x1), Math.max(content.y0 - p.cy, 0, p.cy - content.y1)) < p.r;
                if (hit) {
                  solidOut++;
                  if (bad.length < 5) bad.push(`${layout}/${paper}/${flip}/${kind}/${position}/${size}`);
                  break;
                }
              }
            }
          }
check(`solid shapes stay in the margin (${total} combinations)`, solidOut === 0, bad.join(", "));
const accents = ["#2f6b3a", "#1f5fbf", "#8a2236", "#5b3a8a", "#b4531a", "#0b6e69", "#1b2a4a", "#3b3f46"];
const softOk = accents.every((a) => contrast(softFill(a), "#ffffff") <= 1.12 && contrast(softFill(a), TEXT_INK) >= 12 && contrast(softFill(a), a) >= 4.2);
check("soft fills: near-white, ink and accent text keep their contrast", softOk, accents.map((a) => `${softFill(a)} ${contrast(softFill(a), a).toFixed(1)}`).join(" "));

// 4. the server task and the mock agree with the reader
const input = parseTaskInput({ task: "cv-style", lang: "id", wish: "lebih berani, nuansa hijau", current: { template: "boldname", accent: "#1f5fbf", font: "display" }, jobTypes: ["Digital Marketing"], avoid: [] });
check("cv-style task accepted for a creative template", typeof input !== "string");
check("cv-style refused for an ATS template", typeof parseTaskInput({ task: "cv-style", lang: "id", wish: "hijau", current: { template: "classic" } }) === "string");
if (typeof input !== "string") {
  const prompt = buildPrompt(input);
  check("prompt: user wish fenced, shape limit and contrast stated", prompt.includes('"""\nlebih berani, nuansa hijau\n"""') && prompt.includes("0-5 Shape") && prompt.includes("4.5:1"));
  const seen = new Set<string>();
  for (let n = 0; n < 3; n++) {
    const inp = { ...input, avoid: Array.from({ length: n }, (_, i) => `style ${i}`) };
    process.env.AI_MOCK = "ok";
    const plan = mockFor(inp)({ model: "m", provider: "openui" } as never);
    const st = plan.program ? styleFromProgram(plan.program) : null;
    if (st) seen.add(`${st.heading} ${st.shapes.length}`);
    check(`mock style ${n + 1} reads cleanly`, !!st && st.fixes.length === 0 && st.accent === "#2f6b3a", st ? `${st.layout} ${st.shapes.length} shapes ${st.fixes.join(";")}` : "null");
  }
  check("three mock styles differ", seen.size === 3, [...seen].join(", "));

  // the layout follows the user's template unless the wish asks for another
  check("prompt: layout locked to the chosen template", prompt.includes('layout = Layout("boldname")   (exactly this') && !prompt.includes("pick one of"));
  for (const w of ["ganti tata letak, lebih hijau", "a different layout please", "pakai dua kolom"]) check(`wish asks for a layout: "${w}"`, wishChangesLayout(w));
  for (const w of ["lebih berani, nuansa hijau", "elegant and calm", "seperti desainer muda"]) check(`wish keeps the layout: "${w}"`, !wishChangesLayout(w));
  const free = parseTaskInput({ ...input, wish: "ganti tata letak, nuansa hijau" });
  check("layout-change wish: the prompt lets the AI pick a layout", typeof free !== "string" && free.task === "cv-style" && free.layoutFree && buildPrompt(free).includes("pick one of"));
  for (const tpl of ["minimal", "sideprofile", "swissclean"]) {
    const inp = parseTaskInput({ ...input, current: { template: tpl, accent: "#1f5fbf", font: "display" } });
    const plan = typeof inp === "string" ? null : mockFor(inp)({ model: "m", provider: "openui" } as never);
    const st = plan?.program ? styleFromProgram(plan.program) : null;
    check(`template ${tpl} chosen → the style uses ${tpl}`, st?.layout === tpl, st?.layout);
  }
  const prog = mockFor(input)({ model: "m", provider: "openui" } as never).program!;
  const moved = styleFromProgram(prog, {}, { layout: "sidebar" });
  check("a style moved to another template keeps colour, font, headings", moved?.layout === "sidebar" && moved.accent === "#2f6b3a" && moved.heading === styleFromProgram(prog)!.heading);
  check("moved to sidebar: shapes under the sidebar dropped", !!moved && !moved.shapes.some((x) => x.position === "side-left" || x.position === "behind-name"));
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
