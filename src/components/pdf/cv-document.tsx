/**
 * The CV as a real-text PDF (react-pdf). Used for both the live preview and the download,
 * so what the user sees is exactly what they get. Text is always real text (selectable),
 * fonts are Noto (Unicode: Vietnamese, Thai) plus the display font for names/headings,
 * words are never hyphenated, ligatures are off, text is left-aligned.
 * Skills are always plain text: no bars, dots or percentages.
 */
import { Fragment } from "react";
import { Circle, Defs, Document, Image, Page, RadialGradient, Stop, Svg, Text, View } from "@react-pdf/renderer";

import type { Cv, Extra, Profile, SectionKey } from "@/lib/cv";
import type { CvFormat, TemplateId } from "@/lib/store";

import { DISPLAY_PDF, SANS } from "./fonts";

export type CvLabels = Record<SectionKey | "contact" | "birthDate", string>;

export type CvDocumentProps = {
  cv: Cv;
  profile: Profile;
  template: TemplateId;
  format: CvFormat;
  labels: CvLabels;
  /** Accent colour for creative templates (hex). */
  accent?: string;
  /** Show the photo (if any). Personal data (birth date, address) still follows `format`. */
  showPhoto?: boolean;
};

export const INK = "#151515";
export const MUTED = "#5a5a5a";
const LINE = "#cfcfcf";
const DEFAULT_ACCENT = "#1f5fbf";

/**
 * No ligatures: with "fi"/"ffl" drawn as one glyph, some readers (and ATS parsers) copy
 * "fitur" as "ftur". Inherited by every Text on the page.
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

export function contactParts(profile: Profile, format: CvFormat) {
  const place = format === "id" ? profile.address || profile.city : profile.city;
  return [profile.email, profile.phone, place].map((s) => s.trim()).filter(Boolean);
}

export const wantsPhoto = (p: CvDocumentProps) => (p.showPhoto ?? p.format === "id") && !!p.profile.photo;
export const birthLine = (p: CvDocumentProps) =>
  p.format === "id" && p.profile.birthDate ? `${p.labels.birthDate}: ${p.profile.birthDate}` : "";
const contactLines = (p: CvDocumentProps) => [...contactParts(p.profile, p.format), birthLine(p)].filter(Boolean);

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

function BulletRow({ text, size, color = INK, font = SANS, indent = 0 }: { text: string; size: number; color?: string; font?: string[]; indent?: number }) {
  return (
    <View style={{ flexDirection: "row", marginTop: 2, marginLeft: indent }}>
      <Text style={{ width: 10, fontSize: size, color, fontFamily: font }}>•</Text>
      <Text style={{ flex: 1, fontSize: size, lineHeight: 1.4, color, fontFamily: font, textAlign: "left" }}>{text}</Text>
    </View>
  );
}

export function Bullets({ items, size, color = INK, font = SANS, indent = 0 }: { items: string[]; size: number; color?: string; font?: string[]; indent?: number }) {
  return (
    <View>
      {items.map((b, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 2, marginLeft: indent }}>
          <Text style={{ width: 10, fontSize: size, color, fontFamily: font }}>•</Text>
          <Text style={{ flex: 1, fontSize: size, lineHeight: 1.4, color, fontFamily: font, textAlign: "left" }}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

export function EntryHead(props: { title: string; sub: string; period: string; size: number; color?: string; mutedColor?: string; font?: string[]; stacked?: boolean }) {
  const color = props.color ?? INK;
  const font = props.font ?? SANS;
  if (props.stacked) {
    return (
      <View wrap={false}>
        <Text style={{ fontSize: props.size + 0.5, color, fontFamily: font, fontWeight: 700 }}>{props.title}</Text>
        {props.sub || props.period ? (
          <Text style={{ fontSize: props.size - 0.5, color: props.mutedColor ?? (color === INK ? MUTED : color), fontFamily: font, marginTop: 1 }}>
            {[props.sub, props.period].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }} wrap={false}>
      <Text style={{ flex: 1, fontSize: props.size + 0.5, color, fontFamily: font }}>
        <Text style={{ fontWeight: 700 }}>{props.title}</Text>
        {props.sub ? <Text>{`${props.title ? " — " : ""}${props.sub}`}</Text> : null}
      </Text>
      {props.period ? <Text style={{ fontSize: props.size - 0.5, color: props.mutedColor ?? MUTED, marginLeft: 8, fontFamily: font }}>{props.period}</Text> : null}
    </View>
  );
}

type EntryData = { title: string; sub: string; period: string; items: string[]; id: string };

/**
 * The body of one section. Each template passes its own heading (and optionally its own entry
 * look). Keeps every template's content identical; only the look differs.
 */
