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
import { Circle, Defs, Document, Image, Link, Page, RadialGradient, Stop, Svg, Text, View } from "@react-pdf/renderer";
import { Fragment } from "react";

import { type Cv, displayPhone, type Extra, type Profile, type SectionKey } from "@/lib/cv";
import type { CvFormat, TemplateId } from "@/lib/store";

import { type CvCustom, DENSITY, type FontPairId, type PaperId, SIZE_DELTA } from "@/lib/cv-style";
import { filledLinks, hrefOf, shortUrl, LINK_LABELS } from "@/lib/links";

import { ARIMO, CARLITO, DISPLAY_PDF, SANS, SERIF, TINOS } from "./fonts";

/** Section names, plus the contact labels the Professional template prints ("Phone:", "Email:"…). */
export type CvLabels = Record<SectionKey | "contact" | "birthDate", string> & Partial<Record<"phone" | "email" | "address", string>>;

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
};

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

export function CvDocument(props: CvDocumentProps) {
  const title = props.profile.fullName ? `CV ${props.profile.fullName}` : "CV";
  const render = TEMPLATE_RENDERERS[props.template] ?? TEMPLATE_RENDERERS.classic;
  return (
    <Document title={title} author={props.profile.fullName || undefined} subject="Curriculum Vitae" creator="iwantwork" producer="iwantwork">
      {render(props)}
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

/** Rough "short CV" test: short CVs must always fit one page. */
export const isShortCv = (cv: Cv) => amountOf(cv) < 1500;

/** Heading and body fonts of a creative template. Only Noto has an italic. */
type Fonts = { head: string[]; body: string[]; italic: boolean };
const PAIRS: Record<FontPairId, Fonts> = {
  display: { head: DISPLAY_PDF, body: SANS, italic: true },
  serif: { head: SERIF, body: SANS, italic: true },
  tinos: { head: TINOS, body: TINOS, italic: false },
  arimo: { head: ARIMO, body: ARIMO, italic: false },
  carlito: { head: CARLITO, body: CARLITO, italic: false },
};
const fontsOf = (p: CvDocumentProps): Fonts => PAIRS[p.custom?.font ?? "display"] ?? PAIRS.display;
const flip = (p: CvDocumentProps) => p.custom?.side === "right";

function BulletRow({ text, size, color = INK, font = SANS, indent = 0, lh = 1.4 }: { text: string; size: number; color?: string; font?: string[]; indent?: number; lh?: number }) {
  return (
    <View style={{ flexDirection: "row", marginTop: size * 0.25, marginLeft: indent }}>
      <Text style={{ width: size * 1.1, fontSize: size, color, fontFamily: font, lineHeight: lh }}>•</Text>
      <Text style={{ flex: 1, fontSize: size, lineHeight: lh, color, fontFamily: font, textAlign: "left" }}>{text}</Text>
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
  if (look.dateCol) {
    return (
      <View style={{ marginBottom: look.entryGap ?? look.gap / 2, flexDirection: "row", alignItems: "flex-start" }}>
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
    <View style={{ marginBottom: look.entryGap ?? look.gap / 2 }}>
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
function SectionBody(props: { cv: Cv; k: SectionKey; labels: CvLabels; heading: (text: string) => React.ReactNode; look: Look }) {
  const { cv, k, labels, look } = props;
  const font = look.font ?? SANS;
  const color = look.color ?? INK;
  const indent = look.indent ?? 0;
  const lh = look.lh ?? 1.35;
  const keep = (text: string, first: React.ReactNode, rest: React.ReactNode = null) => (
    <>
      <View wrap={false}>
        {props.heading(text)}
        {first}
      </View>
      {rest}
    </>
  );
  if (!hasSection(cv, k)) return null;
  switch (k) {
    case "summary":
      return keep(labels.summary, <Text style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, marginLeft: indent, color }}>{cv.summary}</Text>);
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
    case "skills":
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
          <Text style={{ fontSize: look.size, lineHeight: lh + 0.05, fontFamily: font, marginLeft: indent, color }}>{cv.skills.join("  ·  ")}</Text>
        ),
      );
    default: {
      const lists = extrasOf(cv, k);
      return (
        <>
          {lists.map((x, i) => (
            <Fragment key={x.id}>
              {keep(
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
  // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
  return <Image src={src} style={{ width: w, height: h, objectFit: "cover", borderRadius: radius, ...style }} />;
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
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 700, fontSize: s.name, textAlign: s.nameAlign, color: s.accentName ? accent : INK, lineHeight: 1.15 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: s.body + 1, textAlign: s.nameAlign, marginTop: 2, lineHeight: 1.25 }}>{cv.headline}</Text> : null}
          {lines.length ? <Text style={{ fontSize: s.body - 0.5, textAlign: s.nameAlign, color: "#333333", marginTop: 4, lineHeight: 1.3 }}>{lines.map((l) => l.text).join("  |  ")}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={62} h={78} style={{ marginLeft: 14 }} /> : null}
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

/** Editorial: giant name split over two lines on the left, big summary, experience on the right. */
function EditorialPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9.5, props);
  const [first, rest] = splitName(profile.fullName);
  const heading = (text: string) => (
    <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.meta + 0.5, letterSpacing: 1.6, color: accent, marginTop: t.gap, marginBottom: t.gap * 0.4 }}>
      {text.toUpperCase()}
    </Text>
  );
  const left = cv.order.filter((k) => ["skills", "education"].includes(k));
  const right = cv.order.filter((k) => !["summary", "skills", "education"].includes(k));
  const nameSize = 42 + 8 * t.k;
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, padding: 42, flexDirection: flip(props) ? "row-reverse" : "row" })}>
      <View style={flip(props) ? { width: "40%", paddingLeft: 24 } : { width: "40%", paddingRight: 24 }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={76} h={94} style={{ marginBottom: 20 }} /> : null}
        <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: nameSize, lineHeight: 0.95, letterSpacing: -nameSize * 0.035 }}>{first}</Text>
        {rest ? <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: nameSize, lineHeight: 0.95, letterSpacing: -nameSize * 0.035 }}>{rest}</Text> : null}
        {cv.headline ? <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: t.title + 1, color: accent, marginTop: 12 }}>{cv.headline}</Text> : null}
        {cv.summary.trim() ? (
          <Text style={{ fontFamily: F.head, fontSize: t.body + 2, lineHeight: 1.35, marginTop: t.gap, letterSpacing: -0.2 }}>{cv.summary}</Text>
        ) : null}
        {heading(labels.contact)}
        {contactLines(props).map((l) => (
          <Text key={l.text} style={{ fontSize: t.meta + 0.5, color: MUTED, lineHeight: 1.6 }}>
            {contactNode(l, MUTED, 0)}
          </Text>
        ))}
        {spread(cv, left, (k) => (
          <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body - 0.5, title: t.body, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, skillList: true }} />
        ))}
      </View>
      <View style={flip(props) ? { width: "60%", paddingRight: 24, borderRightWidth: 0.6, borderRightColor: LINE } : { width: "60%", paddingLeft: 24, borderLeftWidth: 0.6, borderLeftColor: LINE }}>
        {spread(cv, right, (k, i) => (
          <SectionBody
            cv={cv}
            k={k}
            labels={labels}
            heading={(x) => (i === 0 ? <View style={{ marginTop: -t.gap }}>{heading(x)}</View> : heading(x))}
            look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, titleFont: F.head }}
          />
        ))}
      </View>
    </Page>
  );
}

