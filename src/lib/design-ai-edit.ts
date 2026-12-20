/**
 * "Change with AI" (design editor, stage 3): what the AI's new program changes, said in plain words
 * by CODE (never by the AI), so the user sees exactly what "Use" would do before they agree.
 * Compares the style on the page now with the style the reader made from the AI's program.
 */
import { type AiStyle, type EditorFont, type FreeKind, type FreeShapeT, LAYOUT_PAD, PAGE_PT, qrBox } from "./ai-style";

export type StyleLike = Omit<AiStyle, "fixes">;

const FONT: Record<EditorFont, string> = { display: "Host Grotesk", serif: "Noto Serif", sans: "Noto Sans", tinos: "Tinos (Times)", arimo: "Arimo (Arial)", carlito: "Carlito (Calibri)" };
const KIND: Record<FreeKind, [string, string]> = { circle: ["circle", "lingkaran"], "corner-block": ["corner block", "blok sudut"], line: ["line", "garis"], band: ["ribbon", "pita"], "dot-grid": ["dot grid", "titik-titik"] };
const HEADING: Record<string, [string, string]> = { underline: ["underline", "garis bawah"], pill: ["pill", "pil"], caps: ["capitals", "kapital"], number: ["numbers", "nomor"], template: ["the template's own", "bawaan template"] };

/** A rough place on the page, in words ("bottom right"), for a box in points. */
export function whereOnPage(b: { x: number; y: number; w: number; h: number }, lang: "en" | "id") {
  const { w: W, h: H } = PAGE_PT.a4;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const col = cx < W / 3 ? 0 : cx > (2 * W) / 3 ? 2 : 1;
  const row = cy < H / 3 ? 0 : cy > (2 * H) / 3 ? 2 : 1;
  const en = [["top left", "top", "top right"], ["left", "middle", "right"], ["bottom left", "bottom", "bottom right"]];
  const id = [["kiri atas", "atas", "kanan atas"], ["kiri", "tengah", "kanan"], ["kiri bawah", "bawah", "kanan bawah"]];
  return (lang === "en" ? en : id)[row][col];
}

const same = (a: FreeShapeT, b: FreeShapeT) => a.kind === b.kind && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.color === b.color && a.opacity === b.opacity && !!a.loose === !!b.loose;