export function SectionBody(props: {
  cv: Cv;
  k: SectionKey;
  size: number;
  font?: string[];
  heading: (text: string) => React.ReactNode;
  labels: CvLabels;
  gap: number;
  entry?: (e: EntryData) => React.ReactNode;
  /** Left indent for paragraphs, skills and lists (e.g. the date gutter). */
  indent?: number;
  /** Entry head with organisation/date on a second line (narrow columns). */
  stacked?: boolean;
  /** Skills one per line instead of "a · b · c". */
  skillList?: boolean;
  color?: string;
}) {
  const { cv, k, size, labels, gap } = props;
  const font = props.font ?? SANS;
  const indent = props.indent ?? 0;
  const color = props.color ?? INK;
  const entry =
    props.entry ??
    ((e: EntryData) => (
      <View key={e.id} style={{ marginBottom: gap / 2 }}>
        <EntryHead title={e.title} sub={e.sub} period={e.period} size={size} font={font} stacked={props.stacked} color={color} />
        <Bullets items={e.items} size={size} font={font} color={color} />
      </View>
    ));
  // A heading never sits alone at the bottom of a page: it is kept together with the first item.
  // Flat on purpose (fragments, no wrapper View): react-pdf loses or squeezes nested content
  // when an unbreakable block is pushed to the next page.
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
      return keep(labels.summary, <Text style={{ fontSize: size, lineHeight: 1.45, textAlign: "left", fontFamily: font, marginLeft: indent, color }}>{cv.summary}</Text>);
    case "experience": {
      const list = cv.experiences.map((e) => entry({ id: e.id, title: e.role, sub: [e.organization, e.location].filter(Boolean).join(", "), period: e.period, items: e.bullets }));
      return keep(labels.experience, list[0], list.slice(1));
    }
    case "education": {
      const list = cv.education.map((e) => entry({ id: e.id, title: e.degree, sub: e.school, period: e.period, items: e.details }));
      return keep(labels.education, list[0], list.slice(1));
    }
    case "skills":
      return keep(
        labels.skills,
        props.skillList ? (
          <View style={{ marginLeft: indent }}>
            {cv.skills.map((s) => (
              <Text key={s} style={{ fontSize: size, lineHeight: 1.5, fontFamily: font, color }}>
                {s}
              </Text>
            ))}
          </View>
        ) : (
          <Text style={{ fontSize: size, lineHeight: 1.45, fontFamily: font, marginLeft: indent, color }}>{cv.skills.join("  ·  ")}</Text>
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
                <BulletRow text={x.items[0]} size={size} font={font} color={color} indent={indent} />,
                x.items.slice(1).map((b, j) => <BulletRow key={j} text={b} size={size} font={font} color={color} indent={indent} />),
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

/* ============================== ATS-FRIENDLY ============================== */
/* One column, straight reading order, no tables or side columns.            */

type Theme = { base: number; margin: number; nameSize: number; center: boolean; gap: number };
const THEMES: Record<"classic" | "compact", Theme> = {
  classic: { base: 10, margin: 44, nameSize: 20, center: true, gap: 12 },
  compact: { base: 9, margin: 30, nameSize: 16, center: false, gap: 7 },
};

/** Klasik and Ringkas: tried-and-true single column with ruled headings. */
function SingleColumnPage(props: CvDocumentProps & { theme: Theme }) {
  const { cv, profile, labels, theme: th } = props;
  const align = th.center ? "center" : "left";
  const lines = contactLines(props);
  const heading = (text: string) => (
    <View style={{ marginTop: th.gap, marginBottom: 4, paddingBottom: 2, borderBottomWidth: 0.8, borderBottomColor: "#999999" }} wrap={false}>
      <Text style={{ fontWeight: 700, fontSize: th.base + 0.5, letterSpacing: 0.8 }}>{text.toUpperCase()}</Text>
    </View>
  );
  return (
    <Page size="A4" style={pageStyle({ padding: th.margin, fontSize: th.base })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 700, fontSize: th.nameSize, textAlign: align }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: th.base + 2, textAlign: align, marginTop: 3 }}>{cv.headline}</Text> : null}
          {lines.length ? <Text style={{ fontSize: th.base - 0.5, textAlign: align, color: MUTED, marginTop: 5 }}>{lines.join("  |  ")}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={60} h={75} radius={2} style={{ marginLeft: 12 }} /> : null}
      </View>
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={th.base} heading={heading} labels={labels} gap={th.gap} />
      ))}
    </Page>
  );
}

