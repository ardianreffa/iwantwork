/**
 * "AI Style" for creative CV templates. The AI writes an OpenUI Lang program from six design
 * components (StyleCard, Layout, FontPair, SectionStyle, AccentBand, Shape). The SAME program is:
 *   - rendered by the OpenUI renderer as a style card (src/components/genui/ai-style.tsx), and
 *   - read here as data by styleFromProgram(), which checks every value and returns a style the
 *     PDF (react-pdf) applies. Text in the PDF stays real text; shapes are drawn behind it.
 *
 * No React here: the parser is @openuidev/lang-core with a small library of the same schemas,
 * so the design page can read a program without loading the whole component library.
 *
 * Safety rules enforced by the reader (whatever the AI wrote):
 *   - only creative layouts (ATS templates never get shapes),
 *   - at most 5 shapes, kinds and positions only from fixed lists,
 *   - the accent is dark enough for text on white (contrast >= 4.5:1),
 *   - "solid" shapes stay in the page margin and never touch text;
 *     "soft" shapes may sit behind text but are so pale that text keeps its contrast,
 *   - shapes are always drawn first, i.e. behind the text.
 */
import { createLibrary, createParser, defineComponent, type ElementNode, isElementNode } from "@openuidev/lang-core";
import { z } from "zod";

import type { TemplateId } from "./store";

/* ---------------------------------- fixed lists ---------------------------------- */

