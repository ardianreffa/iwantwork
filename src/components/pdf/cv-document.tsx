/**
 * The CV as a real-text PDF (react-pdf). Used for both the live preview and the download,
 * so what the user sees is exactly what they get. Text is always real text (selectable),
 * words are never hyphenated, ligatures are off, text is left-aligned.
 * Skills are always plain text: no bars, dots or percentages.
 *
 * ATS templates follow the standard rules: one column, straight reading order, no tables,
 * text boxes, icons, graphics or background colours; contact in the body; one standard font
 * (Arimo = Arial, Tinos = Times New Roman, Carlito = Calibri); name 16–20 pt bold, headings
 * 11–13 pt bold with a thin rule, body 10–11 pt, line height 1.15–1.3, margins 1.8–2.5 cm.
 * Creative templates use the display font and scale their type to the amount of content,
 * so a short CV fills the page and a long one still fits neatly.
 */
import { Document, Image, Link, Page, Rect, Svg, Text, View } from "@react-pdf/renderer";
import qrcode from "qrcode-generator";
import { createContext, Fragment, useContext } from "react";

import { type Cv, displayPhone, type Extra, type Profile, type SectionKey, SKILL_GROUP_MIN, skillGroups, splitLanguages } from "@/lib/cv";
import type { CvFormat, TemplateId } from "@/lib/store";

import { type AiStyle, applyAiStyle, drawStyle, type EditorFont, freePrims, isAiLayout, QR_SIZE } from "@/lib/ai-style";
import { type CvCustom, DENSITY, type FontPairId, isAts, type PaperId, SIZE_DELTA } from "@/lib/cv-style";
import { filledLinks, hrefOf, shortUrl, LINK_LABELS } from "@/lib/links";

import { ARIMO, CARLITO, DISPLAY_PDF, SANS, SERIF, TINOS } from "./fonts";

/** Section names, plus the contact labels the Professional template prints ("Phone:", "Email:"…). */
export type CvLabels = Record<SectionKey | "contact" | "birthDate", string> & Partial<Record<"phone" | "email" | "address" | "page", string>>;

export type CvDocumentProps = {
  cv: Cv;
  profile: Profile;
  template: TemplateId;
  format: CvFormat;
  labels: CvLabels;
  /** Accent colour (hex). ATS templates use it only for the name and rules. */
  accent?: string;
  /** Show the photo (if any). Personal data (birth date, address) still follows `format`. */
  showPhoto?: boolean;
  /** "Customize" choices (font pairing, size, density, side, name position). */
  custom?: CvCustom;
  /** Automatic shrink factor (1 = none) when a combination would overflow, see fitCv. */
  fit?: number;
  /** Paper size (default A4). */
  paper?: PaperId;
  /**
   * AI Style (read from the AI's OpenUI Lang by styleFromProgram). Only used when its layout is
   * the template being drawn, and never for ATS templates. Build props with applyAiStyle().
   */
  aiStyle?: AiStyle | null;
  /**
   * Editor view only (never for the preview iframe or the download): the FreeShapes are left out
   * and the QR code is kept in place but invisible, so the page editor can draw both as HTML
   * above / below this page and move them with no PDF redrawn. Everything else is identical.
   */
  bare?: boolean;
};

export { applyAiStyle };

const PAGE_SIZE: Record<PaperId, "A4" | "LETTER"> = { a4: "A4", letter: "LETTER" };
const sizeOf = (p: CvDocumentProps) => PAGE_SIZE[p.paper ?? "a4"] ?? "A4";

export const INK = "#151515";
export const MUTED = "#555555";
const LINE = "#cfcfcf";
const DEFAULT_ACCENT = "#1f5fbf";
const CM = 28.35;

/**
 * No ligatures ("fitur" must not copy as "ftur") and no glyph composition (ccmp split
 * Vietnamese "ụ" so it copied as "u4"). Inherited by every Text on the page.
 */
export const NO_LIGATURES = { fontFeatureSettings: { liga: false, clig: false, dlig: false, rlig: false, ccmp: false } } as const;

export function CvDocument(raw: CvDocumentProps) {
  // languages shown under Languages, never under Skills (also for CVs saved before that rule)
  const props = { ...raw, cv: splitLanguages(raw.cv), aiStyle: raw.aiStyle && raw.aiStyle.layout === raw.template && isAiLayout(raw.template) ? raw.aiStyle : null };
  const title = props.profile.fullName ? `CV ${props.profile.fullName}` : "CV";
  const render = TEMPLATE_RENDERERS[props.template] ?? TEMPLATE_RENDERERS.classic;
  return (
    <Document title={title} author={props.profile.fullName || undefined} subject="Curriculum Vitae" creator="iwantwork" producer="iwantwork">
      <BareCtx.Provider value={!!props.bare}>
        <BodyAlignCtx.Provider value={bodyAlign(props)}>{render(props)}</BodyAlignCtx.Provider>
      </BareCtx.Provider>
    </Document>
  );
}

/* ------------------------------ shared helpers ------------------------------ */

const pageStyle = (extra: Record<string, unknown> = {}) => ({ ...NO_LIGATURES, fontFamily: SANS, fontSize: 10, color: INK, ...extra });

/** One item of the contact line; profile links carry a clickable address. */
export type ContactItem = { text: string; href?: string };

export function contactParts(profile: Profile, format: CvFormat): ContactItem[] {
  const place = format === "id" ? profile.address || profile.city : profile.city;
  const plain = [profile.email, displayPhone(profile.phone), place].map((s) => s.trim()).filter(Boolean).map((text) => ({ text }));
  // short address on the page ("linkedin.com/in/rina"), full https:// link behind it
  const links = filledLinks(profile.links).map((l) => ({ text: shortUrl(l.url), href: hrefOf(l.url) }));
  return [...plain, ...links];
}

/** A contact item as PDF text: a link (same colour, no underline) or plain text. */
function contactNode(l: ContactItem, color: string, key: number | string) {
  return l.href ? (
    <Link key={key} src={l.href} style={{ color, textDecoration: "none" }}>
      {l.text}
    </Link>
  ) : (
    <Fragment key={key}>{l.text}</Fragment>
  );
}
/**
 * Items on one line with a separator, links clickable. Each item (with its separator) is its own
 * block in a wrapping row, so a line only ever breaks between items, never inside an address.
 */
function ContactRow({ items, sep, style }: { items: ContactItem[]; sep: string; style: Record<string, unknown> }) {
  const { marginTop, marginBottom, textAlign, ...text } = style as { marginTop?: number; marginBottom?: number; textAlign?: string; color?: string };
  const color = String(text.color ?? INK);
  const tail = sep.replace(/ +$/, "");
  const gap = sep.length - tail.length;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop, marginBottom, justifyContent: textAlign === "center" ? "center" : "flex-start" }}>
      {items.map((l, i) => (
        <Text key={i} style={{ ...text, marginRight: i < items.length - 1 ? gap * 2.2 : 0 }}>
          {contactNode(l, color, 0)}
          {i < items.length - 1 ? tail : ""}
        </Text>
      ))}
    </View>
  );
}

export const wantsPhoto = (p: CvDocumentProps) => (p.showPhoto ?? p.format === "id") && !!p.profile.photo;
export const birthLine = (p: CvDocumentProps) =>
  p.format === "id" && p.profile.birthDate ? `${p.labels.birthDate}: ${p.profile.birthDate}` : "";
const contactLines = (p: CvDocumentProps): ContactItem[] => [...contactParts(p.profile, p.format), ...(birthLine(p) ? [{ text: birthLine(p) }] : [])];

export const extrasOf = (cv: Cv, key: SectionKey): Extra[] =>
  key === "projects" || key === "activities" || key === "extras"
    ? cv.extras.filter((x) => (x.kind ?? "other") === (key === "extras" ? "other" : key) && x.items.length)
    : [];

/** True when a section has something to print. */
export function hasSection(cv: Cv, key: SectionKey) {
  switch (key) {
    case "summary":
      return !!cv.summary.trim();
    case "experience":
      return cv.experiences.length > 0;
    case "education":
      return cv.education.length > 0;
    case "skills":
      return cv.skills.length > 0;
    default:
      return extrasOf(cv, key).length > 0;
  }
}

/** Mixes a hex colour with white: amount 0 = colour, 1 = white. */
export function tint(hex: string, amount: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) + (255 - ((n >> shift) & 255)) * amount);
  return `#${[16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, "0")).join("")}`;
}

