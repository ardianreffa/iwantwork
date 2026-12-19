/**
 * "Customize" choices for the CV design: font pairing, text size, density, sidebar side and
 * name position. Stored per template in the browser (store.customs) and therefore in backups.
 * Which choices a template offers is decided here, so the page, the PDF and the tests agree.
 */
import type { TemplateId } from "./store";

export type FontPairId = "display" | "serif" | "tinos" | "arimo" | "carlito";
export type SizeId = "s" | "m" | "l";
export type DensityId = "compact" | "normal" | "airy";
export type SideId = "left" | "right";
export type NameAlignId = "left" | "center";

export type CvCustom = {
  font?: FontPairId;
  size?: SizeId;
  density?: DensityId;
  side?: SideId;
  nameAlign?: NameAlignId;
  /** "Fit to 1 page": shrink the CV onto one page, body text never below 9 pt. */
  onePage?: boolean;
  /** QR code to the portfolio in creative templates: shown unless `false`. */
  qr?: boolean;
};

export const ATS_TEMPLATES: TemplateId[] = ["classic", "modern", "professional", "compact"];
export const isAts = (t: TemplateId) => ATS_TEMPLATES.includes(t);

/** ATS templates only get the three standard office-font twins. */
export const FONT_CHOICES = (t: TemplateId): FontPairId[] => (isAts(t) ? ["tinos", "arimo", "carlito"] : ["display", "serif", "tinos", "arimo"]);
export const DEFAULT_FONT: Record<TemplateId, FontPairId> = {
  classic: "tinos",
  modern: "arimo",
  professional: "carlito",
  compact: "arimo",
  grid: "display",
  sidebar: "display",
  highlight: "display",
  minimal: "display",
  swissclean: "display",
  accentgrid: "display",
  boldname: "display",
  sideprofile: "display",
};
/** Templates with a sidebar or a column that can move to the other side. */
export const SIDE_TEMPLATES: TemplateId[] = ["sidebar", "boldname", "sideprofile"];
/** Templates whose name block can be left-aligned or centred. */
export const NAME_TEMPLATES: TemplateId[] = [...ATS_TEMPLATES, "highlight"];
export const DEFAULT_NAME_ALIGN = (t: TemplateId): NameAlignId => (t === "classic" || t === "professional" ? "center" : "left");

export const SIZES: SizeId[] = ["s", "m", "l"];
export const DENSITIES: DensityId[] = ["compact", "normal", "airy"];

/** Points added to the body text size. */
export const SIZE_DELTA: Record<SizeId, number> = { s: -0.7, m: 0, l: 0.8 };
/** Spacing factor and line-height change. */
export const DENSITY: Record<DensityId, { gap: number; lh: number }> = {
  compact: { gap: 0.7, lh: -0.08 },
  normal: { gap: 1, lh: 0 },
  airy: { gap: 1.28, lh: 0.07 },
};

/** Keeps only choices the template offers (e.g. no sidebar option on a one-column template). */
export function cleanCustom(t: TemplateId, c: CvCustom | undefined): CvCustom {
  const out: CvCustom = {};
  if (!c) return out;
  if (c.font && FONT_CHOICES(t).includes(c.font)) out.font = c.font;
  if (c.size && SIZES.includes(c.size)) out.size = c.size;
  if (c.density && DENSITIES.includes(c.density)) out.density = c.density;
  if (c.side && SIDE_TEMPLATES.includes(t)) out.side = c.side;
  if (c.nameAlign && NAME_TEMPLATES.includes(t)) out.nameAlign = c.nameAlign;
  if (c.onePage === true) out.onePage = true;
  if (c.qr === false && !isAts(t)) out.qr = false;
  return out;
}

/** Every combination a template allows: used by the tests. */
export function allCustoms(t: TemplateId): CvCustom[] {
  const sides: (SideId | undefined)[] = SIDE_TEMPLATES.includes(t) ? ["left", "right"] : [undefined];
  const names: (NameAlignId | undefined)[] = NAME_TEMPLATES.includes(t) ? ["left", "center"] : [undefined];
  const out: CvCustom[] = [];
  for (const font of FONT_CHOICES(t))
    for (const size of SIZES)
      for (const density of DENSITIES)
        for (const side of sides) for (const nameAlign of names) out.push(cleanCustom(t, { font, size, density, side, nameAlign }));
  return out;
}

/** Paper size. Automatic: A4 for the Indonesia & Asia format, US Letter for US / UK / Canada / Australia. */
export type PaperId = "a4" | "letter";
export const PAPERS: PaperId[] = ["a4", "letter"];
export const paperFor = (chosen: PaperId | null | undefined, format: "id" | "intl"): PaperId => chosen ?? (format === "intl" ? "letter" : "a4");