/** Poster: very large name across the top, small contact beside, two columns with a rule. */
function PosterPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9.5, props);
  const name = profile.fullName.trim();
  const size = Math.max(32, Math.min(72, 950 / Math.max(6, name.length)));
  const heading = (text: string) => (
    <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.h, marginTop: t.gap, marginBottom: t.gap * 0.35 }}>
      {text}
      <Text style={{ color: accent }}>.</Text>
    </Text>
  );
  const left = cv.order.filter((k) => ["summary", "experience", "extras"].includes(k));
  const right = cv.order.filter((k) => ["education", "skills", "projects", "activities"].includes(k));
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 36, paddingHorizontal: 38 })}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: size, lineHeight: 0.95, letterSpacing: -size * 0.04 }}>{name}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 12, paddingBottom: 12, borderBottomWidth: 2, borderBottomColor: INK }}>
        <View style={{ flex: 1 }}>
          {cv.headline ? <Text style={{ fontSize: t.title + 3, color: accent, fontFamily: F.head, fontWeight: 500 }}>{cv.headline}</Text> : null}
        </View>
        <View style={{ width: 210 }}>
          {contactLines(props).map((l) => (
            <Text key={l.text} style={{ fontSize: t.meta, color: MUTED, textAlign: "right", lineHeight: 1.5 }}>
              {contactNode(l, MUTED, 0)}
            </Text>
          ))}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={58} h={58} style={{ marginLeft: 14 }} /> : null}
      </View>
      <View style={{ flexDirection: flip(props) ? "row-reverse" : "row", flexGrow: 1 }}>
        <View style={flip(props) ? { width: "60%", paddingLeft: 18 } : { width: "60%", paddingRight: 18 }}>
          {spread(cv, left, (k) => (
            <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true }} />
          ))}
        </View>
        <View style={flip(props) ? { width: "40%", paddingRight: 18, borderRightWidth: 0.6, borderRightColor: INK } : { width: "40%", paddingLeft: 18, borderLeftWidth: 0.6, borderLeftColor: INK }}>
          {spread(cv, right, (k) => (
            <SectionBody
              cv={cv}
              k={k}
              labels={labels}
              heading={heading}
              look={{ font: F.body, size: t.body - 0.5, title: t.body, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, skillList: true }}
            />
          ))}
        </View>
      </View>
    </Page>
  );
}