/** Darkens a hex colour: amount 0 = colour, 1 = black. */
function shade(hex: string, amount: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, "0")).join("")}`;
}

/** "Rina Wijaya" → ["Rina", "Wijaya"]; one word stays one line. */
function splitName(name: string): [string, string] {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? [parts[0], parts.slice(1).join(" ")] : [name.trim(), ""];
}

/** "2021 - 2022" → "2021 – 2022": one consistent date separator. */
const dates = (s: string) => s.replace(/\s*[-–—]\s*/g, " – ").trim();

/** Rough amount of text in the CV (characters), used to scale creative layouts. */
function amountOf(cv: Cv) {
  const lists = [...cv.experiences.flatMap((e) => [e.role, e.organization, ...e.bullets]), ...cv.education.flatMap((e) => [e.degree, e.school, ...e.details]), ...cv.extras.flatMap((x) => x.items)];
  return cv.summary.length + cv.skills.join(" ").length + lists.join(" ").length + 60 * (cv.experiences.length + cv.education.length + cv.extras.length);
}

/**
 * Type scale for creative templates. Short CVs get larger type and more air so the page is
 * filled in proportion; long CVs fall back to compact sizes that still read well.
 * `k` = 0 (long) … 1 (very short).
 */
type Typo = { body: number; title: number; meta: number; h: number; gap: number; entryGap: number; lh: number; k: number };
function typo(cv: Cv, base: number, p: CvDocumentProps): Typo {
  const k = Math.max(0, Math.min(1, (2400 - amountOf(cv)) / 2000));
  const f = p.fit ?? 1;
  const d = DENSITY[p.custom?.density ?? "normal"];
  const body = (base + 1.1 * k + SIZE_DELTA[p.custom?.size ?? "m"]) * f;
  const gap = d.gap * f;
  // Free space on a short page is filled by spread() spacers, not by ever larger type.
  return { body, title: body + 1.3, meta: body - 1.3, h: body + 3 + 1.5 * k, gap: (15 + 7 * k) * gap, entryGap: (9 + 4 * k) * gap, lh: 1.42 + 0.06 * k + d.lh, k };
}

/** Body text size of each creative template at normal size, before the short-CV bonus. */
const BODY_BASE = { grid: 9.5, sidebar: 9.5, highlight: 9.8, minimal: 9.5, swissclean: 9.6, accentgrid: 9.4, boldname: 9.3, sideprofile: 9.3 } as const;

/** Body text size in pt at fit 1 (used to keep "Fit to 1 page" at 9 pt or more). */
export function bodySizeOf(p: CvDocumentProps) {
  const dz = SIZE_DELTA[p.custom?.size ?? "m"];
  if (p.template === "professional") return 10.5 + dz;
  if (p.template in ATS) return ATS[p.template as keyof typeof ATS].body + dz;
  const k = Math.max(0, Math.min(1, (2400 - amountOf(p.cv)) / 2000));
  return (BODY_BASE[p.template as keyof typeof BODY_BASE] ?? 9.5) + 1.1 * k + dz;
}

/** Rough "short CV" test: short CVs must always fit one page. */
export const isShortCv = (cv: Cv) => amountOf(cv) < 1500;

/** Heading, body and name fonts of a creative template. Only Noto Sans has an italic. */
type Fonts = { head: string[]; body: string[]; italic: boolean; name: string[] };
const PAIRS: Record<FontPairId, { head: string[]; body: string[] }> = {
  display: { head: DISPLAY_PDF, body: SANS },
  serif: { head: SERIF, body: SANS },
  tinos: { head: TINOS, body: TINOS },
  arimo: { head: ARIMO, body: ARIMO },
  carlito: { head: CARLITO, body: CARLITO },
};
/** The fonts the design editor (TextStyle) can choose. */
const STACKS: Record<EditorFont, string[]> = { display: DISPLAY_PDF, serif: SERIF, sans: SANS, tinos: TINOS, arimo: ARIMO, carlito: CARLITO };
const fontsOf = (p: CvDocumentProps): Fonts => {
  const base = PAIRS[p.custom?.font ?? "display"] ?? PAIRS.display;
  const t = p.aiStyle?.text;
  const head = t?.headings?.font ? STACKS[t.headings.font] : base.head;
  const body = t?.body?.font ? STACKS[t.body.font] : base.body;
  return { head, body, italic: body === SANS, name: t?.name?.font ? STACKS[t.name.font] : head };
};
/** TextStyle: the name's size (a template's own limit for long names still applies), colour; headings' colour. */
const nameSize = (p: CvDocumentProps, base: number, cap = Infinity) => (p.aiStyle?.text.name?.size ? Math.min(p.aiStyle.text.name.size, cap) : base);
const nameColor = (p: CvDocumentProps, fallback: string = INK) => p.aiStyle?.text.name?.color ?? fallback;
const headColor = (p: CvDocumentProps, fallback: string = INK) => p.aiStyle?.text.headings?.color ?? fallback;
const flip = (p: CvDocumentProps) => p.custom?.side === "right";
/** TextStyle: alignment and weight of the name block and of the section headings; justified body text. */
type Al = "left" | "center" | "right";
const nameAl = (p: CvDocumentProps, def: Al): Al => p.aiStyle?.text.name?.align ?? def;
const headAl = (p: CvDocumentProps, def: Al): Al => p.aiStyle?.text.headings?.align ?? def;
const flexOf = (a: Al) => (a === "center" ? "center" : a === "right" ? "flex-end" : "flex-start");
const weightOf = (w: "regular" | "bold" | undefined, base: 400 | 500 | 700): 400 | 500 | 700 => (w === "bold" ? 700 : w === "regular" ? 400 : base);
const nameW = (p: CvDocumentProps, base: 400 | 500 | 700 = 700) => weightOf(p.aiStyle?.text.name?.weight, base);
const headW = (p: CvDocumentProps, base: 400 | 500 | 700 = 700) => weightOf(p.aiStyle?.text.headings?.weight, base);
const bodyAlign = (p: CvDocumentProps) => (p.aiStyle?.text.body?.align === "justify" ? ("justify" as const) : ("left" as const));
const BodyAlignCtx = createContext<"left" | "justify">("left");
/** The editor's view: section headings carry an invisible link, so the editor can put a drag handle on them. */
const BareCtx = createContext(false);

/** A paragraph of body text: left, or justified when the design says so. */
function BodyText({ style, children }: { style: Record<string, unknown>; children: React.ReactNode }) {
  const align = useContext(BodyAlignCtx);
  return <Text style={{ ...style, textAlign: align }}>{children}</Text>;
}

function BulletRow({ text, size, color = INK, font = SANS, indent = 0, lh = 1.4 }: { text: string; size: number; color?: string; font?: string[]; indent?: number; lh?: number }) {
  const align = useContext(BodyAlignCtx);
  return (
    <View style={{ flexDirection: "row", marginTop: size * 0.25, marginLeft: indent }}>
      <Text style={{ width: size * 1.1, fontSize: size, color, fontFamily: font, lineHeight: lh }}>•</Text>
      <Text style={{ flex: 1, fontSize: size, lineHeight: lh, color, fontFamily: font, textAlign: align }}>{text}</Text>
    </View>
  );
}

type Look = {
  size: number;
  title?: number;
  meta?: number;
  lh?: number;
  font?: string[];
  titleFont?: string[];
  color?: string;
  muted?: string;
  /** Organisation and date on their own line (narrow columns). */
  stacked?: boolean;
  /** Skills one per line instead of "a · b · c". */
  skillList?: boolean;
  /** Dates in a narrow left column (pt), title / organisation / bullets on the right. */
  dateCol?: number;
  /**
   * Date (and place) on a line above the title, in this colour. split: date left / place right,
   * then title left / organisation right (Accent Grid); otherwise date, title, organisation (Side Profile).
   */
  /** placeBelow: only the date on top; "organisation · place" on the line under the title. */
  metaTop?: { color: string; split?: boolean; subColor?: string; placeBelow?: boolean };
  /** "TITLE  place / dates" on one line, the organisation bold below (Bold Name). */
  inlineMeta?: boolean;
  /** Stacked text right-aligned, details without bullets (Minimal Designer education). */
  alignRight?: boolean;
  /** Title (bold) and dates on line 1, organisation and place on line 2 (Minimal Designer). */
  subBelow?: boolean;
  /**
   * The gap between entries goes ABOVE each entry instead of below: a section then ends right
   * after its last line, so every section is followed by the same space (the heading's marginTop).
   */
  gapTop?: boolean;
  indent?: number;
  gap: number;
  entryGap?: number;
};

type EntryData = { title: string; sub: string; place: string; period: string; items: string[]; id: string };

/** One experience/education entry: Title (bold) — Organisation, dates and place on the right. */
function Entry({ e, look }: { e: EntryData; look: Look }) {
  const font = look.font ?? SANS;
  const color = look.color ?? INK;
  const muted = look.muted ?? (color === INK ? MUTED : color);
  const title = look.title ?? look.size + 0.5;
  const meta = look.meta ?? look.size - 1;
  const lh = look.lh ?? 1.35;
  const when = dates(e.period);
  const space = look.gapTop ? { marginTop: look.entryGap ?? look.gap / 2 } : { marginBottom: look.entryGap ?? look.gap / 2 };
  const items = e.items.map((b, i) => <BulletRow key={i} text={b} size={look.size} font={font} color={color} lh={lh} />);
  if (look.metaTop) {
    const m = look.metaTop;
    const sub = m.subColor ?? muted;
    // an entry is short: it moves to the next page whole (a split entry here made lines overlap)
    return (
      <View wrap={false} style={{ ...space }}>
        {m.placeBelow ? (
          <>
            {when ? <Text style={{ fontSize: meta, fontFamily: font, color: m.color }}>{when}</Text> : null}
            <Text style={{ fontSize: title + 1.5, fontFamily: look.titleFont ?? font, color, lineHeight: 1.2, marginTop: 1 }}>{e.title}</Text>
            {e.sub || e.place ? <Text style={{ fontSize: look.size, fontFamily: font, color: sub, lineHeight: 1.35, marginTop: 1 }}>{[e.sub, e.place].filter(Boolean).join(" · ")}</Text> : null}
          </>
        ) : m.split ? (
          <>
            {when || e.place ? (
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: meta, fontFamily: font, color: m.color }}>{when}</Text>
                <Text style={{ fontSize: meta, fontFamily: font, color: m.color, marginLeft: 8 }}>{e.place}</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 2 }}>
              <Text style={{ flex: 1, fontSize: title + 1.5, fontFamily: look.titleFont ?? font, color, lineHeight: 1.2 }}>{e.title}</Text>
              {e.sub ? <Text style={{ maxWidth: "48%", fontSize: look.size, fontFamily: font, color, textAlign: "right", marginLeft: 8, lineHeight: 1.3 }}>{e.sub}</Text> : null}
            </View>
          </>
        ) : (
          <>
            {when || e.place ? <Text style={{ fontSize: meta, fontFamily: font, color: m.color }}>{[when, e.place].filter(Boolean).join(" · ")}</Text> : null}
            <Text style={{ fontSize: title, fontFamily: look.titleFont ?? font, fontWeight: 700, color, lineHeight: 1.25, marginTop: 1 }}>{e.title}</Text>
            {e.sub ? <Text style={{ fontSize: look.size, fontFamily: font, color: sub, lineHeight: 1.3 }}>{e.sub}</Text> : null}
          </>
        )}
        {items}
      </View>
    );
  }
  if (look.inlineMeta) {
    return (
      <View style={{ ...space }}>
        <Text style={{ fontSize: title, fontFamily: font, color, lineHeight: 1.3 }}>
          <Text style={{ fontFamily: look.titleFont ?? font, fontWeight: 700 }}>{e.title.toUpperCase()}</Text>
          {when || e.place ? <Text style={{ color: muted, fontSize: meta }}>{`   ${[e.place, when].filter(Boolean).join(" / ").toUpperCase()}`}</Text> : null}
        </Text>
        {e.sub ? <Text style={{ fontSize: look.size, fontFamily: font, fontWeight: 700, color, lineHeight: 1.3 }}>{e.sub}</Text> : null}
        {items}
      </View>
    );
  }
  if (look.subBelow) {
    return (
      <View style={{ ...space }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <Text style={{ flex: 1, fontSize: title, fontFamily: look.titleFont ?? font, fontWeight: 700, color, lineHeight: 1.3 }}>{e.title}</Text>
          {when ? <Text style={{ marginLeft: 10, fontSize: meta, fontFamily: font, color: muted, lineHeight: 1.5 }}>{when}</Text> : null}
        </View>
        {e.sub || e.place ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
            <Text style={{ flex: 1, fontSize: look.size, fontFamily: font, color, lineHeight: 1.3 }}>{e.sub}</Text>
            {e.place ? <Text style={{ marginLeft: 10, fontSize: meta, fontFamily: font, color: muted, lineHeight: 1.4 }}>{e.place}</Text> : null}
          </View>
        ) : null}
        {items}
      </View>
    );
  }
  if (look.alignRight) {
    return (
      // Full-width lines aligned right (a shrink-to-fit box mis-measured wrapped lines, which then
      // overlapped); one entry stays on one page: degree, school, years, details.
      <View wrap={false} style={{ ...space, width: "100%" }}>
        <Text style={{ width: "100%", fontSize: title, fontFamily: look.titleFont ?? font, fontWeight: 700, color, lineHeight: 1.3, textAlign: "right" }}>{e.title}</Text>
        {e.sub ? <Text style={{ width: "100%", marginTop: 2, fontSize: look.size, fontFamily: font, color: muted, lineHeight: 1.35, textAlign: "right" }}>{e.sub}</Text> : null}
        {when || e.place ? <Text style={{ width: "100%", marginTop: 2, fontSize: meta, fontFamily: font, color: muted, lineHeight: 1.35, textAlign: "right" }}>{[when, e.place].filter(Boolean).join(" · ")}</Text> : null}
        {e.items.map((b, i) => (
          <Text key={i} style={{ width: "100%", marginTop: 2, fontSize: look.size, fontFamily: font, color, lineHeight: 1.35, textAlign: "right" }}>
            {b}
          </Text>
        ))}
      </View>
    );
  }
  if (look.dateCol) {
    return (
      <View style={{ ...space, flexDirection: "row", alignItems: "flex-start" }}>
        <Text style={{ width: look.dateCol, paddingRight: 8, fontSize: meta, fontFamily: font, color, lineHeight: 1.3 }}>{when}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: title, fontFamily: look.titleFont ?? font, fontWeight: 700, color, lineHeight: 1.3 }}>{e.title}</Text>
          {e.sub || e.place ? <Text style={{ fontSize: look.size, fontFamily: font, color: muted, lineHeight: 1.3, marginTop: 1 }}>{[e.sub, e.place].filter(Boolean).join(", ")}</Text> : null}
          {e.items.map((b, i) => (
            <BulletRow key={i} text={b} size={look.size} font={font} color={color} lh={lh} />
          ))}
        </View>
      </View>
    );
  }
  return (
    <View style={{ ...space }}>
      {look.stacked ? (
        <View>
          <Text style={{ fontSize: title, fontFamily: look.titleFont ?? font, fontWeight: 700, color, lineHeight: 1.25 }}>{e.title}</Text>
          {e.sub ? <Text style={{ fontSize: look.size, fontFamily: font, color, lineHeight: 1.3, marginTop: 1 }}>{e.sub}</Text> : null}
          {when || e.place ? (
            <Text style={{ fontSize: meta, fontFamily: font, color: muted, marginTop: 1 }}>{[when, e.place].filter(Boolean).join(" · ")}</Text>
          ) : null}
        </View>
      ) : (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <Text style={{ flex: 1, fontSize: title, fontFamily: font, color, lineHeight: 1.3 }}>
            <Text style={{ fontWeight: 700, fontFamily: look.titleFont ?? font }}>{e.title}</Text>
            {e.sub ? <Text>{`${e.title ? " — " : ""}${e.sub}`}</Text> : null}
          </Text>
          {when || e.place ? (
            <View style={{ marginLeft: 10, alignItems: "flex-end" }}>
              {when ? <Text style={{ fontSize: meta, fontFamily: font, color: muted, lineHeight: 1.4 }}>{when}</Text> : null}
              {e.place ? <Text style={{ fontSize: meta, fontFamily: font, color: muted, lineHeight: 1.4 }}>{e.place}</Text> : null}
            </View>
          ) : null}
        </View>
      )}
      {e.items.map((b, i) => (
        <BulletRow key={i} text={b} size={look.size} font={font} color={color} lh={lh} />
      ))}
    </View>
  );
}

/**
 * The body of one section. Each template passes its own heading and look; the content is
 * identical in every template. A heading is kept with its first item (never alone at the
 * bottom of a page). Flat on purpose (fragments, no wrapper View): react-pdf loses or squeezes
 * nested content when an unbreakable block is pushed to the next page.
 */
/** Lists with at most this many items move to the next page whole instead of splitting. */
const SHORT_LIST = 6;

function SectionBody(props: { cv: Cv; k: SectionKey; labels: CvLabels; heading: (text: string) => React.ReactNode; look: Look }) {
  const { cv, k, labels, look } = props;
  const font = look.font ?? SANS;
  const color = look.color ?? INK;
  const indent = look.indent ?? 0;
  const lh = look.lh ?? 1.35;
  const bare = useContext(BareCtx);
  // the heading in a box: a link to "#section-<key>" in the editor's view (same layout as the plain View)
  const head = (text: string, first = true) =>
    bare && first ? <Link src={`https://iwantwork.app/editor#section-${props.k}`}>{props.heading(text)}</Link> : <View>{props.heading(text)}</View>;
  const keep = (text: string, first: React.ReactNode, rest: React.ReactNode = null) => (
    <>
      <View wrap={false}>
        {head(text)}
        {first}
      </View>
      {rest}
    </>
  );
  if (!hasSection(cv, k)) return null;
  switch (k) {
    case "summary":
      return keep(labels.summary, <BodyText style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, marginLeft: indent, color }}>{cv.summary}</BodyText>);
    case "experience": {
      const list = cv.experiences.map((e) => (
        <Entry key={e.id} look={look} e={{ id: e.id, title: e.role, sub: e.organization, place: e.location, period: e.period, items: e.bullets }} />
      ));
      return keep(labels.experience, list[0], list.slice(1));
    }
    case "education": {
      const list = cv.education.map((e) => <Entry key={e.id} look={look} e={{ id: e.id, title: e.degree, sub: e.school, place: "", period: e.period, items: e.details }} />);
      return keep(labels.education, list[0], list.slice(1));
    }
    case "skills": {
      const groups = skillGroups(cv, labels.extras);
      if (groups)
        // many skills: one line per category, "Digital ads: Meta Ads, Google Ads" (plain text, ATS-safe)
        return keep(
          labels.skills,
          <View style={{ marginLeft: indent }}>
            {groups.map((g) => (
              <Text key={g.name} style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, color, marginTop: look.size * 0.25 }}>
                <Text style={{ fontWeight: 700 }}>{g.name}: </Text>
                {g.items.join(", ")}
              </Text>
            ))}
          </View>,
        );
      if (look.skillList && cv.skills.length > SKILL_GROUP_MIN)
        // many skills without categories in a creative template: two columns, not one long list
        return keep(
          labels.skills,
          <View style={{ marginLeft: indent, flexDirection: "row" }}>
            {[cv.skills.slice(0, Math.ceil(cv.skills.length / 2)), cv.skills.slice(Math.ceil(cv.skills.length / 2))].map((col, i) => (
              <View key={i} style={{ width: "50%", paddingRight: i === 0 ? 6 : 0 }}>
                {col.map((sk) => (
                  <Text key={sk} style={{ fontSize: look.size, lineHeight: lh + 0.1, fontFamily: font, color }}>
                    {sk}
                  </Text>
                ))}
              </View>
            ))}
          </View>,
        );
      if (!look.skillList && cv.skills.length > SKILL_GROUP_MIN)
        // ATS: plain text separated by commas
        return keep(labels.skills, <Text style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, marginLeft: indent, color }}>{cv.skills.join(", ")}</Text>);
      return keep(
        labels.skills,
        look.skillList ? (
          <View style={{ marginLeft: indent }}>
            {cv.skills.map((s) => (
              <Text key={s} style={{ fontSize: look.size, lineHeight: lh + 0.1, fontFamily: font, color }}>
                {s}
              </Text>
            ))}
          </View>
        ) : (
          // one block per skill: a line breaks between skills, never inside one ("Administrasi-")
          <View style={{ marginLeft: indent }}>
            <ContactRow items={cv.skills.map((text) => ({ text }))} sep="  ·  " style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, color }} />
          </View>
        ),
      );
    }
    default: {
      const lists = extrasOf(cv, k);
      return (
        <>
          {lists.map((x, i) => (
            <Fragment key={x.id}>
              {x.items.length <= SHORT_LIST ? (
                // a short list (e.g. Languages with 2 items) is never split across pages
                <View wrap={false}>
                  {head(lists.length > 1 || k === "extras" ? x.title : i === 0 ? labels[k] : x.title, i === 0)}
                  {x.items.map((b, j) => <BulletRow key={j} text={b} size={look.size} font={font} color={color} indent={indent} lh={lh} />)}
                </View>
              ) : keep(
                lists.length > 1 || k === "extras" ? x.title : i === 0 ? labels[k] : x.title,
                <BulletRow text={x.items[0]} size={look.size} font={font} color={color} indent={indent} lh={lh} />,
                x.items.slice(1).map((b, j) => <BulletRow key={j} text={b} size={look.size} font={font} color={color} indent={indent} lh={lh} />),
              )}
            </Fragment>
          ))}
        </>
      );
    }
  }
}