/** Plain-language lines: what changes from `before` to `after`. Empty = nothing changes. */
export function summarizeEdit(before: StyleLike, after: StyleLike, lang: "en" | "id"): string[] {
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const out: string[] = [];
  const name = (k: FreeKind) => KIND[k][lang === "en" ? 0 : 1];

  if (before.accent.toLowerCase() !== after.accent.toLowerCase()) out.push(L("The accent colour changes.", "Warna aksen berubah."));
  if (before.font !== after.font) out.push(L("The font pairing changes.", "Pasangan huruf berubah."));
  if (before.heading !== after.heading) out.push(L(`Section headings: ${HEADING[after.heading]?.[0] ?? after.heading}.`, `Judul bagian: ${HEADING[after.heading]?.[1] ?? after.heading}.`));
  if (JSON.stringify(before.band) !== JSON.stringify(after.band)) out.push(after.band ? L(`An accent band along the ${after.band.edge} edge.`, `Pita aksen di tepi ${after.band.edge === "top" ? "atas" : after.band.edge === "bottom" ? "bawah" : "kiri"}.`) : L("The accent band is removed.", "Pita aksen dihapus."));
  if (JSON.stringify(before.shapes) !== JSON.stringify(after.shapes)) out.push(L(`The AI Style shapes change (${before.shapes.length} → ${after.shapes.length}).`, `Bentuk Gaya AI berubah (${before.shapes.length} → ${after.shapes.length}).`));

  const fontOf = (f?: EditorFont) => (f ? FONT[f] : L("the template font", "huruf bawaan template"));
  const b = before.text ?? {};
  const a = after.text ?? {};
  if (b.name?.font !== a.name?.font) out.push(L(`Name font: ${fontOf(a.name?.font)}.`, `Huruf nama: ${fontOf(a.name?.font)}.`));
  if (b.name?.size !== a.name?.size) out.push(a.name?.size ? L(`Name size: ${a.name.size} pt.`, `Ukuran nama: ${a.name.size} pt.`) : L("Name size: the template's.", "Ukuran nama: bawaan template."));
  if (b.name?.color !== a.name?.color) out.push(L("The name colour changes.", "Warna nama berubah."));
  if (b.headings?.font !== a.headings?.font) out.push(L(`Heading font: ${fontOf(a.headings?.font)}.`, `Huruf judul: ${fontOf(a.headings?.font)}.`));
  if (b.headings?.color !== a.headings?.color) out.push(L("The heading colour changes.", "Warna judul berubah."));
  const alignName = (x?: string) => (x === "left" ? L("left", "kiri") : x === "center" ? L("centre", "tengah") : x === "right" ? L("right", "kanan") : x === "justify" ? L("justified", "rata kiri-kanan") : L("the template's", "bawaan template"));
  if (b.name?.align !== a.name?.align) out.push(L(`Name alignment: ${alignName(a.name?.align)}.`, `Perataan nama: ${alignName(a.name?.align)}.`));
  if (b.name?.weight !== a.name?.weight) out.push(a.name?.weight === "bold" ? L("The name is bold.", "Nama dibuat tebal.") : a.name?.weight === "regular" ? L("The name is regular weight.", "Nama dibuat tidak tebal.") : L("Name weight: the template's.", "Ketebalan nama: bawaan template."));
  if (b.headings?.align !== a.headings?.align) out.push(L(`Heading alignment: ${alignName(a.headings?.align)}.`, `Perataan judul: ${alignName(a.headings?.align)}.`));
  if (b.headings?.weight !== a.headings?.weight) out.push(a.headings?.weight === "bold" ? L("The headings are bold.", "Judul bagian dibuat tebal.") : a.headings?.weight === "regular" ? L("The headings are regular weight.", "Judul bagian dibuat tidak tebal.") : L("Heading weight: the template's.", "Ketebalan judul: bawaan template."));
  if (b.body?.align !== a.body?.align) out.push(a.body?.align === "justify" ? L("Body text is justified.", "Teks isi dibuat rata kiri-kanan.") : L("Body text is left-aligned.", "Teks isi dibuat rata kiri."));
  if (b.body?.font !== a.body?.font) out.push(L(`Body font: ${fontOf(a.body?.font)}.`, `Huruf isi: ${fontOf(a.body?.font)}.`));

  // shapes: the same ones stay, the others are removed / added; one that moved or changed is "changed"
  const bf = before.free ?? [];
  const af = after.free ?? [];
  const used = new Set<number>();
  const rest: FreeShapeT[] = [];
  for (const x of af) {
    const j = bf.findIndex((y, jj) => same(x, y) && !used.has(jj));
    if (j >= 0) used.add(j);
    else rest.push(x);
  }
  const gone = bf.filter((_, j) => !used.has(j));
  // pair a removed shape with an added one of the same kind: it was moved or changed
  const added: FreeShapeT[] = [];
  for (const x of rest) {
    const k = gone.findIndex((y) => y.kind === x.kind);
    if (k >= 0) {
      const y = gone.splice(k, 1)[0];
      const moved = y.x !== x.x || y.y !== x.y;
      const sized = y.w !== x.w || y.h !== x.h;
      const recol = y.color !== x.color || y.opacity !== x.opacity;
      const parts = [moved && L(`moved to the ${whereOnPage(x, "en")}`, `dipindah ke ${whereOnPage(x, "id")}`), sized && L("resized", "diubah ukurannya"), recol && L("recoloured", "diubah warnanya")].filter(Boolean);
      out.push(L(`A ${name(x.kind)} is ${parts.join(", ")}.`, `Satu ${name(x.kind)} ${parts.join(", ")}.`));
    } else added.push(x);
  }
  for (const x of added) out.push(L(`Added a ${name(x.kind)} at the ${whereOnPage(x, "en")} (${x.color}).`, `Ditambahkan ${name(x.kind)} di ${whereOnPage(x, "id")} (${x.color}).`));
  for (const y of gone) out.push(L(`Removed a ${name(y.kind)}.`, `Dihapus: ${name(y.kind)}.`));

  const bq = before.places?.qr;
  const aq = after.places?.qr;
  if (bq?.x !== aq?.x || bq?.y !== aq?.y) {
    out.push(aq ? L(`The QR code moves to the ${whereOnPage({ ...aq, ...qrBox(after.layout) }, "en")}.`, `QR dipindah ke ${whereOnPage({ ...aq, ...qrBox(after.layout) }, "id")}.`) : L("The QR code goes back to the template's place.", "QR kembali ke tempat bawaan template."));
  }
  for (const [k, en, id] of [["name", "The name block", "Blok nama"], ["photo", "The photo", "Foto"]] as const) {
    const b = before.places?.[k];
    const a = after.places?.[k];
    if (b?.x !== a?.x || b?.y !== a?.y) out.push(a ? L(`${en} moves to the ${whereOnPage({ ...a, w: 120, h: 60 }, "en")}.`, `${id} dipindah ke ${whereOnPage({ ...a, w: 120, h: 60 }, "id")}.`) : L(`${en} goes back to the template's place.`, `${id} kembali ke tempat bawaan template.`));
  }
  return out;
}

