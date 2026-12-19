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

const same = (a: FreeShapeT, b: FreeShapeT) => a.kind === b.kind && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.color === b.color && a.opacity === b.opacity;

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