export const AI_LAYOUTS = ["grid", "sidebar", "highlight", "minimal", "swissclean", "accentgrid", "boldname", "sideprofile"] as const;
export type AiLayout = (typeof AI_LAYOUTS)[number];
export const SHAPE_KINDS = ["circle", "corner-block", "band", "line", "dot-grid"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const SHAPE_POSITIONS = ["top-left", "top-right", "side-left", "bottom", "behind-name"] as const;
export type ShapePosition = (typeof SHAPE_POSITIONS)[number];
/** "template" keeps the template's own headings (the design editor starts from it). */
export const HEADING_STYLES = ["underline", "pill", "caps", "number", "template"] as const;
export type HeadingStyle = (typeof HEADING_STYLES)[number];
export const AI_FONTS = ["display", "serif", "tinos", "arimo"] as const;
export type AiFont = (typeof AI_FONTS)[number];
export const BAND_EDGES = ["top", "bottom", "left"] as const;
/** Fonts the design editor (TextStyle) can give the name, the headings and the body text. */
export const EDITOR_FONTS = ["display", "serif", "sans", "tinos", "arimo", "carlito"] as const;
export type EditorFont = (typeof EDITOR_FONTS)[number];
export const TEXT_TARGETS = ["name", "headings", "body"] as const;
export type TextTarget = (typeof TEXT_TARGETS)[number];
/** FreeShape: kinds, limits. All shapes together (Shape + FreeShape) are at most MAX_ALL_SHAPES. */
export const FREE_KINDS = ["circle", "corner-block", "line", "band", "dot-grid"] as const;
export type FreeKind = (typeof FREE_KINDS)[number];
export const MAX_ALL_SHAPES = 8;
/** Positions snap to this grid (points). */
/** The reader keeps positions and sizes in whole points (arrow keys and guide lines can land on any point). */
export const SNAP = 1;
/** The page editor's own grid while dragging freely (guide lines and arrow keys are exact). */
export const GRID = 4;
export const PLACE_TARGETS = ["qr", "name", "photo"] as const;
/** Layouts where the name block (name + job title) and the photo can be placed freely (the others say why). */
export const PLACE_LAYOUTS: Record<"name" | "photo", readonly AiLayout[]> = {
  name: ["grid", "highlight", "swissclean", "accentgrid", "boldname", "sideprofile"],
  photo: ["grid", "highlight", "accentgrid", "boldname", "sideprofile"],
};
export const PLACE_WHY: Partial<Record<AiLayout, [string, string]>> = {
  sidebar: ["In this design the name and photo sit on the dark side panel.", "Di desain ini nama dan foto ada di panel gelap samping."],
  minimal: ["In this design the name and photo are part of the left column.", "Di desain ini nama dan foto bagian dari kolom kiri."],
};
/** QR code size per creative layout (keep in step with QrBlock in cv-document.tsx); the label adds ~10 pt. */
export const QR_SIZE: Record<string, number> = { grid: 56, sidebar: 64, highlight: 54, minimal: 56, swissclean: 56, accentgrid: 54, boldname: 50, sideprofile: 56 };
/** Name size range of TextStyle (points); a template may still shrink a long name to fit its column. */
export const NAME_SIZE = { min: 14, max: 64 } as const;
export const MAX_SHAPES = 5;
export const MAX_REASON_WORDS = 14;

/** Short descriptions for the prompt (English; the AI writes the visible text in the UI language). */
export const LAYOUT_NOTES: Record<AiLayout, string> = {
  grid: "thin grid lines, big 'Resume.' title, labels in a left column",
  sidebar: "dark full-height sidebar with photo and name, content on the right",
  highlight: "large name with the job title on an accent ribbon",
  minimal: "very large job title top left, quiet two-column layout",
  swissclean: "small capital name, two clean columns, lots of white space",
  accentgrid: "big two-line name, accent dates, a two-column grid of lists",
  boldname: "huge bold name over two lines, narrow left column",
  sideprofile: "big name in a left column with the summary, content right",
};

/* ---------------------------------- the schemas ---------------------------------- */
// Shared with the React components (src/components/genui/ai-style.tsx): same names, same
// argument order, so the parser here maps positions to the same props as the renderer.

export const layoutProps = z.object({ template: z.enum(AI_LAYOUTS) });
export const fontPairProps = z.object({ pair: z.enum(AI_FONTS) });
export const sectionStyleProps = z.object({ heading: z.enum(HEADING_STYLES) });
export const accentBandProps = z.object({ edge: z.enum(BAND_EDGES), thickness: z.enum(["thin", "thick"]).optional() });
export const shapeProps = z.object({
  kind: z.enum(SHAPE_KINDS),
  position: z.enum(SHAPE_POSITIONS),
  tone: z.enum(["solid", "soft"]).optional(),
  size: z.enum(["s", "m", "l"]).optional(),
});

// lenient types: the reader checks every value (a wrong one drops only that value)
export const textStyleProps = z.object({ target: z.string(), font: z.string().optional(), size: z.number().optional(), color: z.string().optional(), align: z.string().optional(), weight: z.string().optional(), on: z.string().optional() });
export const freeShapeProps = z.object({ kind: z.string(), x: z.number(), y: z.number(), w: z.number(), h: z.number(), color: z.string().optional(), opacity: z.number().optional(), free: z.boolean().optional() });
export const placeProps = z.object({ target: z.string(), x: z.number(), y: z.number(), free: z.boolean().optional() });

export const DESCRIPTIONS = {
  FreeShape: `A decorative shape at a free place on page 1, drawn BEHIND the text. kind: ${FREE_KINDS.join(", ")}. x, y: top-left corner in points from the top-left of the page (A4 is 595 x 842); w, h: size in points. color: #rrggbb. opacity: 0.05-1. A shape over the text area is made pale automatically so text keeps contrast 4.5:1; only shapes in the page margin may be strong. free: true (set only by the user's own "Free design" switch; never write it) lifts that limit for one shape. At most ${MAX_ALL_SHAPES} shapes in all.`,
  Place: "Moves one element on page 1. target: qr (the portfolio QR code), name (the block with the name and job title) or photo (creative layouts that allow it). x, y: its top-left corner in points from the top-left of the page; the QR stays inside the page margin. free: true only by the user's own \"Free design\" switch (the editor then allows it to overlap text).",
  TextStyle: `Font, size and colour of one kind of text. target: name, headings or body. font: ${EDITOR_FONTS.join(", ")} (display = modern grotesk, serif = Noto Serif, sans = Noto Sans, tinos = Times-like, arimo = Arial-like, carlito = Calibri-like). size: only for the name, ${NAME_SIZE.min}-${NAME_SIZE.max} points. color: #rrggbb for the name or the headings (the app darkens or lightens it until text contrast is at least 4.5:1). Body text keeps the ink colour. align: name and headings left, center or right; body left or justify (a layout that cannot do an alignment ignores it). weight: bold or regular, for the name and headings (body text stays regular). on: only with a "Free design" shape: the #rrggbb of that shape, when this text sits on it (the colour is then checked against the shape, not the white page).`,
  Layout: `The page layout: one creative CV template id (${AI_LAYOUTS.join(", ")}). ATS templates are not allowed.`,
  FontPair: "Heading and body fonts: display (modern grotesk), serif (classic serif headings, sans body), tinos (Times-like), arimo (Arial-like).",
  SectionStyle: "How section headings look: underline (accent rule under the heading), pill (white text on an accent pill), caps (small accent capitals), number (01, 02… before each heading), template (the template's own headings).",
  AccentBand: "Optional solid accent strip along one page edge (top, bottom or left), inside the margin. thickness thin or thick.",
  Shape:
    "One decorative shape, drawn BEHIND the text. kind: circle, corner-block, band, line, dot-grid. position: top-left, top-right, side-left, bottom, behind-name. tone solid = strong accent, kept in the page margin; tone soft = very pale tint that may sit behind text (behind-name is always soft). size s, m or l.",
  StyleCard:
    "A CV style proposal shown as a card with a small page preview and buttons. reason: why it fits, at most 14 words. accent: one #rrggbb colour dark enough for text on white. At most 5 shapes.",
} as const;

const Layout = defineComponent({ name: "Layout", description: DESCRIPTIONS.Layout, props: layoutProps, component: null });
const FontPair = defineComponent({ name: "FontPair", description: DESCRIPTIONS.FontPair, props: fontPairProps, component: null });
const SectionStyle = defineComponent({ name: "SectionStyle", description: DESCRIPTIONS.SectionStyle, props: sectionStyleProps, component: null });
const AccentBand = defineComponent({ name: "AccentBand", description: DESCRIPTIONS.AccentBand, props: accentBandProps, component: null });
const Shape = defineComponent({ name: "Shape", description: DESCRIPTIONS.Shape, props: shapeProps, component: null });
const TextStyle = defineComponent({ name: "TextStyle", description: DESCRIPTIONS.TextStyle, props: textStyleProps, component: null });
const FreeShape = defineComponent({ name: "FreeShape", description: DESCRIPTIONS.FreeShape, props: freeShapeProps, component: null });
const Place = defineComponent({ name: "Place", description: DESCRIPTIONS.Place, props: placeProps, component: null });

export const styleCardProps = z.object({
  // optional for the parser (an undefined reference must not drop the whole card)
  reason: z.string().optional(),
  accent: z.string().optional(),
  // optional for the parser: a wrong value drops only that part, and the reader falls back
  layout: z.optional(Layout.ref),
  font: z.optional(FontPair.ref),
  section: z.optional(SectionStyle.ref),
  shapes: z.array(Shape.ref).optional(),
  band: z.optional(AccentBand.ref),
  // design editor (newer programs): font, size and colour per kind of text
  texts: z.array(TextStyle.ref).optional(),
  // design editor: shapes at a free place, and moved elements
  free: z.array(FreeShape.ref).optional(),
  places: z.array(Place.ref).optional(),
});

/* ------------------------------------ parsing ------------------------------------ */

let parser: ReturnType<typeof createParser> | null = null;
function getParser() {
  if (parser) return parser;
  const StyleCard = defineComponent({ name: "StyleCard", description: DESCRIPTIONS.StyleCard, props: styleCardProps, component: null });
  const Col = defineComponent({ name: "Col", description: "Vertical layout", props: z.object({ children: z.array(z.any()) }), component: null });
  const lib = createLibrary({ root: "Col", components: [Col, StyleCard, Layout, FontPair, SectionStyle, AccentBand, Shape, TextStyle, FreeShape, Place] });
  parser = createParser(lib.toJSONSchema(), "Col");
  return parser;
}

/* ----------------------------------- the style ----------------------------------- */

export type AiShape = { kind: ShapeKind; position: ShapePosition; tone: "solid" | "soft"; size: "s" | "m" | "l" };
export type AiStyle = {
  layout: AiLayout;
  /** Accent for text, rules and solid shapes; contrast with white >= 4.5. */
  accent: string;
  font: AiFont;
  heading: HeadingStyle;
  band: { edge: (typeof BAND_EDGES)[number]; thickness: "thin" | "thick" } | null;
  shapes: AiShape[];
  reason: string;
  /** TextStyle: per kind of text (only what was set). Colours are already readable on their background. */
  text: TextStyles;
  /** FreeShape: checked boxes in points on page 1 (opacity already capped over the text area). */
  free: FreeShapeT[];
  /** Place: moved elements (snapped, inside the margin). */
  places: { qr?: { x: number; y: number }; name?: { x: number; y: number; loose?: boolean }; photo?: { x: number; y: number; loose?: boolean } };
  /** What the reader changed to keep the rules (for the card and the tests). */
  fixes: string[];
  /** The user's own program (opts.own): name / heading colours kept as chosen, low contrast only reported. */
  lowContrast?: { target: "name" | "headings"; ratio: number }[];
};

/** `loose`: "Free design" (the user's switch): no opacity limit behind text; the page editor warns about readability instead. */
export type FreeShapeT = { kind: FreeKind; x: number; y: number; w: number; h: number; color: string; opacity: number; loose?: boolean };

export type Align = "left" | "center" | "right";
export type Weight = "regular" | "bold";
export type TextStyles = {
  /** on: the colour of the Free design shape this text sits on (its colour is checked against that shape). */
  name?: { font?: EditorFont; size?: number; color?: string; align?: Align; weight?: Weight; on?: string };
  headings?: { font?: EditorFont; color?: string; align?: Align; weight?: Weight; on?: string };
  body?: { font?: EditorFont; align?: "left" | "justify" };
};
export const ALIGNS = ["left", "center", "right"] as const;
export const BODY_ALIGNS = ["left", "justify"] as const;
export const WEIGHTS = ["regular", "bold"] as const;

/**
 * Which alignments each creative layout can really do for the name block and the section headings
 * (checked against the PDF in scripts/test-editor2-align.ts). A layout that draws a heading with a rule
 * after it, or puts the name in a fixed right-aligned column, says why in `ALIGN_WHY`.
 */
export const ALIGN_SUPPORT: Record<AiLayout, { name: readonly Align[]; headings: readonly Align[] }> = {
  grid: { name: ["left", "center", "right"], headings: ["left", "center", "right"] },
  sidebar: { name: ["left", "center", "right"], headings: ["left"] },
  highlight: { name: ["left", "center", "right"], headings: ["left", "center", "right"] },
  minimal: { name: ["left", "right"], headings: ["left", "right"] },
  swissclean: { name: ["left", "center", "right"], headings: ["left", "center", "right"] },
  accentgrid: { name: ["left", "center", "right"], headings: ["left"] },
  boldname: { name: ["left", "center", "right"], headings: ["left", "center", "right"] },
  sideprofile: { name: ["left", "center", "right"], headings: ["left", "center", "right"] },
};
export const ALIGN_WHY: Record<AiLayout, { name?: [string, string]; headings?: [string, string] }> = {
  grid: {},
  sidebar: { headings: ["The headings of this design sit in a column with a rule after them.", "Judul bagian di desain ini punya garis di sampingnya."] },
  highlight: {},
  minimal: { name: ["This design keeps the name in its left column: left or right only.", "Desain ini menaruh nama di kolom kiri: hanya kiri atau kanan."], headings: ["This design keeps its headings left or right in their column.", "Desain ini menaruh judul di kolom: hanya kiri atau kanan."] },
  swissclean: {},
  accentgrid: { headings: ["The headings of this design are small labels that stay left.", "Judul bagian di desain ini label kecil yang tetap di kiri."] },
  boldname: {},
  sideprofile: {},
};

/** The background behind a kind of text in a layout (the sidebar name sits on the dark sidebar). */
export const textBackground = (layout: AiLayout, target: TextTarget, accent: string) => (layout === "sidebar" && target === "name" ? shadeHex(accent, 0.74) : "#ffffff");

/** Darkens (on a light background) or lightens (on a dark one) a colour until contrast >= 4.5:1. */
export function readableOn(hex: string, bg: string) {
  const dark = contrast(bg, "#000000") < contrast(bg, "#ffffff");
  let c = hex;
  for (let a = 0.04; contrast(c, bg) < 4.5 && a <= 1.0001; a += 0.04) c = dark ? tintHex(hex, a) : shadeHex(hex, a);
  return c;
}

export const isAiLayout = (t: string): t is AiLayout => (AI_LAYOUTS as readonly string[]).includes(t);

const pick = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === "string" && (list as readonly string[]).includes(v.trim()) ? (v.trim() as T) : null);
const propsOf = (v: unknown): Record<string, unknown> => (isElementNode(v) ? v.props : v && typeof v === "object" ? (v as Record<string, unknown>) : {});