/** The QR block's corner positions (inside the margin) and the margins: facts for the AI's prompt, computed by code. */
export function pageFacts(layout: StyleLike["layout"]) {
  const { w: W, h: H } = PAGE_PT.a4;
  const pad = LAYOUT_PAD[layout];
  const q = qrBox(layout);
  return {
    page: { w: Math.round(W), h: Math.round(H) },
    pad,
    qr: { w: q.w, h: q.h, topLeft: [pad.l, pad.t], topRight: [Math.floor((W - pad.r - q.w) / 4) * 4, pad.t], bottomLeft: [pad.l, Math.floor((H - pad.b - q.h) / 4) * 4], bottomRight: [Math.floor((W - pad.r - q.w) / 4) * 4, Math.floor((H - pad.b - q.h) / 4) * 4] },
  };
}

/* ------------------------- only what was asked ------------------------- */

const COLOURS = "hijau|green|merah|red|biru|blue|ungu|purple|oranye|orange|kuning|yellow|abu|grey|gray|hitam|black|putih|white|pink|merah muda|coklat|brown|emas|gold|gelap|dark|terang|light";
const has = (c: string, re: string) => new RegExp(`(?:^|[^a-z])(?:${re})(?:s|es)?(?:[^a-z]|$)`, "i").test(c);
const FONTW = "font|huruf|noto|serif|sans|times|tinos|arial|arimo|calibri|carlito|grotesk|host";
const SIZEW = "ukuran|size|pt|besar|kecil|bigger|smaller|larger|lebih besar|lebih kecil";
const COLOURW = `warna|colou?r|${COLOURS}`;
const ALIGNW = "rata|perataan|tengah|kanan|kiri|center|centre|centered|left|right|align|aligned|justify|justified|kiri-kanan|rata kiri-kanan";
const WEIGHTW = "tebal|bold|reguler|regular|normal|tipis|light|lebih tebal";
const KIND_WORDS: Record<FreeKind, string> = { circle: "lingkaran|circle|bulat", "corner-block": "blok|block|kotak|square|sudut", line: "garis|line", band: "pita|ribbon|band|strip", "dot-grid": "titik|dots?|dot-grid|dot grid" };
const SHAPEW = `bentuk|shapes?|hiasan|dekorasi|decorations?|ornamen|${Object.values(KIND_WORDS).join("|")}`;
const NUM: Record<string, number> = { satu: 1, one: 1, a: 1, an: 1, dua: 2, two: 2, tiga: 3, three: 3, empat: 4, four: 4, lima: 5, five: 5, beberapa: 3, several: 3, some: 3 };

/** How many of a thing the command asks to add: its number, else 1. */
function howMany(c: string, kindRe: string) {
  const m = new RegExp(`(\\d+|${Object.keys(NUM).join("|")})\\s+(?:[a-z]+\\s+){0,2}(?:${kindRe})(?:s|es)?`, "i").exec(c);
  if (!m) return 1;
  return Math.max(1, Math.min(5, /^\d+$/.test(m[1]) ? Number(m[1]) : NUM[m[1].toLowerCase()] ?? 1));
}