function Photo({ src, w, h, radius = 0, style = {} }: { src: string; w: number; h: number; radius?: number; style?: Record<string, unknown> }) {
  // every frame is 3x4 (portrait, like an Indonesian pas foto); the crop keeps the upper middle (the face)
  // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
  return <Image src={src} style={{ width: w, height: h, objectFit: "cover", objectPosition: "50% 30%", borderRadius: radius, ...style }} />;
}

/* ---- the name block and the photo, placed freely in the design editor (Place("name"/"photo", x, y)) ---- */
const MARK_URL = { name: "https://iwantwork.app/editor#name", photo: "https://iwantwork.app/editor#photo" } as const;
const PAGE_W = { a4: 595.28, letter: 612 } as const;
const placedAt = (p: CvDocumentProps, what: "name" | "photo") => (p.aiStyle?.places?.[what] && !isAts(p.template) ? p.aiStyle.places[what] : undefined);

/**
 * A box around the name block or the photo. In the editor's view (bare) it is a link to a fixed
 * address, so the editor finds the exact box in the PDF; otherwise a plain View (the same layout).
 */
function Mark({ p, what, children, style = {} }: { p: CvDocumentProps; what: "name" | "photo"; children: React.ReactNode; style?: Record<string, unknown> }) {
  return p.bare ? (
    <Link src={MARK_URL[what]} style={style as never}>
      {children}
    </Link>
  ) : (
    <View style={style as never}>{children}</View>
  );
}

/** The name block / photo where the user placed it on page 1 (drawn before the text, never paginated). */
function Placed({ p, what, children }: { p: CvDocumentProps; what: "name" | "photo"; children: React.ReactNode }) {
  const at = placedAt(p, what);
  if (!at) return null;
  const width = PAGE_W[p.paper ?? "a4"] - at.x - 24;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1 }}>
      <View style={{ position: "absolute", left: at.x, top: at.y, width: what === "name" ? Math.max(80, width) : undefined }}>
        <Mark p={p} what={what}>
          {children}
        </Mark>
      </View>
    </View>
  );
}

/** In the flow: the block where the template puts it, unless it was placed elsewhere (then the gap closes). */
function InFlow({ p, what, children, style }: { p: CvDocumentProps; what: "name" | "photo"; children: React.ReactNode; style?: Record<string, unknown> }) {
  if (placedAt(p, what)) return null;
  return (
    <Mark p={p} what={what} style={style}>
      {children}
    </Mark>
  );
}