/** Swiss: big name flush left, section titles with a thin rule running to the right. */
function SwissPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const lines = contactLines(props);
  const heading = (text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 7 }} wrap={false}>
      <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 12.5 }}>{text}</Text>
      <View style={{ flex: 1, height: 0.6, backgroundColor: INK, marginLeft: 10 }} />
    </View>
  );
  return (
    <Page size="A4" style={pageStyle({ paddingVertical: 46, paddingHorizontal: 50 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 38, lineHeight: 1.02, letterSpacing: -1.2 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 12.5, color: MUTED, marginTop: 6 }}>{cv.headline}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={64} h={80} style={{ marginLeft: 16 }} /> : null}
      </View>
      {lines.length ? <Text style={{ fontSize: 9, color: MUTED, marginTop: 10 }}>{lines.join("   ·   ")}</Text> : null}
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={10} heading={heading} labels={labels} gap={12} />
      ))}
    </Page>
  );
}

/** Date gutter: dates in a narrow left column, content on the right; one reading flow. */
function GutterPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const lines = contactLines(props);
  const G = 92;
  const heading = (text: string) => (
    <View style={{ marginTop: 16, marginBottom: 6, flexDirection: "row" }} wrap={false}>
      <View style={{ width: G }} />
      <Text style={{ flex: 1, fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 11, letterSpacing: 0.4, borderBottomWidth: 0.6, borderBottomColor: LINE, paddingBottom: 3 }}>
        {text.toUpperCase()}
      </Text>
    </View>
  );
  const entry = (e: EntryData) => (
    <View key={e.id} style={{ flexDirection: "row", marginBottom: 7 }}>
      <Text style={{ width: G, fontSize: 8.5, color: MUTED, paddingRight: 12, paddingTop: 1.5 }}>{e.period}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 10.5 }}>
          <Text style={{ fontWeight: 700 }}>{e.title}</Text>
          {e.sub ? <Text>{`, ${e.sub}`}</Text> : null}
        </Text>
        <Bullets items={e.items} size={9.5} />
      </View>
    </View>
  );
  return (
    <Page size="A4" style={pageStyle({ paddingVertical: 44, paddingHorizontal: 44 })}>
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: G }}>{wantsPhoto(props) ? <Photo src={profile.photo} w={70} h={84} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 28, letterSpacing: -0.6 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 12, marginTop: 4 }}>{cv.headline}</Text> : null}
          {lines.map((l) => (
            <Text key={l} style={{ fontSize: 9, color: MUTED, marginTop: 2 }}>
              {l}
            </Text>
          ))}
        </View>
      </View>
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={9.5} heading={heading} labels={labels} gap={12} entry={entry} indent={G} />
      ))}
    </Page>
  );
}