/**
 * Keeps ONLY what the command asks for. The AI's program may change other things too (it did: a
 * heading colour, the body font, three extra ribbons); those are put back as they were and offered
 * separately as `suggested` (shown, never applied by itself). Decided by code from the words of the
 * command (English or Bahasa Indonesia), not by the AI. Everything else of the program stays identical.
 */
export function limitToCommand(before: StyleLike, after: StyleLike, command: string): { applied: StyleLike; suggested: StyleLike } {
  // clause by clause: "move the QR bottom right, add a green circle top left, headings in Noto Serif"
  // (the green belongs to the circle, not to the headings)
  const allowText: Record<"name" | "headings" | "body", Set<string>> = { name: new Set(), headings: new Set(), body: new Set() };
  const want = { accent: false, fontPair: false, heading: false, band: false, shapes: false, qr: false, placeName: false, placePhoto: false };
  const kinds = new Map<FreeKind, number>(); // kind → how many may be added
  let anyShape = false;
  let anyKind = false;
  let anyAdd = 0;
  for (const c of command.toLowerCase().split(/[,;]|\band\b|\bdan\b|\blalu\b|\bthen\b|\bserta\b|\bkemudian\b/)) {
    const name = has(c, "nama|name");
    const head = has(c, "judul|heading|headings|title|titles");
    const body = has(c, "isi|body|teks|text|paragraf|paragraph");
    const shape = has(c, SHAPEW);
    const qr = has(c, "qr");
    const band = has(c, "pita aksen|accent band");
    const font = has(c, FONTW);
    const size = has(c, SIZEW);
    const colour = has(c, COLOURW);
    const alignWord = has(c, ALIGNW);
    const weightWord = has(c, WEIGHTW);
    const anyTarget = name || head || body || shape || qr || band || has(c, "aksen|accent|tema|theme|bagian|section");
    if (qr) want.qr = true;
    // moving the name block / the photo: a move word with "name" / "photo" (a font or colour for the name is not a move)
    const moveWord = has(c, "pindah|pindahkan|geser|taruh|letakkan|move|put|place|position|posisi|ke kanan|ke kiri|ke bawah|ke atas|to the|pojok|corner|bottom|top|bawah|atas");
    // ("left" / "right" can be a corner too: only real alignment words keep it an alignment)
    const placeHere = name && moveWord && !font && !size && !colour && !weightWord && !has(c, "rata|perataan|align|aligned|justify|justified|centre|center|tengah");
    if (placeHere) want.placeName = true;
    if (has(c, "foto|photo|picture|gambar diri") && moveWord) want.placePhoto = true;
    if (shape) {
      want.shapes = true;
      anyShape = true;
      const named = (Object.keys(KIND_WORDS) as FreeKind[]).filter((k) => has(c, KIND_WORDS[k]));
      for (const k of named) {
        anyKind = true;
        kinds.set(k, (kinds.get(k) ?? 0) + howMany(c, KIND_WORDS[k]));
      }
      if (!named.length) anyAdd = Math.max(anyAdd, howMany(c, SHAPEW));
    }
    if (band) want.band = true;
    if (has(c, "aksen|accent|tema|theme") || (colour && !anyTarget)) want.accent = true;
    if (has(c, "gaya judul|heading style|section|bagian|nomor|numbered|pill|caps|kapital|underline|garis bawah")) want.heading = true;
    if (name) {
      if (alignWord && !placeHere) allowText.name.add("align");
      if (weightWord) allowText.name.add("weight");
      if (font) allowText.name.add("font");
      if (size) allowText.name.add("size");
      if (colour) allowText.name.add("color");
    }
    if (head) {
      if (alignWord) allowText.headings.add("align");
      if (weightWord) allowText.headings.add("weight");
      if (font) allowText.headings.add("font");
      if (colour) allowText.headings.add("color");
    }
    if (body && font) allowText.body.add("font");
    if (body && alignWord) allowText.body.add("align");
    if (font && !name && !head && !body && !shape) {
      // "use Noto Serif" with no target: every text font
      want.fontPair = true;
      for (const k of ["name", "headings", "body"] as const) allowText[k].add("font");
    }
  }

  const applied: StyleLike = JSON.parse(JSON.stringify(before));
  if (want.accent) applied.accent = after.accent;
  if (want.fontPair) applied.font = after.font;
  if (want.heading) applied.heading = after.heading;
  if (want.band) applied.band = after.band;
  if (want.shapes) applied.shapes = after.shapes;
  const places = { ...(before.places ?? {}) };
  if (want.qr) places.qr = after.places?.qr;
  if (want.placeName) places.name = after.places?.name;
  if (want.placePhoto) places.photo = after.places?.photo;
  for (const k of ["qr", "name", "photo"] as const) if (!places[k]) delete places[k];
  applied.places = places;
  const text: StyleLike["text"] = {};
  for (const k of ["name", "headings", "body"] as const) {
    const out = { ...((before.text ?? {})[k] ?? {}) } as Record<string, unknown>;
    const src = ((after.text ?? {})[k] ?? {}) as Record<string, unknown>;
    for (const pr of allowText[k]) {
      if (src[pr] === undefined) delete out[pr];
      else out[pr] = src[pr];
    }
    if (Object.keys(out).length) (text as Record<string, unknown>)[k] = out;
  }
  applied.text = text;

  if (anyShape) {
    // what was kept stays; removals and changes are allowed; new shapes only of the kinds named, and as many as asked
    const bf = before.free ?? [];
    const used = new Set<number>();
    const fresh: FreeShapeT[] = [];
    const keep: FreeShapeT[] = [];
    for (const x of after.free ?? []) {
      const j = bf.findIndex((y, jj) => same(x, y) && !used.has(jj));
      if (j >= 0) {
        used.add(j);
        keep.push(x);
      } else fresh.push(x);
    }
    const added = new Map<FreeKind, number>();
    let total = 0;
    const takes = fresh.filter((x) => {
      if (anyKind && !kinds.has(x.kind)) return false;
      const limit = anyKind ? kinds.get(x.kind)! : anyAdd;
      const n = (added.get(x.kind) ?? 0) + 1;
      added.set(x.kind, n);
      total++;
      return anyKind ? n <= limit : total <= limit;
    });
    // "Free design" is the user's own switch: a shape the AI adds or changes never gets it
    applied.free = [...keep, ...takes.map(({ loose, ...x }) => (void loose, x))];
  }
  return { applied, suggested: after };
}