/**
 * Sections with flexible space between them: on a short CV the free space at the bottom of
 * the page is shared out between sections (up to `max` each), so the page looks filled and
 * airy instead of half empty. On a long CV there is no free space and nothing changes.
 * The spacers are plain siblings (no wrapper View), which keeps page breaks safe.
 */
function spread(cv: Cv, keys: SectionKey[], render: (k: SectionKey, i: number) => React.ReactNode, max = 44) {
  return keys
    .filter((k) => hasSection(cv, k))
    .map((k, i) => (
      <Fragment key={k}>
        {i > 0 ? <View style={{ flexGrow: 1, maxHeight: max }} /> : null}
        {render(k, i)}
      </Fragment>
    ));
}

/* ============================== ATS-FRIENDLY ============================== */

type AtsStyle = {
  font: string[];
  /** cm */
  margin: number;
  name: number;
  nameAlign: "left" | "center";
  head: number;
  headAlign: "left" | "center";
  body: number;
  lh: number;
  gap: number;
  /** Accent on the name and rules (still high contrast). */
  accentName: boolean;
};

const ATS: Record<"classic" | "modern" | "professional" | "compact", AtsStyle> = {
  // Harvard-like: serif, centred name, full-width rule under each heading.
  classic: { font: TINOS, margin: 2.2, name: 20, nameAlign: "center", head: 12, headAlign: "left", body: 11, lh: 1.25, gap: 13, accentName: false },
  // Sans, name flush left, capital headings with a rule.
  modern: { font: ARIMO, margin: 2, name: 20, nameAlign: "left", head: 11, headAlign: "left", body: 10, lh: 1.3, gap: 13, accentName: true },
  // Calibri-like, centred name and centred headings with a rule.
  professional: { font: CARLITO, margin: 2, name: 20, nameAlign: "center", head: 12.5, headAlign: "center", body: 11, lh: 1.25, gap: 13, accentName: false },
  // Dense, fits one page.
  compact: { font: ARIMO, margin: 1.8, name: 16, nameAlign: "left", head: 11, headAlign: "left", body: 10, lh: 1.15, gap: 8, accentName: false },
};

function AtsPage(props: CvDocumentProps & { s: AtsStyle }) {
  const { cv, profile, labels } = props;
  const c = props.custom ?? {};
  const f = props.fit ?? 1;
  const dz = SIZE_DELTA[c.size ?? "m"];
  const dn = DENSITY[c.density ?? "normal"];
  const atsFont: Partial<Record<FontPairId, string[]>> = { tinos: TINOS, arimo: ARIMO, carlito: CARLITO };
  const s: AtsStyle = {
    ...props.s,
    font: (c.font && atsFont[c.font]) || props.s.font,
    nameAlign: c.nameAlign ?? props.s.nameAlign,
    name: (props.s.name + dz * 1.5) * f,
    head: (props.s.head + dz * 0.8) * f,
    body: (props.s.body + dz) * f,
    lh: props.s.lh + dn.lh,
    gap: props.s.gap * dn.gap * f,
    margin: props.s.margin * Math.min(1, 0.5 + f / 2),
  };
  const accent = props.accent ?? DEFAULT_ACCENT;
  const rule = s.accentName ? accent : "#7a7a7a";
  const lines = contactLines(props);
  const heading = (text: string) => (
    <View style={{ marginTop: s.gap, marginBottom: s.gap * 0.4, paddingBottom: 2, borderBottomWidth: 0.75, borderBottomColor: rule }}>
      <Text style={{ fontFamily: s.font, fontWeight: 700, fontSize: s.head, letterSpacing: 0.5, textAlign: s.headAlign }}>{text.toUpperCase()}</Text>
    </View>
  );
  const look: Look = { size: s.body, title: s.body, meta: s.body - 0.5, lh: s.lh, font: s.font, gap: s.gap, entryGap: s.gap * 0.55, muted: "#444444" };
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: s.font, fontSize: s.body, padding: s.margin * CM })}>
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 700, fontSize: s.name, textAlign: s.nameAlign, color: s.accentName ? accent : INK, lineHeight: 1.15 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: s.body + 1, textAlign: s.nameAlign, marginTop: 2, lineHeight: 1.25 }}>{cv.headline}</Text> : null}
          {/* one block per item: a line breaks only between items (one long text got a stray "-" at the break); plain text for ATS */}
          {lines.length ? <ContactRow items={lines.map((l) => ({ text: l.text }))} sep="  |  " style={{ fontSize: s.body - 0.5, textAlign: s.nameAlign, color: "#333333", marginTop: 4, lineHeight: 1.3 }} /> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={60} h={80} style={{ marginLeft: 14 }} /> : null}
      </View>
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} labels={labels} heading={heading} look={look} />
      ))}
    </Page>
  );
}

/**
 * Professional (ATS): name in capitals centred, title below, contact line with bold labels
 * between two thin rules, left-aligned capital headings, dates in a narrow left column.
 * One reading order from top to bottom.
 */
function ProfessionalPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const c = props.custom ?? {};
  const f = props.fit ?? 1;
  const dz = SIZE_DELTA[c.size ?? "m"];
  const dn = DENSITY[c.density ?? "normal"];
  const atsFont: Partial<Record<FontPairId, string[]>> = { tinos: TINOS, arimo: ARIMO, carlito: CARLITO };
  const font = (c.font && atsFont[c.font]) || CARLITO;
  const body = (10.5 + dz) * f;
  const gap = 14 * dn.gap * f;
  const lh = 1.3 + dn.lh;
  const align = c.nameAlign ?? "center";
  const margin = 2 * CM * Math.min(1, 0.5 + f / 2);
  // contact: "Phone: …   Email: …   Address: …   LinkedIn: …" (labels bold, plain text for ATS)
  const place = props.format === "id" ? profile.address || profile.city : profile.city;
  const idLabels = labels.contact === "Kontak";
  const pairs: [string, string][] = [
    [labels.phone ?? "Phone", displayPhone(profile.phone)],
    [labels.email ?? "Email", profile.email],
    [labels.address ?? "Address", place],
    ...filledLinks(profile.links).map((l): [string, string] => [LINK_LABELS[l.kind][idLabels ? 1 : 0].replace(/ \/.*$/, ""), shortUrl(l.url)]),
  ];
  if (birthLine(props)) pairs.push([labels.birthDate, profile.birthDate]);
  const items = pairs.filter(([, v]) => v.trim());
  const heading = (text: string) => (
    <Text style={{ fontFamily: font, fontWeight: 700, fontSize: body + 1.5, letterSpacing: 0.4, marginTop: gap, marginBottom: gap * 0.45 }}>{text.toUpperCase()}</Text>
  );
  const look: Look = { size: body, title: body + 0.5, meta: body - 0.5, lh, font, gap, entryGap: gap * 0.6, muted: "#4a4a4a", dateCol: 96 * Math.max(0.85, f) };
  const photo = wantsPhoto(props);
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: font, fontSize: body, padding: margin })}>
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        {photo && align === "center" ? <View style={{ width: 60 }} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 700, fontSize: (22 + dz * 1.5) * f, textAlign: align, letterSpacing: 0.6, lineHeight: 1.1 }}>{profile.fullName.toUpperCase()}</Text>
          {cv.headline ? <Text style={{ fontSize: body + 1.5, textAlign: align, marginTop: 4, color: "#333333" }}>{cv.headline}</Text> : null}
        </View>
        {photo ? <Photo src={profile.photo} w={60} h={80} style={{ marginLeft: 0 }} /> : null}
      </View>
      {items.length ? (
        <View style={{ marginTop: 12, paddingVertical: 6, borderTopWidth: 0.6, borderBottomWidth: 0.6, borderColor: "#b5b5b5" }}>
          <Text style={{ fontSize: body - 1, lineHeight: 1.5, color: "#333333" }}>
            {items.map(([k, v], i) => (
              <Fragment key={k}>
                <Text style={{ fontWeight: 700, color: INK }}>{`${k}: `}</Text>
                {`${v}${i < items.length - 1 ? "     " : ""}`}
              </Fragment>
            ))}
          </Text>
        </View>
      ) : null}
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} labels={labels} heading={heading} look={look} />
      ))}
    </Page>
  );
}

/* ================================ CREATIVE ================================ */

/** Grid: thin accent grid lines, a big "Resume." title, square photo on the right. */
function GridPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.grid, props);
  const rule = tint(accent, 0.45);
  const L = 124;
  // The label sits in the left column but belongs to the heading block, so it always moves to
  // the next page together with its content.
  const ah = aiHeadings(props, F.head);
  const label = (text: string) => (
    <View style={{ position: "absolute", left: -(L + 14), top: 0, width: L - 10 }}>
      {ah ? ah(text, t.title) : <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.title, color: headColor(props, accent), textAlign: headAl(props, "left") }}>{text}</Text>}
    </View>
  );
  const row = (k: SectionKey) => (
    <View style={{ flexDirection: "row", borderTopWidth: 0.6, borderTopColor: rule, paddingTop: t.gap * 0.6, marginBottom: t.gap * 0.35 }}>
      <View style={{ width: L }} />
      <View style={{ flex: 1, paddingLeft: 14, borderLeftWidth: 0.6, borderLeftColor: rule }}>
        <SectionBody cv={cv} k={k} labels={labels} heading={label} look={{ font: F.body, size: t.body, title: t.title - 0.5, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap }} />
      </View>
    </View>
  );
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, padding: 38 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 19 + 3 * t.k), marginTop: 10, color: nameColor(props), textAlign: nameAl(props, "left") }}>{profile.fullName}</Text>
        {cv.headline ? <Text style={{ fontSize: t.title, color: MUTED, marginTop: 3, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
      </Placed>
      {wantsPhoto(props) ? <Placed p={props} what="photo"><Photo src={profile.photo} w={84} h={112} /></Placed> : null}
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: rule, paddingBottom: 16 + 8 * t.k }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 50 + 10 * t.k, letterSpacing: -1.8, lineHeight: 1 }}>
            Resume<Text style={{ color: accent }}>.</Text>
          </Text>
          <InFlow p={props} what="name">
            <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 19 + 3 * t.k), marginTop: 10, color: nameColor(props), textAlign: nameAl(props, "left") }}>{profile.fullName}</Text>
            {cv.headline ? <Text style={{ fontSize: t.title, color: MUTED, marginTop: 3, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
          </InFlow>
        </View>
        {wantsPhoto(props) ? <InFlow p={props} what="photo"><Photo src={profile.photo} w={84} h={112} style={{ borderWidth: 0.6, borderColor: rule }} /></InFlow> : null}
        <QrBlock p={props} size={56} align="center" style={{ marginLeft: 16, alignSelf: "flex-end" }} />
      </View>
      {/* no "Contact" heading without contact details (all templates) */}
      {contactLines(props).length ? (
        <View style={{ flexDirection: "row", paddingVertical: 10 }}>
          <View style={{ width: L }}>
            <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title, color: accent }}>{labels.contact}</Text>
          </View>
          <View style={{ flex: 1, paddingLeft: 14, borderLeftWidth: 0.6, borderLeftColor: rule }}>
            <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, color: MUTED, lineHeight: 1.6 }} />
          </View>
        </View>
      ) : null}
      {spread(cv, cv.order, row, 26)}
    </Page>
  );
}