/* ================================ CREATIVE ================================ */

/** Editorial: giant name split over two lines on the left, big summary, experience on the right. */
function EditorialPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const [first, rest] = splitName(profile.fullName);
  const heading = (text: string) => (
    <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 9, letterSpacing: 1.4, color: accent, marginTop: 16, marginBottom: 6 }} wrap={false}>
      {text.toUpperCase()}
    </Text>
  );
  const leftKeys = cv.order.filter((k) => ["skills", "education"].includes(k));
  const rightKeys = cv.order.filter((k) => !["summary", "skills", "education"].includes(k));
  return (
    <Page size="A4" style={pageStyle({ padding: 40, flexDirection: "row" })}>
      <View style={{ width: "40%", paddingRight: 22 }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={70} h={86} style={{ marginBottom: 16 }} /> : null}
        <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 40, lineHeight: 0.98, letterSpacing: -1.4 }}>{first}</Text>
        {rest ? <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 40, lineHeight: 0.98, letterSpacing: -1.4 }}>{rest}</Text> : null}
        {cv.headline ? <Text style={{ fontSize: 11, color: accent, marginTop: 10 }}>{cv.headline}</Text> : null}
        {cv.summary.trim() ? <Text style={{ fontFamily: DISPLAY_PDF, fontSize: 12.5, lineHeight: 1.35, marginTop: 18 }}>{cv.summary}</Text> : null}
        {heading(labels.contact)}
        {contactLines(props).map((l) => (
          <Text key={l} style={{ fontSize: 8.5, color: MUTED, lineHeight: 1.5 }}>
            {l}
          </Text>
        ))}
        {leftKeys.map((k) => (
          <SectionBody key={k} cv={cv} k={k} size={9} heading={heading} labels={labels} gap={10} stacked skillList />
        ))}
      </View>
      <View style={{ width: "60%", paddingLeft: 22, borderLeftWidth: 0.6, borderLeftColor: LINE }}>
        {rightKeys.map((k, i) => (
          <SectionBody key={k} cv={cv} k={k} size={9.5} heading={(t) => (i === 0 ? <View style={{ marginTop: -16 }}>{heading(t)}</View> : heading(t))} labels={labels} gap={12} stacked />
        ))}
      </View>
    </Page>
  );
}