function findCard(node: unknown, depth = 0): ElementNode | null {
  if (depth > 6 || !node) return null;
  if (Array.isArray(node)) {
    for (const x of node) {
      const f = findCard(x, depth + 1);
      if (f) return f;
    }
    return null;
  }
  if (!isElementNode(node)) return null;
  if (node.typeName === "StyleCard") return node;
  for (const v of Object.values(node.props)) {
    const f = findCard(v, depth + 1);
    if (f) return f;
  }
  return null;
}

/**
 * Reads an AI Style program (OpenUI Lang) into a checked style, or null when it holds no
 * StyleCard. `fallback` is used for a missing or forbidden layout / accent.
 */
/** The wish asks for another layout ("ganti tata letak", "a different layout", "two columns"):
 *  only then may the AI change the user's template. */
export const wishChangesLayout = (wish: string) =>
  /\b(tata\s*letak|layout|susunan|ganti\s+template|template\s+lain|kolom|columns?|sidebar|arrangement|rearrange|struktur|structure)\b/i.test(wish);

/**
 * The style in a program. `opts.layout` (a creative template) is the template the user picked:
 * the style then uses that layout whatever the program says (the AI picks colour, fonts,
 * headings and shapes; the layout follows the user unless their wish asked for another).
 */
export function styleFromProgram(program: string, fallback: { layout?: TemplateId; accent?: string } = {}, opts: { layout?: TemplateId; own?: boolean } = {}): AiStyle | null {
  if (!program || !/StyleCard\s*\(/.test(program)) return null;
  let root: ElementNode | null = null;
  try {
    root = getParser().parse(program).root;
  } catch {
    return null;
  }
  const card = findCard(root);
  if (!card) return null;
  const p = card.props;
  const fixes: string[] = [];

  const rawLayout = propsOf(p.layout).template;
  let layout = pick(AI_LAYOUTS, rawLayout);
  if (!layout) {
    layout = fallback.layout && isAiLayout(fallback.layout) ? fallback.layout : "boldname";
    fixes.push(typeof rawLayout === "string" && rawLayout ? `layout "${rawLayout}" is not a creative template → ${layout}` : `no layout → ${layout}`);
  }
  if (opts.layout && isAiLayout(opts.layout)) layout = opts.layout;

  let accent = normHex(p.accent);
  if (!accent) {
    accent = normHex(fallback.accent) ?? "#1f5fbf";
    fixes.push("no valid accent colour → current accent");
  }
  const readable = readableAccent(accent);
  if (readable !== accent) {
    fixes.push(`accent ${accent} darkened to ${readable} so text stays readable`);
    accent = readable;
  }

  const font = pick(AI_FONTS, propsOf(p.font).pair) ?? "display";
  const heading = pick(HEADING_STYLES, propsOf(p.section).heading) ?? "underline";

  let band: AiStyle["band"] = null;
  if (p.band) {
    const b = propsOf(p.band);
    const edge = pick(BAND_EDGES, b.edge);
    if (edge) band = { edge, thickness: b.thickness === "thick" ? "thick" : "thin" };
  }

  const rawShapes = Array.isArray(p.shapes) ? p.shapes : [];
  const shapes: AiShape[] = [];
  for (const s of rawShapes) {
    const x = propsOf(s);
    const kind = pick(SHAPE_KINDS, x.kind);
    const position = pick(SHAPE_POSITIONS, x.position);
    if (!kind || !position) {
      fixes.push(`shape dropped (unknown ${!kind ? "kind" : "position"} ${JSON.stringify(!kind ? x.kind : x.position)})`);
      continue;
    }
    let tone: AiShape["tone"] = x.tone === "soft" ? "soft" : "solid";
    if (position === "behind-name" && tone === "solid") {
      tone = "soft";
      fixes.push("a shape behind the name is always soft");
    }
    if (kind === "line" && tone === "soft") tone = "solid"; // a pale hairline is invisible
    shapes.push({ kind, position, tone, size: x.size === "s" || x.size === "l" ? x.size : "m" });
  }
  if (shapes.length > MAX_SHAPES) {
    fixes.push(`${shapes.length} shapes → ${MAX_SHAPES}`);
    shapes.length = MAX_SHAPES;
  }
  if (layout === "sidebar") {
    // the dark sidebar covers the left side; a shape there would be hidden, a pale one behind
    // the white name would lower its contrast
    const kept = shapes.filter((s) => s.position !== "behind-name" && s.position !== "side-left");
    if (kept.length < shapes.length) fixes.push("shapes under the dark sidebar dropped");
    shapes.length = 0;
    shapes.push(...kept);
  }

  const words = String(p.reason ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length > MAX_REASON_WORDS) fixes.push(`reason shortened to ${MAX_REASON_WORDS} words`);
  const reason = words.slice(0, MAX_REASON_WORDS).join(" ");

  const text: TextStyles = {};
  const lowContrast: NonNullable<AiStyle["lowContrast"]> = [];
  // the "Free design" shapes (opacity as written): text may be meant to sit on one of them
  const looseBg = new Map<string, string>();
  for (const f of Array.isArray(p.free) ? p.free : []) {
    const x = propsOf(f);
    const c = normHex(x.color);
    if (x.free === true && c) looseBg.set(c, blend(c, typeof x.opacity === "number" && Number.isFinite(x.opacity) ? Math.max(0.05, Math.min(1, x.opacity)) : 0.15));
  }
  for (const t of Array.isArray(p.texts) ? p.texts : []) {
    const x = propsOf(t);
    const target = pick(TEXT_TARGETS, x.target);
    if (!target) {
      fixes.push(`text style dropped (unknown target ${JSON.stringify(x.target)})`);
      continue;
    }
    const f = pick(EDITOR_FONTS, x.font) ?? undefined;
    if (x.font !== undefined && x.font !== null && !f) fixes.push(`${target}: unknown font ${JSON.stringify(x.font)}`);
    let color = normHex(x.color) ?? undefined;
    // on: a Free design shape this text sits on; only when such a shape is really in the program
    let on: string | undefined;
    if (x.on !== undefined && x.on !== null && target !== "body") {
      const c = normHex(x.on);
      if (c && looseBg.has(c)) on = c;
      else fixes.push(`${target}: "on" ignored (no Free design shape ${JSON.stringify(x.on)})`);
    }
    if (color && target !== "body") {
      // contrast against what the text sits on: the Free design shape it is meant for, else the page / band
      const bg = on ? looseBg.get(on)! : textBackground(layout, target, accent);
      const ok = readableOn(color, bg);
      if (ok !== color && opts.own) {
        // the user's own choice (a picker, "Use light text"): kept, with a warning; never changed silently
        lowContrast.push({ target: target as "name" | "headings", ratio: Math.round(contrast(color, bg) * 10) / 10 });
      } else {
        if (ok !== color) fixes.push(`${target} colour ${color} adjusted to ${ok} so text stays readable`);
        color = ok;
      }
    } else color = undefined;
    // alignment and weight: only what the layout can do (see ALIGN_SUPPORT)
    let align: string | undefined;
    if (x.align !== undefined && x.align !== null) {
      const allowed: readonly string[] = target === "body" ? BODY_ALIGNS : ALIGN_SUPPORT[layout][target];
      if (allowed.includes(String(x.align))) align = String(x.align);
      else fixes.push(`${target}: alignment ${JSON.stringify(x.align)} is not possible in ${layout}`);
    }
    let weight: Weight | undefined;
    if (x.weight !== undefined && x.weight !== null) {
      if (target !== "body" && (WEIGHTS as readonly string[]).includes(String(x.weight))) weight = x.weight as Weight;
      else fixes.push(`${target}: weight ${JSON.stringify(x.weight)} ignored`);
    }
    if (target === "name") {
      const n = typeof x.size === "number" && Number.isFinite(x.size) ? Math.round(Math.max(NAME_SIZE.min, Math.min(NAME_SIZE.max, x.size))) : undefined;
      if (n !== undefined && n !== x.size) fixes.push(`name size ${x.size} → ${n}`);
      text.name = { ...text.name, ...(f && { font: f }), ...(n && { size: n }), ...(color && { color }), ...(align && { align: align as Align }), ...(weight && { weight }), ...(on && color && { on }) };
    } else if (target === "headings") text.headings = { ...text.headings, ...(f && { font: f }), ...(color && { color }), ...(align && { align: align as Align }), ...(weight && { weight }), ...(on && color && { on }) };
    else text.body = { ...text.body, ...(f && { font: f }), ...(align && { align: align as "left" | "justify" }) };
  }

  // FreeShape: inside the page, snapped, at most MAX_ALL_SHAPES with the AI shapes
  const page = PAGE_PT.a4;
  const free: FreeShapeT[] = [];
  // the text colours a shape may sit behind (ink, muted grey, accent, the chosen name / heading colours)
  for (const f of Array.isArray(p.free) ? p.free : []) {
    const x = propsOf(f);
    const kind = pick(FREE_KINDS, x.kind);
    const nums = [x.x, x.y, x.w, x.h].map(Number);
    if (!kind || nums.some((n) => !Number.isFinite(n))) {
      fixes.push(`free shape dropped (${!kind ? `unknown kind ${JSON.stringify(x.kind)}` : "bad numbers"})`);
      continue;
    }
    if (shapes.length + free.length >= MAX_ALL_SHAPES) {
      fixes.push(`more than ${MAX_ALL_SHAPES} shapes: the rest dropped`);
      break;
    }
    const snap = (n: number) => Math.round(n / SNAP) * SNAP;
    // a full-width shape stays exactly the page's width
    let w = Math.max(8, snap(nums[2]) >= page.w - 0.5 ? page.w : Math.min(page.w, snap(nums[2])));
    let h = Math.max(kind === "line" ? 1 : 8, Math.min(page.h, kind === "line" ? Math.min(nums[3], 8) : snap(nums[3])));
    if (kind === "circle") w = h = Math.max(w, h);
    // wholly inside the page: x + w <= page width, y + h <= page height
    w = Math.min(w, page.w);
    h = Math.min(h, page.h);
    const fx = Math.max(0, Math.min(page.w - w, snap(nums[0])));
    const fy = Math.max(0, Math.min(page.h - h, snap(nums[1])));
    const color = normHex(x.color) ?? accent;
    let opacity = typeof x.opacity === "number" && Number.isFinite(x.opacity) ? Math.max(0.05, Math.min(1, x.opacity)) : 0.15;
    // over the text area a shape must stay pale enough for every text colour on the page
    const loose = x.free === true;
    const cap = loose ? 1 : opacityCap({ x: fx, y: fy, w, h }, color, layout, accent, text);
    if (opacity > cap) {
      fixes.push(`free shape over the text area: opacity ${opacity} → ${cap} so text stays readable`);
      opacity = cap;
    }
    free.push({ kind, x: fx, y: fy, w, h, color, opacity: Math.round(opacity * 100) / 100, ...(loose && { loose: true }) });
  }

  // Place: the QR code, inside the margin
  const places: AiStyle["places"] = {};
  for (const pl of Array.isArray(p.places) ? p.places : []) {
    const x = propsOf(pl);
    const target = pick(PLACE_TARGETS, x.target);
    if (!target || !Number.isFinite(Number(x.x)) || !Number.isFinite(Number(x.y))) {
      fixes.push(`place dropped (${JSON.stringify(x.target)})`);
      continue;
    }
    const snap = (n: number) => Math.round(n / SNAP) * SNAP;
    if (target !== "qr") {
      if (!PLACE_LAYOUTS[target].includes(layout)) {
        fixes.push(`${target} cannot be moved in ${layout}`);
        continue;
      }
      // inside the page (the editor checks that it does not cover text)
      const px = Math.max(0, Math.min(page.w - 40, snap(Number(x.x))));
      const py = Math.max(0, Math.min(page.h - 40, snap(Number(x.y))));
      places[target] = { x: px, y: py, ...(x.free === true && { loose: true }) };
      continue;
    }
    const box = qrBox(layout);
    const pad = LAYOUT_PAD[layout];
    const qx = Math.max(pad.l, Math.min(page.w - pad.r - box.w, snap(Number(x.x))));
    const qy = Math.max(pad.t, Math.min(page.h - pad.b - box.h, snap(Number(x.y))));
    if (qx !== snap(Number(x.x)) || qy !== snap(Number(x.y))) fixes.push("QR code kept inside the page margin");
    places.qr = { x: qx, y: qy };
  }

  return { layout, accent, font, heading, band, shapes, reason, text, free, places, fixes, ...(lowContrast.length && { lowContrast }) };
}

/** What to draw for a FreeShape (points; the opacity is applied by the caller). */
export function freePrims(f: FreeShapeT): Prim[] {
  if (f.kind === "circle") return [{ type: "circle", cx: f.x + f.w / 2, cy: f.y + f.h / 2, r: Math.min(f.w, f.h) / 2, fill: f.color }];
  if (f.kind === "dot-grid") return dots(f.x, f.y, f.w, f.h, f.color, Math.max(1.2, Math.min(3, Math.min(f.w, f.h) / 12)));
  if (f.kind === "corner-block") return [{ type: "rect", x: f.x, y: f.y, w: f.w, h: f.h, fill: f.color, r: 0 }];
  if (f.kind === "line") return [{ type: "rect", x: f.x, y: f.y, w: f.w, h: Math.max(1, f.h), fill: f.color }];
  return [{ type: "rect", x: f.x, y: f.y, w: f.w, h: f.h, fill: f.color, r: Math.min(f.h / 2, 6) }];
}

/** The QR block (label + code) of a layout, in points. */
export const qrBox = (layout: AiLayout) => {
  const s = QR_SIZE[layout] ?? 54;
  const tile = layout === "sidebar" ? 8 : 0;
  return { w: s + tile, h: s + tile + 12 };
};

/** A box lies wholly in the page margin (outside the content area of page 1). */
export function inMargin(b: { x: number; y: number; w: number; h: number }, layout: AiLayout) {
  const { w: W, h: H } = PAGE_PT.a4;
  const pad = LAYOUT_PAD[layout];
  return b.x + b.w <= pad.l || b.x >= W - pad.r || b.y + b.h <= pad.t || b.y >= H - pad.b;
}

/**
 * The most opaque a shape may be at this place: 1 in the page margin, else the highest opacity at
 * which every text colour on the page (ink, grey, accent, the chosen name / heading colours) keeps
 * contrast >= 4.5. The reader enforces it; the page editor's slider shows it.
 */
export function opacityCap(box: { x: number; y: number; w: number; h: number }, color: string, layout: AiLayout, accent: string, text: TextStyles, loose = false) {
  if (loose || inMargin(box, layout)) return 1;
  return maxOpacity(color, textColorsOf(accent, text));
}

/** The text colours that can sit on a page (ink, grey, accent, the chosen name / heading colours). */
export const textColorsOf = (accent: string, text: TextStyles) => [TEXT_INK, "#555555", accent, text.name?.color, text.headings?.color].filter((c): c is string => !!c);

/** The lowest contrast any page text colour has on this shape at this opacity (over white paper). */
export const worstContrast = (color: string, opacity: number, accent: string, text: TextStyles) => Math.min(...textColorsOf(accent, text).map((t) => contrast(t, blend(color, opacity))));

/** Colour over white at an opacity. */
export const blend = (hex: string, opacity: number) => tintHex(hex, 1 - opacity);

/** The highest opacity (0.05 steps) at which every text colour keeps contrast >= 4.5 on the shape. */
export function maxOpacity(color: string, textColors: string[]) {
  for (let o = 1; o >= 0.05; o -= 0.05) {
    const c = blend(color, o);
    if (textColors.every((t) => contrast(t, c) >= 4.5)) return Math.round(o * 100) / 100;
  }
  return 0.05;
}

/* ------------------------------ writing a program ------------------------------- */

const q = (s: string) => JSON.stringify(s);

/** The style as an OpenUI Lang program (the design editor writes this; the reader reads it back). */
export function programFromStyle(s: Omit<AiStyle, "fixes">): string {
  const lines = ["root = Col([card])"];
  const shapeRefs = s.shapes.map((_, i) => `s${i + 1}`);
  const texts: string[] = [];
  const t = s.text ?? {};
  // TextStyle(target, font, size, color[, align, weight]): the last two only when set, so older programs read and write the same
  const tail = (align?: string, weight?: string, on?: string) => (on ? `, ${align ? q(align) : "null"}, ${weight ? q(weight) : "null"}, ${q(on)}` : align || weight ? `, ${align ? q(align) : "null"}${weight ? `, ${q(weight)}` : ""}` : "");
  if (t.name && (t.name.font || t.name.size || t.name.color || t.name.align || t.name.weight)) texts.push(`TextStyle("name", ${t.name.font ? q(t.name.font) : "null"}, ${t.name.size ?? "null"}, ${t.name.color ? q(t.name.color) : "null"}${tail(t.name.align, t.name.weight, t.name.on)})`);
  if (t.headings && (t.headings.font || t.headings.color || t.headings.align || t.headings.weight)) texts.push(`TextStyle("headings", ${t.headings.font ? q(t.headings.font) : "null"}, null, ${t.headings.color ? q(t.headings.color) : "null"}${tail(t.headings.align, t.headings.weight, t.headings.on)})`);
  if (t.body?.font || t.body?.align) texts.push(t.body.align ? `TextStyle("body", ${t.body.font ? q(t.body.font) : "null"}, null, null, ${q(t.body.align)})` : `TextStyle("body", ${q(t.body.font!)})`);
  const textRefs = texts.map((_, i) => `t${i + 1}`);
  const free = s.free ?? [];
  const freeRefs = free.map((_, i) => `f${i + 1}`);
  const places = [
    ...(s.places?.qr ? [`Place("qr", ${s.places.qr.x}, ${s.places.qr.y})`] : []),
    ...(["name", "photo"] as const).flatMap((k) => {
      const at = s.places?.[k];
      return at ? [`Place("${k}", ${at.x}, ${at.y}${at.loose ? ", true" : ""})`] : [];
    }),
  ];
  const placeRefs = places.map((_, i) => `p${i + 1}`);
  lines.push(`card = StyleCard(${q(s.reason ?? "")}, ${q(s.accent)}, layout, font, section, [${shapeRefs.join(", ")}], ${s.band ? "band" : "null"}, [${textRefs.join(", ")}], [${freeRefs.join(", ")}], [${placeRefs.join(", ")}])`);
  lines.push(`layout = Layout(${q(s.layout)})`, `font = FontPair(${q(s.font)})`, `section = SectionStyle(${q(s.heading)})`);
  if (s.band) lines.push(`band = AccentBand(${q(s.band.edge)}, ${q(s.band.thickness)})`);
  s.shapes.forEach((x, i) => lines.push(`${shapeRefs[i]} = Shape(${q(x.kind)}, ${q(x.position)}, ${q(x.tone)}, ${q(x.size)})`));
  texts.forEach((x, i) => lines.push(`${textRefs[i]} = ${x}`));
  free.forEach((f, i) => lines.push(`${freeRefs[i]} = FreeShape(${q(f.kind)}, ${f.x}, ${f.y}, ${f.w}, ${f.h}, ${q(f.color)}, ${f.opacity}${f.loose ? ", true" : ""})`));
  places.forEach((x, i) => lines.push(`${placeRefs[i]} = ${x}`));
  return lines.join("\n");
}

/** The style an editor session starts from: the template as it is (own headings, no shapes). */
export function startStyle(layout: AiLayout, accent: string, font: AiFont): Omit<AiStyle, "fixes"> {
  return { layout, accent: readableAccent(normHex(accent) ?? "#1f5fbf"), font, heading: "template", band: null, shapes: [], reason: "", text: {}, free: [], places: {} };
}

/* ------------------------------------ colour ------------------------------------- */

export function normHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  const m3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`;
  const m6 = /^#?([0-9a-f]{6})$/.exec(s);
  return m6 ? `#${m6[1]}` : null;
}

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast ratio of two #rrggbb colours (1 … 21). */
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
const toHex = (c: number[]) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
/** Mix with white: 0 = colour, 1 = white. */
export const tintHex = (hex: string, amount: number) => toHex(rgb(hex).map((c) => c + (255 - c) * amount));
/** Mix with black: 0 = colour, 1 = black. */
export const shadeHex = (hex: string, amount: number) => toHex(rgb(hex).map((c) => c * (1 - amount)));