/** Sidebar with photo: full-width photo on a dark sidebar, name in the sidebar, content right. */
function SidebarPhotoPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.sidebar, props);
  const dark = shade(accent, 0.74);
  const soft = tint(accent, 0.6);
  const W = 196;
  const sideHeading = (text: string) => (
    <View style={{ marginTop: t.gap, marginBottom: 6 }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.meta, color: soft, letterSpacing: 1.6 }}>{text.toUpperCase()}</Text>
      <View style={{ width: 18, height: 1.5, backgroundColor: accent, marginTop: 4 }} />
    </View>
  );
  const ah = aiHeadings(props, F.head);
  const mainHeading = (text: string) => ah ? <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.45 }}>{ah(text, t.h)}</View> : (
    <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.45, flexDirection: "row", alignItems: "center" }}>
      <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.h, letterSpacing: -0.2, color: headColor(props) }}>{text}</Text>
      <View style={{ flex: 1, height: 0.6, backgroundColor: LINE, marginLeft: 10 }} />
    </View>
  );
  const side = cv.order.filter((k) => ["skills", "education"].includes(k));
  const main = cv.order.filter((k) => !["skills", "education"].includes(k));
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, flexDirection: flip(props) ? "row-reverse" : "row", paddingTop: 28, paddingBottom: 32 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <RunningHead p={props} inset={flip(props) ? { left: 40, right: W + 30 } : { left: W + 30, right: 40 }} />
      <View fixed style={{ position: "absolute", top: 0, bottom: 0, width: W, backgroundColor: dark, ...(flip(props) ? { right: 0 } : { left: 0 }) }} />
      <View style={{ width: W }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={W - 44} h={((W - 44) * 4) / 3} style={{ marginLeft: 22 }} /> : <View style={{ height: 2 }} />}
        <View style={{ paddingHorizontal: 22, paddingTop: 22, flexGrow: 1 }}>
          <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 22 + 4 * t.k, 150 / (0.6 * longestWord(profile.fullName))), color: nameColor(props, "#ffffff"), lineHeight: 1.05, letterSpacing: -0.5, textAlign: nameAl(props, "left") }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: t.body, color: soft, marginTop: 8, lineHeight: 1.3, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
          {contactLines(props).length ? sideHeading(labels.contact) : null}
          {contactLines(props).map((l) => (
            <Text key={l.text} style={{ fontSize: t.meta + 0.3, color: "#e9edf3", lineHeight: 1.6 }}>
              {contactNode(l, "#e9edf3", 0)}
            </Text>
          ))}
          <QrBlock p={props} size={64} onDark color="#b9c3d1" style={{ marginTop: 14 }} />
          {spread(cv, side, (k) => (
            <SectionBody
              cv={cv}
              k={k}
              labels={labels}
              heading={sideHeading}
              look={{ font: F.body, size: t.meta + 0.5, title: t.body - 0.3, meta: t.meta, lh: 1.45, gap: t.gap, entryGap: 8, stacked: true, skillList: true, color: "#ffffff", muted: "#b9c3d1" }}
            />
          ))}
        </View>
      </View>
      <View style={{ flex: 1, paddingTop: 6, paddingHorizontal: 30 }}>
        {spread(cv, main, (k, i) => (
          <SectionBody
            cv={cv}
            k={k}
            labels={labels}
            heading={(x) => (i === 0 ? <View style={{ marginTop: -t.gap }}>{mainHeading(x)}</View> : mainHeading(x))}
            look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true }}
          />
        ))}
      </View>
    </Page>
  );
}

/** Highlight: accent ribbon behind the job title, small photo, vertical "RESUME" label. */
function HighlightPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.highlight, props);
  const centred = props.custom?.nameAlign === "center";
  const nal = nameAl(props, centred ? "center" : "left");
  const ah = aiHeadings(props, F.head);
  const heading = (text: string) => ah ? <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.4 }}>{ah(text, t.h)}</View> : (
    <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.4, flexDirection: "row", alignItems: "center", justifyContent: flexOf(headAl(props, "left")) }}>
      <View style={{ width: 8, height: 8, backgroundColor: accent, marginRight: 8 }} />
      <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.h, color: headColor(props), textAlign: headAl(props, "left") }}>{text}</Text>
    </View>
  );
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 46, paddingLeft: 50, paddingRight: 70 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 32 + 6 * t.k), letterSpacing: -1, lineHeight: 1.05, textAlign: nal, color: nameColor(props) }}>{profile.fullName}</Text>
        {cv.headline ? (
        <View style={{ flexDirection: "row", marginTop: 8, justifyContent: flexOf(nal) }}>
        <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title + 1.5, color: "#ffffff", backgroundColor: accent, paddingVertical: 4, paddingHorizontal: 10 }}>
        {cv.headline}
        </Text>
        </View>
        ) : null}
      </Placed>
      {wantsPhoto(props) ? <Placed p={props} what="photo"><Photo src={profile.photo} w={60} h={80} radius={4} /></Placed> : null}
      <RunningHead p={props} />
      <View style={{ position: "absolute", top: 130, right: -12, transform: "rotate(90deg)" }}>
        <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 12, letterSpacing: 6, color: tint(accent, 0.35) }}>RESUME</Text>
      </View>
      <View style={{ flexDirection: centred ? "column" : "row", alignItems: "center" }}>
        {wantsPhoto(props) ? <InFlow p={props} what="photo"><Photo src={profile.photo} w={60} h={80} radius={4} style={centred ? { marginBottom: 12 } : { marginRight: 18 }} /></InFlow> : null}
        <View style={centred ? { alignSelf: "stretch", alignItems: flexOf(nal) } : { flex: 1, alignItems: flexOf(nal) }}>
          <InFlow p={props} what="name">
            <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 32 + 6 * t.k), letterSpacing: -1, lineHeight: 1.05, textAlign: nal, color: nameColor(props) }}>{profile.fullName}</Text>
            {cv.headline ? (
              <View style={{ flexDirection: "row", marginTop: 8, justifyContent: flexOf(nal) }}>
                <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title + 1.5, color: "#ffffff", backgroundColor: accent, paddingVertical: 4, paddingHorizontal: 10 }}>
                  {cv.headline}
                </Text>
              </View>
            ) : null}
          </InFlow>
        </View>
        {centred ? null : <QrBlock p={props} size={54} align="center" style={{ marginLeft: 12 }} />}
      </View>
      {contactLines(props).length ? <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, color: MUTED, marginTop: 14, lineHeight: 1.5, textAlign: centred ? "center" : "left" }} /> : null}
      {centred ? <QrBlock p={props} size={50} align="center" style={{ marginTop: 10 }} /> : null}
      <View style={{ height: 1.5, backgroundColor: INK, marginTop: 12 }} />
      {spread(cv, cv.order, (k) => (
        <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap }} />
      ), 0)}
    </Page>
  );
}

/** Longest word of a text (for sizing big type so a word never breaks). */
const longestWord = (s: string) => Math.max(1, ...s.split(/\s+/).map((w) => w.length));

/** A QR code drawn as vector squares (made on the device, no outside service). */
function QrCode({ url, size }: { url: string; size: number }) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / n;
  const runs: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      runs.push(<Rect key={`${r}-${start}`} x={start * cell} y={r * cell} width={(c - start) * cell + 0.02} height={cell + 0.02} fill={INK} />);
    }
  }
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {runs}
    </Svg>
  );
}

/** The link shown as a QR code in creative templates: portfolio first, then Behance, Dribbble, GitHub. */
function qrLink(profile: Profile) {
  const links = filledLinks(profile.links);
  for (const kind of ["portfolio", "behance", "dribbble", "github"] as const) {
    const l = links.find((x) => x.kind === kind);
    if (l) return { label: kind === "portfolio" ? "Portfolio" : LINK_LABELS[kind][0], href: hrefOf(l.url) };
  }
  return null;
}

/**
 * A small QR code (with its label) to the portfolio link, in every creative template. Hidden when
 * there is no portfolio-type link, or when the user chose "Hide" under Customize. `onDark` puts
 * it on a white tile (sidebar). Never in ATS templates.
 */
/** The QR code's link and label, or null when there is none (hidden, ATS, no portfolio link). */
export function qrInfo(p: Pick<CvDocumentProps, "custom" | "template" | "profile">) {
  return p.custom?.qr === false || isAts(p.template) ? null : qrLink(p.profile);
}

function QrBlock({ p, size = 52, align = "flex-start", onDark = false, color = INK, style = {}, placed = false }: { p: CvDocumentProps; size?: number; align?: "flex-start" | "center" | "flex-end"; onDark?: boolean; color?: string; style?: Record<string, unknown>; placed?: boolean }) {
  // moved in the design editor (Place("qr", x, y)): drawn by PlacedQr, not in the template's flow
  if (!placed && p.aiStyle?.places.qr) return null;
  const qr = qrInfo(p);
  if (!qr) return null;
  return (
    <View wrap={false} style={{ alignItems: align, ...style }}>
      {/* bare (editor view): nothing is painted, but the label's line and the link box keep their size and place */}
      <Text style={{ fontSize: 6.5, letterSpacing: 0.6, marginBottom: 3, color, ...(p.bare ? { opacity: 0 } : {}) }}>{p.bare ? " " : qr.label.toUpperCase()}</Text>
      <Link src={qr.href}>
        {p.bare ? (
          <View style={{ width: size + (onDark ? 8 : 0), height: size + (onDark ? 8 : 0) }} />
        ) : (
          <View style={onDark ? { backgroundColor: "#ffffff", padding: 4 } : {}}>
            <QrCode url={qr.href} size={size} />
          </View>
        )}
      </Link>
    </View>
  );
}

/**
 * The QR code moved in the design editor: an absolute block on page 1 at the saved place (inside
 * the margin). Drawn after the shapes and before the text, inside a 1 pt box at the page corner
 * (see AiShapes) so react-pdf never paginates it.
 */
function PlacedQr({ p }: { p: CvDocumentProps }) {
  const at = p.aiStyle?.places.qr;
  if (!at || isAts(p.template)) return null;
  const size = QR_SIZE[p.template] ?? 54;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1 }}>
      <View style={{ position: "absolute", left: at.x, top: at.y, width: size + (p.template === "sidebar" ? 8 : 0) }}>
        <QrBlock p={p} size={size} placed onDark={p.template === "sidebar"} color={p.template === "sidebar" ? "#b9c3d1" : INK} />
      </View>
    </View>
  );
}