/** Grid: thin accent grid lines, a big "Resume." title, square photo on the right. */
function GridPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9.5, props);
  const rule = tint(accent, 0.45);
  const L = 124;
  // The label sits in the left column but belongs to the heading block, so it always moves to
  // the next page together with its content.
  const label = (text: string) => (
    <View style={{ position: "absolute", left: -(L + 14), top: 0, width: L - 10 }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title, color: accent }}>{text}</Text>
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
      <View style={{ flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: rule, paddingBottom: 16 + 8 * t.k }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 50 + 10 * t.k, letterSpacing: -1.8, lineHeight: 1 }}>
            Resume<Text style={{ color: accent }}>.</Text>
          </Text>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 19 + 3 * t.k, marginTop: 10 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: t.title, color: MUTED, marginTop: 3 }}>{cv.headline}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={96} h={96} style={{ borderWidth: 0.6, borderColor: rule }} /> : null}
      </View>
      <View style={{ flexDirection: "row", paddingVertical: 10 }}>
        <View style={{ width: L }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title, color: accent }}>{labels.contact}</Text>
        </View>
        <View style={{ flex: 1, paddingLeft: 14, borderLeftWidth: 0.6, borderLeftColor: rule }}>
          <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, color: MUTED, lineHeight: 1.6 }} />
        </View>
      </View>
      {spread(cv, cv.order, row, 26)}
    </Page>
  );
}

/** Sidebar with photo: full-width photo on a dark sidebar, name in the sidebar, content right. */
function SidebarPhotoPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9.5, props);
  const dark = shade(accent, 0.74);
  const soft = tint(accent, 0.6);
  const W = 196;
  const sideHeading = (text: string) => (
    <View style={{ marginTop: t.gap, marginBottom: 6 }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.meta, color: soft, letterSpacing: 1.6 }}>{text.toUpperCase()}</Text>
      <View style={{ width: 18, height: 1.5, backgroundColor: accent, marginTop: 4 }} />
    </View>
  );
  const mainHeading = (text: string) => (
    <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.45, flexDirection: "row", alignItems: "center" }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.h, letterSpacing: -0.2 }}>{text}</Text>
      <View style={{ flex: 1, height: 0.6, backgroundColor: LINE, marginLeft: 10 }} />
    </View>
  );
  const side = cv.order.filter((k) => ["skills", "education"].includes(k));
  const main = cv.order.filter((k) => !["skills", "education"].includes(k));
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, flexDirection: flip(props) ? "row-reverse" : "row", paddingBottom: 32 })}>
      <View fixed style={{ position: "absolute", top: 0, bottom: 0, width: W, backgroundColor: dark, ...(flip(props) ? { right: 0 } : { left: 0 }) }} />
      <View style={{ width: W }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={W} h={220} /> : <View style={{ height: 30 }} />}
        <View style={{ paddingHorizontal: 22, paddingTop: 22, flexGrow: 1 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 22 + 4 * t.k, color: "#ffffff", lineHeight: 1.05, letterSpacing: -0.5 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: t.body, color: soft, marginTop: 8, lineHeight: 1.3 }}>{cv.headline}</Text> : null}
          {sideHeading(labels.contact)}
          {contactLines(props).map((l) => (
            <Text key={l.text} style={{ fontSize: t.meta + 0.3, color: "#e9edf3", lineHeight: 1.6 }}>
              {contactNode(l, "#e9edf3", 0)}
            </Text>
          ))}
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
      <View style={{ flex: 1, paddingTop: 34, paddingHorizontal: 30 }}>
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
  const t = typo(cv, 9.8, props);
  const centred = props.custom?.nameAlign === "center";
  const heading = (text: string) => (
    <View style={{ marginTop: t.gap, marginBottom: t.gap * 0.4, flexDirection: "row", alignItems: "center" }}>
      <View style={{ width: 8, height: 8, backgroundColor: accent, marginRight: 8 }} />
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.h }}>{text}</Text>
    </View>
  );
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 46, paddingLeft: 50, paddingRight: 70 })}>
      <View style={{ position: "absolute", top: 130, right: -12, transform: "rotate(90deg)" }}>
        <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 12, letterSpacing: 6, color: tint(accent, 0.35) }}>RESUME</Text>
      </View>
      <View style={{ flexDirection: centred ? "column" : "row", alignItems: "center" }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={64} h={64} radius={32} style={centred ? { marginBottom: 12 } : { marginRight: 18 }} /> : null}
        <View style={centred ? { alignItems: "center" } : { flex: 1 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 32 + 6 * t.k, letterSpacing: -1, lineHeight: 1.05, textAlign: centred ? "center" : "left" }}>{profile.fullName}</Text>
          {cv.headline ? (
            <View style={{ flexDirection: "row", marginTop: 8 }}>
              <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title + 1.5, color: "#ffffff", backgroundColor: accent, paddingVertical: 4, paddingHorizontal: 10 }}>
                {cv.headline}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {contactLines(props).length ? <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, color: MUTED, marginTop: 14, lineHeight: 1.5, textAlign: centred ? "center" : "left" }} /> : null}
      <View style={{ height: 1.5, backgroundColor: INK, marginTop: 12 }} />
      {spread(cv, cv.order, (k) => (
        <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap }} />
      ))}
    </Page>
  );
}