/** Darkens the accent until text in it (and white text on it) reads: contrast with white >= 4.5. */
export function readableAccent(hex: string) {
  let a = 0;
  let c = hex;
  while (contrast(c, "#ffffff") < 4.5 && a < 1) {
    a += 0.04;
    c = shadeHex(hex, a);
  }
  return c;
}

export const TEXT_INK = "#151515";
/**
 * The pale fill of a soft shape: so close to white that every text colour on the page keeps
 * (almost) its contrast. Rules: contrast with white <= 1.12, with the ink >= 12 and with the
 * accent >= 4.2 (the accent is >= 4.5 on white).
 */
export function softFill(accent: string) {
  for (let a = 0.8; a < 1; a += 0.01) {
    const c = tintHex(accent, a);
    if (contrast(c, "#ffffff") <= 1.12 && contrast(c, TEXT_INK) >= 12 && contrast(c, accent) >= 4.2) return c;
  }
  return "#fafafa";
}

/* ----------------------------------- geometry ------------------------------------ */
// One function for the PDF and for the card's mini page, in PDF points (72 per inch).

/** Page-1 padding of each creative layout (keep in step with src/components/pdf/cv-document.tsx). */
export const LAYOUT_PAD: Record<AiLayout, { t: number; r: number; b: number; l: number }> = {
  grid: { t: 38, r: 38, b: 38, l: 38 },
  sidebar: { t: 28, r: 30, b: 32, l: 30 },
  highlight: { t: 46, r: 70, b: 46, l: 50 },
  minimal: { t: 46, r: 44, b: 46, l: 44 },
  swissclean: { t: 40, r: 42, b: 40, l: 42 },
  accentgrid: { t: 38, r: 40, b: 38, l: 40 },
  boldname: { t: 40, r: 42, b: 40, l: 42 },
  sideprofile: { t: 44, r: 44, b: 44, l: 44 },
};
/** Rough area of the name on page 1 (for behind-name), from the top-left of the page. */
const NAME_BOX: Record<AiLayout, { x: number; y: number; w: number; h: number }> = {
  grid: { x: 26, y: 26, w: 300, h: 130 },
  sidebar: { x: 0, y: 0, w: 0, h: 0 },
  highlight: { x: 38, y: 34, w: 330, h: 90 },
  minimal: { x: 30, y: 34, w: 190, h: 150 },
  swissclean: { x: 30, y: 28, w: 260, h: 50 },
  accentgrid: { x: 28, y: 26, w: 260, h: 110 },
  boldname: { x: 30, y: 28, w: 380, h: 130 },
  sideprofile: { x: 32, y: 32, w: 210, h: 150 },
};
export const PAGE_PT = { a4: { w: 595.28, h: 841.89 }, letter: { w: 612, h: 792 } } as const;