/**
 * Minimal Designer: the job title very large at the top left, the photo below it with the
 * contact details right-aligned under the photo; About me and Experience on the right;
 * Education (right-aligned) and Skills (a plain list) in a row at the bottom.
 */
function MinimalPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.minimal, props);
  const L = 186;
  const PADR = 22;
  const big = (cv.headline.trim() || profile.fullName.trim()).toUpperCase();
  const bigSize = fitTitle(big, L - PADR, 30 + 4 * t.k, 4);
  // one space between all sections of a column (entries carry their gap above them)
  const G = 16 + 6 * t.k;
  const ah = aiHeadings(props, F.head);
  const heading = (text: string, right = false) =>
    ah ? (
      <View style={{ marginTop: G, marginBottom: 2 }}>{ah(text, t.h, right ? "right" : "left")}</View>
    ) : (
      <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.h, marginTop: G, marginBottom: 2, textAlign: headAl(props, right ? "right" : "left"), color: headColor(props) }}>{text}</Text>
    );
  const look: Look = { font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: 8 + 3 * t.k, gapTop: true, subBelow: true };
  const main = cv.order.filter((k) => !["education", "skills"].includes(k));
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 46, paddingHorizontal: 44 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <RunningHead p={props} />
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: L, paddingRight: PADR, alignItems: "flex-end" }}>
          {/* the title never leaves the left column: its size shrinks to fit at most 4 lines */}
          <Text style={{ width: L - PADR, fontFamily: F.head, fontWeight: 700, fontSize: bigSize, lineHeight: 1.05, letterSpacing: -0.3, textAlign: "right" }}>{big}</Text>
          <View style={{ width: 34, height: 2.5, backgroundColor: accent, marginTop: 10 }} />
          {wantsPhoto(props) ? <Photo src={profile.photo} w={L - PADR} h={((L - PADR) * 4) / 3} style={{ marginTop: 24 }} /> : null}
          <View style={{ marginTop: 18, alignItems: "flex-end" }}>
            {cv.headline.trim() ? <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, t.title, 120 / (0.6 * longestWord(profile.fullName))), alignSelf: flexOf(nameAl(props, "right")), textAlign: nameAl(props, "right"), marginBottom: 4, color: nameColor(props) }}>{profile.fullName}</Text> : null}
            {contactLines(props).map((l) => (
              <Text key={l.text} style={{ fontSize: t.meta + 0.5, color: INK, lineHeight: 1.65, textAlign: "right" }}>
                {contactNode(l, INK, 0)}
              </Text>
            ))}
            <QrBlock p={props} size={56} align="flex-end" style={{ marginTop: 10 }} />
          </View>
        </View>
        <View style={{ flex: 1, paddingLeft: 22 }}>
          {main.map((k, i) => (
            <SectionBody key={k} cv={cv} k={k} labels={labels} heading={(x) => (i === 0 ? <View style={{ marginTop: -G + 2 }}>{heading(x)}</View> : heading(x))} look={look} />
          ))}
        </View>
      </View>
      {hasSection(cv, "education") || hasSection(cv, "skills") ? (
        // Education and Skills side by side, right under the content, headings on one line. The
        // row moves to the next page whole (a two-column row split by a page break overlaps);
        // only a row taller than a page is allowed to break.
        <View wrap={!fitsOnePage(cv)} style={{ flexDirection: "row", marginTop: G * 0.5 }}>
          <View style={{ width: L, paddingRight: PADR }}>
            <SectionBody cv={cv} k="education" labels={labels} heading={(x) => heading(x, true)} look={{ ...look, subBelow: false, alignRight: true, size: t.body - 0.3 }} />
          </View>
          <View style={{ flex: 1, paddingLeft: 22 }}>
            <SectionBody cv={cv} k="skills" labels={labels} heading={(x) => heading(x)} look={{ ...look, skillList: true }} />
          </View>
        </View>
      ) : null}
    </Page>
  );
}

/**
 * Small running head on page 2 and later: "Name · Page 2" (plain text, also in ATS templates),
 * in the top margin so it never touches the content.
 */
function RunningHead({ p, inset = { left: 40, right: 40 } }: { p: CvDocumentProps; inset?: { left: number; right: number } }) {
  const word = p.labels.page ?? (p.format === "id" ? "Halaman" : "Page");
  const name = p.profile.fullName.trim();
  return (
    <Text
      fixed
      style={{ position: "absolute", top: 14, left: inset.left, right: inset.right, fontSize: 7.5, color: "#8a8f98", textAlign: "right", fontFamily: SANS }}
      render={({ pageNumber }) => (pageNumber > 1 ? `${name ? `${name} · ` : ""}${word} ${pageNumber}` : "")}
    />
  );
}

/**
 * AI Style shapes for page 1: one vector layer at the page origin, drawn FIRST so every text,
 * photo and panel of the template lies on top of it. Not `fixed`, so only on page 1.
 */
function AiShapes({ p }: { p: CvDocumentProps }) {
  if (!p.aiStyle) return null;
  const drawn = drawStyle(p.aiStyle, p.paper ?? "a4", p.custom?.side === "right");
  const free = p.bare ? [] : (p.aiStyle.free ?? []);
  if (!drawn.length && !free.length) return null;
  // Plain absolute Views inside a 1 pt box at the page corner: a shape that starts in the
  // bottom margin, placed on the page itself, is pushed to the next page again and again
  // (react-pdf never finishes); inside this box it is not paginated. An Svg as tall as the
  // page cannot be laid out on a padded page at all.
  return (
    <View style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1 }}>
      {drawn.flatMap((d, i) =>
        d.prims.map((x, j) =>
          x.type === "rect" ? (
            <View key={`${i}-${j}`} style={{ position: "absolute", left: x.x, top: x.y, width: x.w, height: x.h, backgroundColor: x.fill, borderRadius: x.r ?? 0 }} />
          ) : (
            <View key={`${i}-${j}`} style={{ position: "absolute", left: x.cx - x.r, top: x.cy - x.r, width: x.r * 2, height: x.r * 2, borderRadius: x.r, backgroundColor: x.fill }} />
          ),
        ),
      )}
      {free.flatMap((f, i) => freePrims(f).map((x, j) =>
        x.type === "rect" ? (
          <View key={`f${i}-${j}`} style={{ position: "absolute", left: x.x, top: x.y, width: x.w, height: x.h, backgroundColor: x.fill, borderRadius: x.r ?? 0, opacity: f.opacity }} />
        ) : (
          <View key={`f${i}-${j}`} style={{ position: "absolute", left: x.cx - x.r, top: x.cy - x.r, width: x.r * 2, height: x.r * 2, borderRadius: x.r, backgroundColor: x.fill, opacity: f.opacity }} />
        ),
      ))}
    </View>
  );
}

/**
 * AI Style section headings (underline, pill, caps, number), or null without an AI style.
 * Each template keeps its own spacing around the heading; only the heading itself changes.
 */
function aiHeadings(p: CvDocumentProps, font: string[]) {
  const s = p.aiStyle;
  if (!s || s.heading === "template") return null;
  // numbers follow the reading order of the page (columns left to right), not the order in
  // which the headings happen to be built
  const order = s.heading === "number" ? readingOrder(p) : [];
  const seen = new Map<string, number>();
  return function aiHeading(text: string, size: number, align0: "left" | "right" = "left") {
    const align: Al = headAl(p, align0);
    if (!text.trim()) return <Text style={{ fontSize: size }}> </Text>;
    const justify = flexOf(align);
    const head = { fontFamily: font, fontWeight: headW(p), fontSize: size, color: headColor(p) };
    if (s.heading === "pill")
      return (
        <View style={{ flexDirection: "row", justifyContent: justify }}>
          <View style={{ backgroundColor: s.accent, borderRadius: size, paddingTop: size * 0.2, paddingBottom: size * 0.14, paddingHorizontal: size * 0.7 }}>
            <Text style={{ ...head, fontSize: size * 0.9, color: "#ffffff" }}>{text}</Text>
          </View>
        </View>
      );
    if (s.heading === "caps") return <Text style={{ ...head, fontSize: size * 0.85, color: headColor(p, s.accent), letterSpacing: 0.6, textAlign: align }}>{text.toUpperCase()}</Text>;
    if (s.heading === "number") {
      if (!seen.has(text)) seen.set(text, order.includes(text) ? order.indexOf(text) + 1 : order.length + seen.size + 1);
      return (
        <Text style={{ ...head, textAlign: align }}>
          <Text style={{ color: s.accent }}>{String(seen.get(text)).padStart(2, "0")}  </Text>
          {text}
        </Text>
      );
    }
    return (
      <View style={{ alignItems: justify }}>
        <Text style={{ ...head, textAlign: align }}>{text}</Text>
        <View style={{ height: 1.4, alignSelf: "stretch", backgroundColor: s.accent, marginTop: 2 }} />
      </View>
    );
  };
}

/** The heading texts of one section, as SectionBody prints them. */
function headingTexts(cv: Cv, labels: CvLabels, k: SectionKey): string[] {
  if (!hasSection(cv, k)) return [];
  if (k === "summary" || k === "experience" || k === "education" || k === "skills") return [labels[k]];
  const lists = extrasOf(cv, k);
  return lists.map((x, i) => (lists.length > 1 || k === "extras" ? x.title : i === 0 ? labels[k] : x.title));
}

/** The section headings each creative layout draws through its heading style, in reading order. */
function readingOrder(p: CvDocumentProps): string[] {
  const { cv, labels } = p;
  const of = (ks: SectionKey[], c: Cv = cv) => [...new Set(ks.flatMap((k) => headingTexts(c, labels, k)))];
  const pick = (ks: SectionKey[]) => cv.order.filter((k) => ks.includes(k));
  const not = (ks: SectionKey[]) => cv.order.filter((k) => !ks.includes(k));
  switch (p.template) {
    case "sidebar":
      return of(not(["skills", "education"]));
    case "minimal":
      return of([...not(["education", "skills"]), "education", "skills"]);
    case "swissclean":
      return [...(contactLines(p).length ? [labels.contact] : []), ...of(["summary", ...pick(["skills", "projects", "activities", "extras"]), ...pick(["experience", "education"])])];
    case "accentgrid":
      return of(["summary", "experience", "education", ...pick(["skills", "projects", "activities", "extras"])]);
    case "boldname":
      return of([...pick(["summary", "education", "skills", "extras"]), ...pick(["experience", "projects", "activities"])]);
    case "sideprofile": {
      const lang = cv.extras.find((x) => (x.kind ?? "other") === "other" && /language|bahasa/i.test(x.title) && x.items.length);
      const rest = lang ? { ...cv, extras: cv.extras.filter((x) => x.id !== lang.id) } : cv;
      return [...(cv.skills.length ? [labels.skills] : []), ...(lang ? [lang.title] : []), ...of(rest.order.filter((k) => !["summary", "skills"].includes(k)), rest)];
    }
    default:
      return of(cv.order);
  }
}