/**
 * A real model sometimes writes `f1 = FreeShape(...)` and leaves the card's FreeShape list empty (`[]`),
 * so the shape is never part of the design. When such a statement is used nowhere else, it is clearly
 * meant: its name is added to the card's list. Only the plain form is repaired (the card on one line,
 * the list written as `[...]`); anything else is left for the warning. Returns the program and how many were attached.
 */
export function attachOrphanShapes(program: string): { program: string; attached: number } {
  const names = [...program.matchAll(/^\s*([A-Za-z_]\w*)\s*=\s*FreeShape\(/gm)].map((m) => m[1]);
  const orphans = names.filter((n) => (program.match(new RegExp(`\\b${n}\\b`, "g")) ?? []).length === 1);
  if (!orphans.length) return { program, attached: 0 };
  const m = /^(\s*card\s*=\s*StyleCard\()(.*)\)\s*$/m.exec(program);
  if (!m) return { program, attached: 0 };
  const args: string[] = [];
  let depth = 0;
  let quote = false;
  let cur = "";
  for (const ch of m[2]) {
    if (ch === '"' && !cur.endsWith("\\")) quote = !quote;
    if (!quote) {
      if (ch === "[" || ch === "(") depth++;
      if (ch === "]" || ch === ")") depth--;
      if (ch === "," && depth === 0) {
        args.push(cur.trim());
        cur = "";
        continue;
      }
    }
    cur += ch;
  }
  args.push(cur.trim());
  const list = args[8];
  if (list === undefined || !/^\[[^\]]*\]$/.test(list)) return { program, attached: 0 };
  const inner = list.slice(1, -1).trim();
  args[8] = `[${[inner, ...orphans].filter(Boolean).join(", ")}]`;
  return { program: program.replace(m[0], `${m[1]}${args.join(", ")})`), attached: orphans.length };
}