/** Soft: gentle gradient circle behind the name, oval photo, italic accent section titles. */
function SoftPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9.8, props);
  const centred = props.custom?.nameAlign === "center";
  const heading = (text: string) => (
    <Text style={{ fontStyle: F.italic ? "italic" : "normal", fontSize: t.h + 1, color: accent, marginTop: t.gap * 0.8, marginBottom: t.gap * 0.3, letterSpacing: -0.2 }}>{text}</Text>
  );
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, paddingVertical: 42, paddingHorizontal: 56 })}>
      <Svg style={{ position: "absolute", top: -100, left: -90 }} width={360} height={360} viewBox="0 0 360 360">
        <Defs>
          <RadialGradient id="soft" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={tint(accent, 0.5)} stopOpacity={0.9} />
            <Stop offset="100%" stopColor={tint(accent, 0.9)} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={180} cy={180} r={180} fill="url(#soft)" />
      </Svg>
      <View style={{ flexDirection: centred ? "column-reverse" : "row", alignItems: "center" }}>
        <View style={centred ? { paddingTop: 12, alignItems: "center" } : { flex: 1, paddingTop: 12 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: 32 + 6 * t.k, letterSpacing: -0.8, textAlign: centred ? "center" : "left" }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontFamily: F.head, fontSize: t.title + 2, marginTop: 4, color: "#3a3a3a", textAlign: centred ? "center" : "left" }}>{cv.headline}</Text> : null}
          {contactLines(props).length ? <ContactRow items={contactLines(props)} sep="  ·  " style={{ fontSize: t.meta + 0.5, color: MUTED, marginTop: 12, lineHeight: 1.55, textAlign: centred ? "center" : "left" }} /> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={76} h={100} radius={38} style={centred ? {} : { marginLeft: 18 }} /> : null}
      </View>
      <View style={{ height: 4 + 6 * t.k }} />
      {spread(cv, cv.order, (k) => (
        <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap }} />
      ))}
    </Page>
  );
}

/** Three columns: photo top right, big name, content in three columns. */
function ThreeColumnPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9, props);
  const heading = (text: string) => (
    <View style={{ marginTop: t.gap * 0.85, marginBottom: t.gap * 0.35, paddingBottom: 4, borderBottomWidth: 1.2, borderBottomColor: INK }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title + 1, color: INK }}>{text}</Text>
    </View>
  );
  const col1 = cv.order.filter((k) => ["summary", "skills"].includes(k));
  const col2 = cv.order.filter((k) => ["experience"].includes(k));
  const col3 = cv.order.filter((k) => ["education", "projects", "activities", "extras"].includes(k));
  const col = (keys: SectionKey[]) =>
    spread(cv, keys, (k) => (
      <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, skillList: k === "skills" }} />
    ));
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, padding: 36 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: 36 + 8 * t.k, letterSpacing: -1.2, lineHeight: 1 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: t.title + 2, color: accent, marginTop: 8 }}>{cv.headline}</Text> : null}
          {contactLines(props).length ? <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, color: MUTED, marginTop: 10, lineHeight: 1.5 }} /> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={76} h={94} style={{ marginLeft: 18 }} /> : null}
      </View>
      <View style={{ flexDirection: "row", flexGrow: 1 }}>
        <View style={{ width: "28%", paddingRight: 11 }}>{col(col1)}</View>
        <View style={{ width: "42%", paddingHorizontal: 11 }}>{col(col2)}</View>
        <View style={{ width: "30%", paddingLeft: 11 }}>{col(col3)}</View>
      </View>
    </Page>
  );
}