/** Rough number of text lines a section takes in a column about `cpl` characters wide. */
function estLines(cv: Cv, k: SectionKey, cpl: number, other: string): number {
  if (!hasSection(cv, k)) return 0;
  const n = (s: string) => Math.max(1, Math.ceil(s.length / cpl));
  const sum = (xs: string[]) => xs.reduce((a, x) => a + n(x), 0);
  switch (k) {
    case "summary":
      return 2 + n(cv.summary);
    case "experience":
      return 2 + cv.experiences.reduce((a, e) => a + 3 + sum(e.bullets), 0);
    case "education":
      return 2 + cv.education.reduce((a, e) => a + 2 + n(e.degree) + sum(e.details), 0);
    case "skills": {
      const g = skillGroups(cv, other);
      return 2 + (g ? sum(g.map((x) => `${x.name}: ${x.items.join(", ")}`)) : cv.skills.length > SKILL_GROUP_MIN ? Math.ceil(cv.skills.length / 2) : cv.skills.length);
    }
    default:
      return extrasOf(cv, k).reduce((a, x) => a + 2 + sum(x.items), 0);
  }
}

/** Rough height check for Minimal Designer's bottom row (Education | Skills). */
const fitsOnePage = (cv: Cv) =>
  Math.max(cv.education.reduce((n, e) => n + 4 + e.details.length + Math.ceil(e.degree.length / 26) + Math.ceil(e.school.length / 30), 0), cv.skills.length + 2) < 40;

/**
 * Font size for a big title in a box `width` wide: the longest word fits on one line and the
 * whole title takes at most `maxLines` lines (estimated with bold capital letter widths).
 */
function fitTitle(text: string, width: number, max: number, maxLines: number) {
  const CH = 0.68; // average width of a bold capital, in em
  const words = text.split(/\s+/).filter(Boolean);
  const lines = (size: number) => {
    let n = 1;
    let used = 0;
    for (const w of words) {
      const len = w.length * CH * size;
      const need = used ? used + 0.3 * size + len : len;
      if (need > width && used) {
        n++;
        used = len;
      } else used = need;
    }
    return n;
  };
  let size = Math.min(max, width / (CH * longestWord(text)));
  while (size > 12 && lines(size) > maxLines) size -= 0.5;
  return size;
}

/**
 * Swiss Clean: small bold name and title at the top left, photo top right, capital headings,
 * two columns with generous space between sections.
 */
function SwissCleanPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.swissclean, props);
  const ah = aiHeadings(props, F.head);
  const heading = (text: string) =>
    ah ? <View style={{ marginTop: t.gap * 1.15, marginBottom: 4 }}>{ah(text, t.h - 0.5)}</View> : <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.h - 0.5, marginTop: t.gap * 1.15, marginBottom: 4, color: headColor(props), textAlign: headAl(props, "left") }}>{text.toUpperCase()}</Text>;
  const look: Look = { font: F.body, size: t.body, title: t.body + 0.3, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true };
  const left = cv.order.filter((k) => ["skills", "projects", "activities", "extras"].includes(k));
  const right = cv.order.filter((k) => ["experience", "education"].includes(k));
  const photo = wantsPhoto(props);
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 40, paddingHorizontal: 42 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 15 + 2 * t.k), letterSpacing: 0.3, color: nameColor(props), textAlign: nameAl(props, "left") }}>{profile.fullName.toUpperCase()}</Text>
        {cv.headline ? <Text style={{ fontSize: t.body + 0.5, marginTop: 2, color: accent, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
      </Placed>
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1, paddingRight: 24 }}>
          <InFlow p={props} what="name">
            <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: nameSize(props, 15 + 2 * t.k), letterSpacing: 0.3, color: nameColor(props), textAlign: nameAl(props, "left") }}>{profile.fullName.toUpperCase()}</Text>
            {cv.headline ? <Text style={{ fontSize: t.body + 0.5, marginTop: 2, color: accent, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
          </InFlow>
          {contactLines(props).length ? heading(labels.contact) : null}
          {contactLines(props).map((l) => (
            <Text key={l.text} style={{ fontSize: t.body, lineHeight: 1.45 }}>
              {contactNode(l, INK, 0)}
            </Text>
          ))}
          <SectionBody cv={cv} k="summary" labels={labels} heading={heading} look={look} />
        </View>
        {photo || qrLink(profile) ? (
          <View style={{ alignItems: "flex-end" }}>
            {photo ? <Photo src={profile.photo} w={118} h={157} /> : null}
            <QrBlock p={props} size={56} align="flex-end" style={{ marginTop: photo ? 10 : 0 }} />
          </View>
        ) : null}
      </View>
      {/* sections at their normal distance; free space stays at the end of the page */}
      <View style={{ height: 10 }} />
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: "42%", paddingRight: 24 }}>
          {spread(cv, left, (k) => <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ ...look, skillList: true }} />, 0)}
        </View>
        <View style={{ width: "58%" }}>
          {spread(cv, right, (k) => <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={look} />, 0)}
        </View>
      </View>
    </Page>
  );
}

/**
 * Accent Grid: big two-line name beside the photo, contact at the top right with a QR code to
 * the portfolio, small accent headings, accent dates and places above each entry, experience
 * in two columns.
 */
function AccentGridPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.accentgrid, props);
  const [first, rest] = splitName(profile.fullName);
  const nameCap = 190 / (0.62 * longestWord(profile.fullName));
  const nameSz = nameSize(props, Math.min(30 + 6 * t.k, nameCap), nameCap);
  const ah = aiHeadings(props, F.head);
  const heading = (text: string) =>
    ah ? (
      <View style={{ marginTop: t.gap * 1.3, marginBottom: t.gap * 0.55 }}>{ah(text, t.body + 0.5)}</View>
    ) : (
      <Text style={{ fontFamily: F.head, fontWeight: headW(props, 400), fontSize: t.meta + 0.5, color: headColor(props, accent), letterSpacing: 0.8, marginTop: t.gap * 1.3, marginBottom: t.gap * 0.55, textAlign: headAl(props, "left") }}>{text.toUpperCase()}</Text>
    );
  const look: Look = { font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, titleFont: F.head, metaTop: { color: accent, placeBelow: true } };
  // Skills, Languages, Certificates, Activities… in a two-column grid, balanced by height
  const blocks: { key: string; cv: Cv; k: SectionKey }[] = [];
  for (const k of cv.order.filter((x) => ["skills", "projects", "activities", "extras"].includes(x))) {
    if (k === "skills") {
      if (hasSection(cv, "skills")) blocks.push({ key: k, cv, k });
    } else for (const x of extrasOf(cv, k)) blocks.push({ key: x.id, cv: { ...cv, extras: [x] }, k });
  }
  const cols: (typeof blocks)[] = [[], []];
  const used = [0, 0];
  for (const b of blocks) {
    const i = used[0] <= used[1] ? 0 : 1;
    cols[i].push(b);
    used[i] += estLines(b.cv, b.k, 44, labels.extras);
  }
  const grid = blocks.length ? (
    <View wrap={Math.max(...used) > 40} style={{ flexDirection: "row" }}>
      {cols.map((col, i) => (
        <View key={i} style={{ width: "50%", paddingRight: i === 0 ? 14 : 0, paddingLeft: i === 1 ? 14 : 0 }}>
          {col.map((b) => (
            <SectionBody key={b.key} cv={b.cv} k={b.k} labels={labels} heading={heading} look={{ ...look, skillList: true }} />
          ))}
        </View>
      ))}
    </View>
  ) : null;
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 38, paddingHorizontal: 40 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={{ fontFamily: F.name, fontWeight: nameW(props, 500), fontSize: nameSz, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{first.toUpperCase()}</Text>
        {rest ? <Text style={{ fontFamily: F.name, fontWeight: nameW(props, 500), fontSize: nameSz, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{rest.toUpperCase()}</Text> : null}
        {cv.headline ? <Text style={{ fontSize: t.title, color: accent, marginTop: 6, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
      </Placed>
      {wantsPhoto(props) ? <Placed p={props} what="photo"><Photo src={profile.photo} w={102} h={136} /></Placed> : null}
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", alignItems: "stretch" }}>
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <InFlow p={props} what="name">
            <Text style={{ fontFamily: F.name, fontWeight: nameW(props, 500), fontSize: nameSz, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{first.toUpperCase()}</Text>
            {rest ? <Text style={{ fontFamily: F.name, fontWeight: nameW(props, 500), fontSize: nameSz, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{rest.toUpperCase()}</Text> : null}
            {cv.headline ? <Text style={{ fontSize: t.title, color: accent, marginTop: 6, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
          </InFlow>
        </View>
        {wantsPhoto(props) ? <InFlow p={props} what="photo"><Photo src={profile.photo} w={102} h={136} style={{ marginHorizontal: 18 }} /></InFlow> : null}
        <View style={{ width: 150, alignItems: "flex-end", justifyContent: "space-between" }}>
          <View style={{ alignItems: "flex-end" }}>
            {contactLines(props).map((l) => (
              <Text key={l.text} style={{ fontSize: t.meta + 0.3, lineHeight: 1.55, textAlign: "right" }}>
                {contactNode(l, INK, 0)}
              </Text>
            ))}
          </View>
          <QrBlock p={props} size={54} align="center" style={{ marginTop: 10 }} />
        </View>
      </View>
      <SectionBody cv={cv} k="summary" labels={labels} heading={heading} look={look} />
      {/* one full-width column: accent date, title, then organisation · place */}
      <SectionBody cv={cv} k="experience" labels={labels} heading={heading} look={look} />
      <SectionBody cv={cv} k="education" labels={labels} heading={heading} look={look} />
      {grid}
    </Page>
  );
}

/**
 * Bold Name: very large bold name over two lines, contact left-aligned beside it, the job title
 * and main skills in capitals below; a narrow left column (profile, education, skills) and a
 * wide right column (experience) with ruled headings.
 */
function BoldNamePage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.boldname, props);
  const [first, rest] = splitName(profile.fullName);
  const cap = 330 / (0.68 * longestWord(profile.fullName));
  const size = nameSize(props, Math.min(56 + 6 * t.k, cap), cap);
  const ah = aiHeadings(props, F.head);
  const heading = (text: string) => ah ? <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.45 }}>{ah(text, t.body + 0.5)}</View> : (
    <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.45, paddingBottom: 2, borderBottomWidth: 0.8, borderBottomColor: "#8f8f8f" }}>
      <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.body + 0.5, letterSpacing: 0.4, color: headColor(props), textAlign: headAl(props, "left") }}>{text.toUpperCase()}</Text>
    </View>
  );
  const left = cv.order.filter((k) => ["summary", "education", "skills", "extras"].includes(k));
  const right = cv.order.filter((k) => ["experience", "projects", "activities"].includes(k));
  // When the narrow left column runs much longer than the right one (it would spill onto page 2
  // while the right column still has room), small lists (Certificates, Languages…) move to the
  // end of the right column, smallest first, until the columns are about even.
  const moved: Extra[] = [];
  if (!isShortCv(cv)) {
    const lines = (c: Cv, ks: SectionKey[], cpl: number) => ks.reduce((a, k) => a + estLines(c, k, cpl, labels.extras), 0);
    const small = extrasOf(cv, "extras")
      .filter((x) => x.items.length <= SHORT_LIST)
      .sort((a, b) => a.items.join("").length - b.items.join("").length);
    for (const x of small) {
      const l = lines({ ...cv, extras: cv.extras.filter((e) => !moved.includes(e)) }, left, 30);
      const r = lines(cv, right, 66) + lines({ ...cv, extras: moved }, ["extras"], 66);
      if (l <= r + 4) break;
      moved.push(x);
    }
  }
  const leftCv = moved.length ? { ...cv, extras: cv.extras.filter((e) => !moved.includes(e)) } : cv;
  const top = cv.skills.slice(0, 4).map((s) => s.toUpperCase());
  const nameStyle = { fontFamily: F.name, fontWeight: nameW(props), fontSize: size, lineHeight: 0.92, letterSpacing: -size * 0.035, color: nameColor(props), textAlign: nameAl(props, "left") };
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 40, paddingHorizontal: 42 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={nameStyle}>{first.toUpperCase()}</Text>
        {rest ? <Text style={nameStyle}>{rest.toUpperCase()}</Text> : null}
      </Placed>
      {wantsPhoto(props) ? <Placed p={props} what="photo"><Photo src={profile.photo} w={51} h={68} /></Placed> : null}
      <RunningHead p={props} />
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <InFlow p={props} what="name">
            <Text style={nameStyle}>{first.toUpperCase()}</Text>
            {rest ? <Text style={nameStyle}>{rest.toUpperCase()}</Text> : null}
          </InFlow>
        </View>
        <View style={{ width: 150, paddingLeft: 12 }}>
          {wantsPhoto(props) ? <InFlow p={props} what="photo" style={{ alignSelf: "flex-start" }}><Photo src={profile.photo} w={51} h={68} style={{ marginBottom: 8 }} /></InFlow> : null}
          {contactLines(props).map((l) => (
            <Text key={l.text} style={{ fontSize: t.meta + 0.3, lineHeight: 1.5 }}>
              {contactNode(l, INK, 0)}
            </Text>
          ))}
          <QrBlock p={props} size={50} style={{ marginTop: 8 }} />
        </View>
      </View>
      <View style={{ marginTop: 10 }}>
        {cv.headline ? <Text style={{ fontSize: t.body, fontWeight: 700, color: accent, textAlign: nameAl(props, "left") }}>{cv.headline.toUpperCase()}</Text> : null}
        {top.length ? <Text style={{ fontSize: t.meta + 0.3, marginTop: 1, letterSpacing: 0.3 }}>{top.join("  •  ")}</Text> : null}
      </View>
      <View style={{ flexDirection: flip(props) ? "row-reverse" : "row", marginTop: 6 }}>
        <View style={flip(props) ? { width: "32%", paddingLeft: 18 } : { width: "32%", paddingRight: 18 }}>
          {left.map((k) => (
            <SectionBody key={k} cv={leftCv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body - 0.3, title: t.body, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, skillList: true }} />
          ))}
        </View>
        <View style={{ width: "68%" }}>
          {right.map((k) => (
            <SectionBody key={k} cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title - 0.3, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, inlineMeta: true }} />
          ))}
          {moved.length ? <SectionBody cv={{ ...cv, extras: moved }} k="extras" labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title - 0.3, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap }} /> : null}
        </View>
      </View>
    </Page>
  );
}