/** Poster: very large name across the top, small contact beside, two columns with a rule. */
function PosterPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const name = profile.fullName.trim();
  const size = Math.max(30, Math.min(66, 900 / Math.max(6, name.length)));
  const heading = (text: string) => (
    <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 11, marginTop: 14, marginBottom: 5 }} wrap={false}>
      {text}
      <Text style={{ color: accent }}>.</Text>
    </Text>
  );
  const left = cv.order.filter((k) => ["summary", "experience", "extras"].includes(k));
  const right = cv.order.filter((k) => ["education", "skills", "projects", "activities"].includes(k));
  return (
    <Page size="A4" style={pageStyle({ paddingVertical: 34, paddingHorizontal: 36 })}>
      <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: size, lineHeight: 0.95, letterSpacing: -size * 0.04 }}>{name}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 10, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: INK }}>
        <View style={{ flex: 1 }}>
          {cv.headline ? <Text style={{ fontSize: 13, color: accent, fontFamily: DISPLAY_PDF, fontWeight: 500 }}>{cv.headline}</Text> : null}
        </View>
        <View style={{ width: 200 }}>
          {contactLines(props).map((l) => (
            <Text key={l} style={{ fontSize: 8, color: MUTED, textAlign: "right", lineHeight: 1.45 }}>
              {l}
            </Text>
          ))}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={54} h={54} style={{ marginLeft: 12 }} /> : null}
      </View>
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: "60%", paddingRight: 16 }}>
          {left.map((k) => (
            <SectionBody key={k} cv={cv} k={k} size={9.5} heading={heading} labels={labels} gap={10} stacked />
          ))}
        </View>
        <View style={{ width: "40%", paddingLeft: 16, borderLeftWidth: 0.6, borderLeftColor: INK }}>
          {right.map((k) => (
            <SectionBody key={k} cv={cv} k={k} size={9} heading={heading} labels={labels} gap={9} stacked skillList />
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
  const rule = tint(accent, 0.45);
  const L = 120;
  const row = (k: SectionKey) => {
    if (!hasSection(cv, k)) return null;
    return (
      <View key={k} style={{ flexDirection: "row", borderTopWidth: 0.6, borderTopColor: rule, paddingTop: 10, marginBottom: 6 }}>
        <View style={{ width: L, paddingRight: 10 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 10.5, color: accent }}>
            {k === "extras" ? extrasOf(cv, k)[0]?.title : labels[k]}
          </Text>
        </View>
        <View style={{ flex: 1, paddingLeft: 12, borderLeftWidth: 0.6, borderLeftColor: rule }}>
          <SectionBody cv={cv} k={k} size={9.5} heading={() => null} labels={labels} gap={10} />
        </View>
      </View>
    );
  };
  return (
    <Page size="A4" style={pageStyle({ padding: 36 })}>
      <View style={{ flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: rule, paddingBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 46, letterSpacing: -1.6, lineHeight: 1 }}>
            Resume<Text style={{ color: accent }}>.</Text>
          </Text>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 18, marginTop: 8 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 10.5, color: MUTED, marginTop: 3 }}>{cv.headline}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={92} h={92} style={{ borderWidth: 0.6, borderColor: rule }} /> : null}
      </View>
      <View style={{ flexDirection: "row", paddingVertical: 8 }}>
        <View style={{ width: L }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 10.5, color: accent }}>{labels.contact}</Text>
        </View>
        <View style={{ flex: 1, paddingLeft: 12, borderLeftWidth: 0.6, borderLeftColor: rule }}>
          <Text style={{ fontSize: 9, color: MUTED, lineHeight: 1.5 }}>{contactLines(props).join("   ·   ")}</Text>
        </View>
      </View>
      {cv.order.map(row)}
    </Page>
  );
}

/** Sidebar with photo: full-width photo on a dark sidebar, name in the sidebar, content right. */
function SidebarPhotoPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const dark = shade(accent, 0.72);
  const W = 190;
  const sideHeading = (text: string) => (
    <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 9, color: tint(accent, 0.55), letterSpacing: 1.2, marginTop: 16, marginBottom: 5 }}>
      {text.toUpperCase()}
    </Text>
  );
  const mainHeading = (text: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, marginBottom: 6 }} wrap={false}>
      <View style={{ width: 16, height: 2, backgroundColor: accent, marginRight: 7 }} />
      <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 12 }}>{text}</Text>
    </View>
  );
  const side = cv.order.filter((k) => ["skills", "education"].includes(k));
  const main = cv.order.filter((k) => !["skills", "education"].includes(k));
  return (
    <Page size="A4" style={pageStyle({ flexDirection: "row", paddingBottom: 30 })}>
      <View fixed style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: W, backgroundColor: dark }} />
      <View style={{ width: W }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={W} h={210} /> : <View style={{ height: 24 }} />}
        <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 20, color: "#ffffff", lineHeight: 1.1 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 9.5, color: tint(accent, 0.55), marginTop: 5 }}>{cv.headline}</Text> : null}
          {sideHeading(labels.contact)}
          {contactLines(props).map((l) => (
            <Text key={l} style={{ fontSize: 8.5, color: "#ffffff", lineHeight: 1.5 }}>
              {l}
            </Text>
          ))}
          {side.map((k) => (
            <SectionBody key={k} cv={cv} k={k} size={8.5} heading={sideHeading} labels={labels} gap={8} stacked skillList color="#ffffff" />
          ))}
        </View>
      </View>
      <View style={{ flex: 1, paddingTop: 26, paddingHorizontal: 28 }}>
        {main.map((k, i) => (
          <SectionBody key={k} cv={cv} k={k} size={9.5} heading={(t) => (i === 0 ? <View style={{ marginTop: -16 }}>{mainHeading(t)}</View> : mainHeading(t))} labels={labels} gap={11} stacked />
        ))}
      </View>
    </Page>
  );
}