export type Prim =
  | { type: "rect"; x: number; y: number; w: number; h: number; fill: string; r?: number }
  | { type: "circle"; cx: number; cy: number; r: number; fill: string };
export type Drawn = { shape: AiShape | "band"; tone: "solid" | "soft"; box: { x: number; y: number; w: number; h: number }; prims: Prim[] };

const GAP = 6; // solid shapes keep this far from the content area

/**
 * Everything to draw for a style on page 1, in points. `box` is the outer bounds of the
 * shape (clipped to the page); solid boxes lie inside the margin by construction.
 */
export function drawStyle(style: AiStyle, paper: "a4" | "letter" = "a4", flip = false): Drawn[] {
  const { w: W, h: H } = PAGE_PT[paper] ?? PAGE_PT.a4;
  const pad = { ...LAYOUT_PAD[style.layout] };
  if (style.layout === "sidebar") {
    // the content column sits beside the 196 pt sidebar; its own margins are 30 pt
    pad.l = flip ? 30 : 196;
    pad.r = flip ? 196 : 30;
  }
  const solid = style.accent;
  const soft = softFill(style.accent);
  const out: Drawn[] = [];
  const mT = pad.t - GAP;
  const mB = pad.b - GAP;
  const mL = pad.l - GAP;
  const mR = pad.r - GAP;

  if (style.band) {
    const thick = style.band.thickness === "thick";
    const e = style.band.edge;
    const sz = e === "left" ? Math.min(mL, thick ? mL * 0.7 : 7) : Math.min(e === "top" ? mT : mB, thick ? (e === "top" ? mT : mB) * 0.7 : 7);
    const box = e === "top" ? { x: 0, y: 0, w: W, h: sz } : e === "bottom" ? { x: 0, y: H - sz, w: W, h: sz } : { x: 0, y: 0, w: sz, h: H };
    out.push({ shape: "band", tone: "solid", box, prims: [{ type: "rect", ...box, fill: solid }] });
  }

  const k = { s: 0.6, m: 0.8, l: 1 } as const;
  for (const s of style.shapes) {
    const f = k[s.size];
    const fill = s.tone === "solid" ? solid : soft;
    let prims: Prim[] = [];
    if (s.position === "top-left" || s.position === "top-right") {
      const right = s.position === "top-right";
      const cx = right ? W : 0;
      if (s.tone === "solid") {
        // inside the top margin (and the side margin for a circle at the corner)
        const r = Math.min(mT, right ? mR : mL) * f;
        if (s.kind === "circle") prims = [{ type: "circle", cx, cy: 0, r, fill }];
        else if (s.kind === "corner-block") {
          const w = W * 0.3 * f;
          prims = [{ type: "rect", x: right ? W - w : 0, y: 0, w, h: mT * f, fill }];
        } else if (s.kind === "band") prims = [{ type: "rect", x: 0, y: 0, w: W, h: mT * 0.5 * f, fill }];
        else if (s.kind === "line") prims = [{ type: "rect", x: right ? W * 0.55 : 0, y: mT * 0.5, w: W * 0.45, h: 2, fill }];
        else prims = dots(right ? W - W * 0.28 * f : 6, 6, W * 0.28 * f - 6, mT - 8, fill);
      } else {
        const R = { s: 80, m: 120, l: 160 }[s.size];
        if (s.kind === "circle") prims = [{ type: "circle", cx, cy: 0, r: R, fill }];
        else if (s.kind === "corner-block") prims = [{ type: "rect", x: right ? W - R * 1.1 : 0, y: 0, w: R * 1.1, h: R * 1.1, fill }];
        else if (s.kind === "band") prims = [{ type: "rect", x: 0, y: 0, w: W, h: R * 0.7, fill }];
        else prims = dots(right ? W - R : 8, 8, R - 8, R - 8, fill, 2.4);
      }
    } else if (s.position === "side-left") {
      if (s.tone === "solid") {
        const w = Math.max(3, mL * (s.kind === "line" ? 0.12 : 0.6) * f);
        if (s.kind === "circle") {
          const r = (mL * f) / 2;
          prims = [0.3, 0.5, 0.7].map((y) => ({ type: "circle" as const, cx: mL / 2, cy: H * y, r: Math.min(r, 14), fill }));
        } else if (s.kind === "dot-grid") prims = dots(6, H * 0.3, mL - 10, H * 0.4, fill);
        else prims = [{ type: "rect", x: s.kind === "line" ? mL * 0.5 : 0, y: s.kind === "corner-block" ? H * 0.25 : 0, w, h: s.kind === "corner-block" ? H * 0.5 : H, fill }];
      } else {
        const w = { s: 40, m: 70, l: 100 }[s.size];
        if (s.kind === "circle") prims = [{ type: "circle", cx: 0, cy: H * 0.5, r: w * 1.4, fill }];
        else if (s.kind === "dot-grid") prims = dots(8, H * 0.25, w, H * 0.5, fill, 2.4);
        else prims = [{ type: "rect", x: 0, y: s.kind === "corner-block" ? H * 0.2 : 0, w, h: s.kind === "corner-block" ? H * 0.6 : H, fill }];
      }
    } else if (s.position === "bottom") {
      if (s.tone === "solid") {
        const h = Math.max(3, mB * (s.kind === "line" ? 0.1 : 0.6) * f);
        if (s.kind === "circle") prims = [{ type: "circle", cx: W, cy: H, r: Math.min(mB, mR) * f, fill }];
        else if (s.kind === "dot-grid") prims = dots(W * 0.3, H - mB + 4, W * 0.4, mB - 8, fill);
        else prims = [{ type: "rect", x: s.kind === "corner-block" ? W * 0.6 : 0, y: s.kind === "line" ? H - mB * 0.5 : H - h, w: s.kind === "corner-block" ? W * 0.4 : W, h: s.kind === "line" ? 2 : h, fill }];
      } else {
        const h = { s: 50, m: 80, l: 110 }[s.size];
        if (s.kind === "circle") prims = [{ type: "circle", cx: W, cy: H, r: h * 1.6, fill }];
        else if (s.kind === "dot-grid") prims = dots(W - h * 2 - 8, H - h, h * 2, h - 8, fill, 2.4);
        else prims = [{ type: "rect", x: s.kind === "corner-block" ? W - h * 2 : 0, y: H - h, w: s.kind === "corner-block" ? h * 2 : W, h, fill }];
      }
    } else {
      // behind-name: always soft, roughly where each layout puts the name
      const b = NAME_BOX[style.layout];
      if (!b.w) continue;
      const g = { s: 0.75, m: 0.9, l: 1 }[s.size];
      if (s.kind === "circle") prims = [{ type: "circle", cx: b.x + b.h * 0.5, cy: b.y + b.h * 0.5, r: b.h * 0.6 * g, fill }];
      else if (s.kind === "dot-grid") prims = dots(b.x, b.y, b.w * g, b.h * g, fill, 2.4);
      else if (s.kind === "band") prims = [{ type: "rect", x: 0, y: b.y + b.h * 0.25, w: W, h: b.h * 0.5 * g, fill }];
      else prims = [{ type: "rect", x: b.x, y: b.y, w: b.w * g, h: b.h * g, fill, r: s.kind === "corner-block" ? 0 : 6 }];
    }
    if (!prims.length) continue;
    out.push({ shape: s, tone: s.tone, box: clip(bounds(prims), W, H), prims });
  }
  // pale shapes first, strong ones over them; the text of the page comes after all of them
  return [...out.filter((d) => d.tone === "soft"), ...out.filter((d) => d.tone === "solid")];
}