/**
 * Side Profile: small photo at the top left, big two-line name, title and city, the summary in
 * the left column and the contact at its bottom; the right column holds Skills and Languages
 * side by side, then Experience and Education with light grey dates above each entry.
 */
function SideProfilePage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, BODY_BASE.sideprofile, props);
  const [first, rest] = splitName(profile.fullName);
  const cap = 190 / (0.64 * longestWord(profile.fullName));
  const size = nameSize(props, Math.min(32 + 4 * t.k, cap), cap);
  const GREY = "#9a9a9a";
  // one space between all sections of the right column (entries carry their gap above them)
  const G = 18 + 6 * t.k;
  const ah = aiHeadings(props, F.head);
  const heading = (text: string) =>
    ah ? <View style={{ marginTop: G, marginBottom: 0 }}>{ah(text, t.body + 0.3)}</View> : <Text style={{ fontFamily: F.head, fontWeight: headW(props), fontSize: t.meta + 0.5, letterSpacing: 0.3, marginTop: G, marginBottom: 0, color: headColor(props), textAlign: headAl(props, "left") }}>{text.toUpperCase()}</Text>;
  // a list titled "Languages" / "Bahasa" sits beside the skills; the other lists stay below
  const langList = cv.extras.find((x) => (x.kind ?? "other") === "other" && /language|bahasa/i.test(x.title) && x.items.length);
  const rest2 = langList ? { ...cv, extras: cv.extras.filter((x) => x.id !== langList.id) } : cv;
  const half = Math.ceil(cv.skills.length / 2);
  const skillCols = langList ? [cv.skills] : cv.skills.length > 6 ? [cv.skills.slice(0, half), cv.skills.slice(half)] : [cv.skills];
  const small = (s: string) => (
    <Text key={s} style={{ fontSize: t.meta + 0.5, lineHeight: 1.5 }}>
      {s}
    </Text>
  );
  const look: Look = { font: F.body, size: t.body, title: t.body + 0.2, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, metaTop: { color: GREY, subColor: GREY }, gapTop: true };
  const main = rest2.order.filter((k) => !["summary", "skills"].includes(k));
  const contact = (
    <View>
      {contactLines(props).map((l) => (
        <Text key={l.text} style={{ fontSize: t.meta + 0.3, lineHeight: 1.55 }}>
          {contactNode(l, INK, 0)}
        </Text>
      ))}
    </View>
  );
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 44, paddingHorizontal: 44 })}>
      <AiShapes p={props} />
      <PlacedQr p={props} />
      <Placed p={props} what="name">
        <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: size, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{first.toUpperCase()}</Text>
        {rest ? <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: size, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{rest.toUpperCase()}</Text> : null}
        <View style={{ width: 26, height: 2.5, backgroundColor: accent, marginTop: 10 }} />
        {cv.headline ? <Text style={{ fontSize: t.body, marginTop: 10, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
      </Placed>
      {wantsPhoto(props) ? <Placed p={props} what="photo"><Photo src={profile.photo} w={60} h={80} /></Placed> : null}
      <RunningHead p={props} />
      <View style={{ flexDirection: flip(props) ? "row-reverse" : "row" }}>
        <View style={flip(props) ? { width: "40%", paddingLeft: 26 } : { width: "40%", paddingRight: 26 }}>
          {wantsPhoto(props) ? <InFlow p={props} what="photo" style={{ alignSelf: flip(props) ? "flex-end" : "flex-start" }}><Photo src={profile.photo} w={60} h={80} style={{ marginBottom: 22 }} /></InFlow> : null}
          <InFlow p={props} what="name">
            <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: size, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{first.toUpperCase()}</Text>
            {rest ? <Text style={{ fontFamily: F.name, fontWeight: nameW(props), fontSize: size, lineHeight: 1, letterSpacing: -0.6, color: nameColor(props), textAlign: nameAl(props, "left") }}>{rest.toUpperCase()}</Text> : null}
            <View style={{ width: 26, height: 2.5, backgroundColor: accent, marginTop: 10 }} />
            {cv.headline ? <Text style={{ fontSize: t.body, marginTop: 10, textAlign: nameAl(props, "left") }}>{cv.headline}</Text> : null}
          </InFlow>
          {profile.city ? <Text style={{ fontSize: t.body, color: GREY }}>{profile.city}</Text> : null}
          {cv.summary.trim() ? <BodyText style={{ fontSize: t.body, lineHeight: t.lh, marginTop: G }}>{cv.summary}</BodyText> : null}
          {/* contact right under the summary */}
          <View style={{ marginTop: G }}>{contact}</View>
          <QrBlock p={props} size={56} style={{ marginTop: 12 }} />
        </View>
        <View style={{ flex: 1 }}>
          {cv.skills.length > SKILL_GROUP_MIN ? (
            // many skills: full width, grouped by category (or two columns), Languages below
            <>
              <SectionBody cv={cv} k="skills" labels={labels} heading={(x) => <View style={{ marginTop: -G }}>{heading(x)}</View>} look={{ ...look, size: t.meta + 0.5, skillList: true }} />
              {langList ? (
                <View wrap={false}>
                  {heading(langList.title)}
                  <View style={{ height: 4 }} />
                  {langList.items.map(small)}
                </View>
              ) : null}
            </>
          ) : cv.skills.length || langList ? (
            <View style={{ flexDirection: "row", marginTop: -G }}>
              {cv.skills.length
                ? skillCols.map((col, i) => (
                    <View key={i} style={{ width: "50%", paddingRight: 10 }}>
                      {heading(i === 0 ? labels.skills : " ")}
                      <View style={{ height: 4 }} />
                      {col.map(small)}
                    </View>
                  ))
                : null}
              {langList ? (
                <View style={{ width: "50%" }}>
                  {heading(langList.title)}
                  <View style={{ height: 4 }} />
                  {langList.items.map(small)}
                </View>
              ) : null}
            </View>
          ) : null}
          {main.map((k, i) => (
            <SectionBody key={k} cv={rest2} k={k} labels={labels} heading={(x) => (i === 0 && !cv.skills.length && !langList ? <View style={{ marginTop: -G }}>{heading(x)}</View> : heading(x))} look={look} />
          ))}
        </View>
      </View>
    </Page>
  );
}

export const TEMPLATE_RENDERERS: Record<TemplateId, (p: CvDocumentProps) => React.ReactNode> = {
  classic: (p) => <AtsPage {...p} s={ATS.classic} />,
  modern: (p) => <AtsPage {...p} s={ATS.modern} />,
  professional: (p) => <ProfessionalPage {...p} />,
  compact: (p) => <AtsPage {...p} s={ATS.compact} />,
  grid: (p) => <GridPage {...p} />,
  sidebar: (p) => <SidebarPhotoPage {...p} />,
  highlight: (p) => <HighlightPage {...p} />,
  minimal: (p) => <MinimalPage {...p} />,
  swissclean: (p) => <SwissCleanPage {...p} />,
  accentgrid: (p) => <AccentGridPage {...p} />,
  boldname: (p) => <BoldNamePage {...p} />,
  sideprofile: (p) => <SideProfilePage {...p} />,
};

export type { TemplateId };