/** Highlight: accent ribbon behind the job title, small photo, vertical "RESUME" label. */
function HighlightPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const heading = (text: string) => (
    <View style={{ marginTop: 16, marginBottom: 6 }} wrap={false}>
      <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 12.5 }}>
        {text}
        <Text style={{ color: accent }}> /</Text>
      </Text>
    </View>
  );
  return (
    <Page size="A4" style={pageStyle({ paddingVertical: 42, paddingLeft: 46, paddingRight: 64 })}>
      <View style={{ position: "absolute", top: 120, right: -14, transform: "rotate(90deg)" }}>
        <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 12, letterSpacing: 6, color: tint(accent, 0.35) }}>RESUME</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={58} h={58} radius={29} style={{ marginRight: 16 }} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 30, letterSpacing: -0.8, lineHeight: 1.05 }}>{profile.fullName}</Text>
          {cv.headline ? (
            <View style={{ flexDirection: "row", marginTop: 6 }}>
              <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 12, color: "#ffffff", backgroundColor: accent, paddingVertical: 3, paddingHorizontal: 8 }}>
                {cv.headline}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {contactLines(props).length ? <Text style={{ fontSize: 9, color: MUTED, marginTop: 12 }}>{contactLines(props).join("   ·   ")}</Text> : null}
      <View style={{ height: 0.6, backgroundColor: LINE, marginTop: 10 }} />
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={10} heading={heading} labels={labels} gap={12} />
      ))}
    </Page>
  );
}

/** Soft: gentle gradient circle behind the name, oval photo, italic accent section titles. */
function SoftPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const heading = (text: string) => (
    <Text style={{ fontStyle: "italic", fontSize: 13, color: accent, marginTop: 16, marginBottom: 5 }} wrap={false}>
      {text}
    </Text>
  );
  return (
    <Page size="A4" style={pageStyle({ paddingVertical: 46, paddingHorizontal: 52 })}>
      <Svg style={{ position: "absolute", top: -90, left: -80 }} width={330} height={330} viewBox="0 0 330 330">
        <Defs>
          <RadialGradient id="soft" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={tint(accent, 0.55)} stopOpacity={0.85} />
            <Stop offset="100%" stopColor={tint(accent, 0.9)} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={165} cy={165} r={165} fill="url(#soft)" />
      </Svg>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1, paddingTop: 10 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 30, letterSpacing: -0.6 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 12, marginTop: 4, color: MUTED }}>{cv.headline}</Text> : null}
          {contactLines(props).length ? <Text style={{ fontSize: 9, color: MUTED, marginTop: 10, lineHeight: 1.5 }}>{contactLines(props).join("  ·  ")}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={70} h={92} radius={35} style={{ marginLeft: 16 }} /> : null}
      </View>
      <View style={{ height: 14 }} />
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={10} heading={heading} labels={labels} gap={12} />
      ))}
    </Page>
  );
}