/** Centre: first name left, last name right, contact centred, three symmetric columns. */
function CenterPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const F = fontsOf(props);
  const t = typo(cv, 9, props);
  const [first, rest] = splitName(profile.fullName);
  const heading = (text: string) => (
    <View style={{ marginTop: t.gap * 0.85, marginBottom: t.gap * 0.4, alignItems: "center" }}>
      <Text style={{ fontFamily: F.head, fontWeight: 700, fontSize: t.title, letterSpacing: 1.4, textAlign: "center", color: accent }}>{text.toUpperCase()}</Text>
      <View style={{ width: 20, height: 1.2, backgroundColor: accent, marginTop: 4 }} />
    </View>
  );
  const colA = cv.order.filter((k) => ["experience"].includes(k));
  const colB = cv.order.filter((k) => ["summary", "skills", "education"].includes(k));
  const colC = cv.order.filter((k) => ["projects", "activities", "extras"].includes(k));
  const col = (keys: SectionKey[]) =>
    spread(cv, keys, (k) => (
      <SectionBody cv={cv} k={k} labels={labels} heading={heading} look={{ font: F.body, size: t.body, title: t.title, meta: t.meta, lh: t.lh, gap: t.gap, entryGap: t.entryGap, stacked: true, skillList: k === "skills" }} />
    ));
  const nameSize = 34 + 8 * t.k;
  return (
    <Page size={sizeOf(props)} style={pageStyle({ fontFamily: F.body, padding: 38 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <Text style={{ flex: 1, fontFamily: F.head, fontWeight: 700, fontSize: nameSize, letterSpacing: -1.2 }}>{first}</Text>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={62} h={62} radius={31} style={{ marginHorizontal: 14 }} /> : null}
        <Text style={{ flex: 1, fontFamily: F.head, fontWeight: 700, fontSize: nameSize, letterSpacing: -1.2, textAlign: "right" }}>{rest}</Text>
      </View>
      {cv.headline ? <Text style={{ fontFamily: F.head, fontWeight: 500, fontSize: t.title + 2, textAlign: "center", color: accent, marginTop: 10 }}>{cv.headline}</Text> : null}
      {contactLines(props).length ? <ContactRow items={contactLines(props)} sep="   ·   " style={{ fontSize: t.meta + 0.5, textAlign: "center", color: MUTED, marginTop: 6 }} /> : null}
      <View style={{ height: 1.2, backgroundColor: INK, marginTop: 14 }} />
      <View style={{ flexDirection: "row", flexGrow: 1 }}>
        <View style={{ width: "36%", paddingRight: 13 }}>{col(colA)}</View>
        <View style={{ width: "32%", paddingHorizontal: 13, borderLeftWidth: 0.6, borderRightWidth: 0.6, borderColor: LINE }}>{col(colB)}</View>
        <View style={{ width: "32%", paddingLeft: 13 }}>{col(colC)}</View>
      </View>
    </Page>
  );
}

/* ------------------------------ registry ------------------------------ */

export const TEMPLATE_RENDERERS: Record<TemplateId, (p: CvDocumentProps) => React.ReactNode> = {
  classic: (p) => <AtsPage {...p} s={ATS.classic} />,
  modern: (p) => <AtsPage {...p} s={ATS.modern} />,
  professional: (p) => <ProfessionalPage {...p} />,
  compact: (p) => <AtsPage {...p} s={ATS.compact} />,
  editorial: (p) => <EditorialPage {...p} />,
  poster: (p) => <PosterPage {...p} />,
  grid: (p) => <GridPage {...p} />,
  sidebar: (p) => <SidebarPhotoPage {...p} />,
  highlight: (p) => <HighlightPage {...p} />,
  soft: (p) => <SoftPage {...p} />,
  threecol: (p) => <ThreeColumnPage {...p} />,
  center: (p) => <CenterPage {...p} />,
};

export type { TemplateId };