function dots(x: number, y: number, w: number, h: number, fill: string, r = 1.5): Prim[] {
  const step = r * 5;
  const out: Prim[] = [];
  for (let yy = y + r; yy <= y + h - r && out.length < 400; yy += step) for (let xx = x + r; xx <= x + w - r; xx += step) out.push({ type: "circle", cx: xx, cy: yy, r, fill });
  return out;
}
function bounds(prims: Prim[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of prims) {
    const [a, b, c, d] = p.type === "rect" ? [p.x, p.y, p.x + p.w, p.y + p.h] : [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r];
    x0 = Math.min(x0, a);
    y0 = Math.min(y0, b);
    x1 = Math.max(x1, c);
    y1 = Math.max(y1, d);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function clip(b: { x: number; y: number; w: number; h: number }, W: number, H: number) {
  const x = Math.max(0, b.x);
  const y = Math.max(0, b.y);
  return { x, y, w: Math.min(W, b.x + b.w) - x, h: Math.min(H, b.y + b.h) - y };
}

/** CV props with an AI style applied: its layout, accent and font pair. ATS never. */
export function applyAiStyle<P extends { template: TemplateId; accent?: string; custom?: { font?: string } & object; aiStyle?: AiStyle | null }>(p: P, style: AiStyle | null | undefined): P {
  if (!style || !isAiLayout(style.layout)) return { ...p, aiStyle: null };
  return { ...p, template: style.layout, accent: style.accent, custom: { ...p.custom, font: style.font }, aiStyle: style };
}

/** One-line summary of a style (for "Try another style": the AI is told what to avoid). */
export const styleSummary = (s: AiStyle) =>
  `${s.layout}, ${s.font}, ${s.heading} headings, accent ${s.accent}, ${s.band ? `${s.band.thickness} ${s.band.edge} band, ` : ""}shapes: ${s.shapes.map((x) => `${x.tone} ${x.kind} ${x.position}`).join("; ") || "none"}`;