/** Three columns: photo top right, big name, content in three columns. */
function ThreeColumnPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const heading = (text: string) => (
    <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 700, fontSize: 10, color: accent, marginTop: 12, marginBottom: 5, paddingBottom: 3, borderBottomWidth: 0.6, borderBottomColor: LINE }} wrap={false}>
      {text}
    </Text>
  );
  const col1 = cv.order.filter((k) => ["summary", "skills"].includes(k));
  const col2 = cv.order.filter((k) => ["experience"].includes(k));
  const col3 = cv.order.filter((k) => ["education", "projects", "activities", "extras"].includes(k));
  const col = (keys: SectionKey[]) =>
    keys.map((k) => <SectionBody key={k} cv={cv} k={k} size={8.8} heading={heading} labels={labels} gap={8} stacked skillList={k === "skills"} />);
  return (
    <Page size="A4" style={pageStyle({ padding: 34 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 34, letterSpacing: -1, lineHeight: 1 }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: 11.5, color: accent, marginTop: 6 }}>{cv.headline}</Text> : null}
          {contactLines(props).length ? <Text style={{ fontSize: 8.5, color: MUTED, marginTop: 8 }}>{contactLines(props).join("   ·   ")}</Text> : null}
        </View>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={72} h={88} style={{ marginLeft: 16 }} /> : null}
      </View>
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: "28%", paddingRight: 10 }}>{col(col1)}</View>
        <View style={{ width: "42%", paddingHorizontal: 10 }}>{col(col2)}</View>
        <View style={{ width: "30%", paddingLeft: 10 }}>{col(col3)}</View>
      </View>
    </Page>
  );
}

/** Centre: first name left, last name right, contact centred, three symmetric columns. */
function CenterPage(props: CvDocumentProps) {
  const { cv, profile, labels } = props;
  const accent = props.accent ?? DEFAULT_ACCENT;
  const [first, rest] = splitName(profile.fullName);
  const heading = (text: string) => (
    <Text style={{ fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 9, letterSpacing: 1.4, textAlign: "center", color: accent, marginTop: 12, marginBottom: 6 }} wrap={false}>
      {text.toUpperCase()}
    </Text>
  );
  const colA = cv.order.filter((k) => ["experience"].includes(k));
  const colB = cv.order.filter((k) => ["summary", "skills", "education"].includes(k));
  const colC = cv.order.filter((k) => ["projects", "activities", "extras"].includes(k));
  const col = (keys: SectionKey[]) =>
    keys.map((k) => <SectionBody key={k} cv={cv} k={k} size={8.8} heading={heading} labels={labels} gap={8} stacked skillList={k === "skills"} />);
  return (
    <Page size="A4" style={pageStyle({ padding: 36 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <Text style={{ flex: 1, fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 32, letterSpacing: -1 }}>{first}</Text>
        {wantsPhoto(props) ? <Photo src={profile.photo} w={58} h={58} radius={29} style={{ marginHorizontal: 12 }} /> : null}
        <Text style={{ flex: 1, fontFamily: DISPLAY_PDF, fontWeight: 500, fontSize: 32, letterSpacing: -1, textAlign: "right" }}>{rest}</Text>
      </View>
      {cv.headline ? <Text style={{ fontSize: 11, textAlign: "center", color: accent, marginTop: 8 }}>{cv.headline}</Text> : null}
      {contactLines(props).length ? <Text style={{ fontSize: 8.5, textAlign: "center", color: MUTED, marginTop: 5 }}>{contactLines(props).join("   ·   ")}</Text> : null}
      <View style={{ height: 0.8, backgroundColor: INK, marginTop: 12 }} />
      <View style={{ flexDirection: "row" }}>
        <View style={{ width: "36%", paddingRight: 12 }}>{col(colA)}</View>
        <View style={{ width: "32%", paddingHorizontal: 12, borderLeftWidth: 0.6, borderRightWidth: 0.6, borderColor: LINE }}>{col(colB)}</View>
        <View style={{ width: "32%", paddingLeft: 12 }}>{col(colC)}</View>
      </View>
    </Page>
  );
}

/* ------------------------------ registry ------------------------------ */

export const TEMPLATE_RENDERERS: Record<TemplateId, (p: CvDocumentProps) => React.ReactNode> = {
  classic: (p) => <SingleColumnPage {...p} theme={THEMES.classic} />,
  swiss: (p) => <SwissPage {...p} />,
  gutter: (p) => <GutterPage {...p} />,
  compact: (p) => <SingleColumnPage {...p} theme={THEMES.compact} />,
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
