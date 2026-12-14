/**
 * The CV as a real-text PDF (react-pdf). Used for both the live preview and the download,
 * so what the user sees is exactly what they get. Text is always real text (selectable),
 * fonts are Noto (Unicode: Vietnamese, Thai), words are never hyphenated, text is left-aligned.
 */
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";

import type { Cv, Extra, Profile, SectionKey } from "@/lib/cv";
import type { CvFormat, TemplateId } from "@/lib/store";

import { SANS } from "./fonts";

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

export const INK = "#1a1a1a";
export const MUTED = "#555555";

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

export function contactParts(profile: Profile, format: CvFormat) {
  const place = format === "id" ? profile.address || profile.city : profile.city;
  return [profile.email, profile.phone, place].map((s) => s.trim()).filter(Boolean);
}

export const wantsPhoto = (p: CvDocumentProps) => (p.showPhoto ?? p.format === "id") && !!p.profile.photo;
export const birthLine = (p: CvDocumentProps) =>
  p.format === "id" && p.profile.birthDate ? `${p.labels.birthDate}: ${p.profile.birthDate}` : "";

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

export function Bullets({ items, size, color = INK, font = SANS }: { items: string[]; size: number; color?: string; font?: string[] }) {
  return (
    <View>
      {items.map((b, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 2 }} wrap={false}>
          <Text style={{ width: 10, fontSize: size, color, fontFamily: font }}>•</Text>
          <Text style={{ flex: 1, fontSize: size, lineHeight: 1.4, color, fontFamily: font, textAlign: "left" }}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

export function EntryHead(props: {
  title: string;
  sub: string;
  period: string;
  size: number;
  color?: string;
  mutedColor?: string;
  font?: string[];
}) {
  const color = props.color ?? INK;
  const font = props.font ?? SANS;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }} wrap={false}>
      <Text style={{ flex: 1, fontSize: props.size + 0.5, color, fontFamily: font }}>
        <Text style={{ fontWeight: 700 }}>{props.title}</Text>
        {props.sub ? <Text>{`${props.title ? " — " : ""}${props.sub}`}</Text> : null}
      </Text>
      {props.period ? (
        <Text style={{ fontSize: props.size - 0.5, color: props.mutedColor ?? MUTED, marginLeft: 8, fontFamily: font }}>{props.period}</Text>
      ) : null}
    </View>
  );
}

/**
 * The body of one section in a single-column layout. Each template passes its own heading.
 * Keeps every template's content identical; only the look differs.
 */
export function SectionBody(props: {
  cv: Cv;
  k: SectionKey;
  size: number;
  font?: string[];
  heading: (text: string) => React.ReactNode;
  labels: CvLabels;
  gap: number;
  entry?: (e: { title: string; sub: string; period: string; items: string[]; id: string }) => React.ReactNode;
}) {
  const { cv, k, size, heading, labels, gap } = props;
  const font = props.font ?? SANS;
  const entry =
    props.entry ??
    ((e) => (
      <View key={e.id} style={{ marginBottom: gap / 2 }}>
        <EntryHead title={e.title} sub={e.sub} period={e.period} size={size} font={font} />
        <Bullets items={e.items} size={size} font={font} />
      </View>
    ));
  if (!hasSection(cv, k)) return null;
  switch (k) {
    case "summary":
      return (
        <View key={k}>
          {heading(labels.summary)}
          <Text style={{ fontSize: size, lineHeight: 1.45, textAlign: "left", fontFamily: font }}>{cv.summary}</Text>
        </View>
      );
    case "experience":
      return (
        <View key={k}>
          {heading(labels.experience)}
          {cv.experiences.map((e) =>
            entry({ id: e.id, title: e.role, sub: [e.organization, e.location].filter(Boolean).join(", "), period: e.period, items: e.bullets }),
          )}
        </View>
      );
    case "education":
      return (
        <View key={k}>
          {heading(labels.education)}
          {cv.education.map((e) => entry({ id: e.id, title: e.degree, sub: e.school, period: e.period, items: e.details }))}
        </View>
      );
    case "skills":
      return (
        <View key={k}>
          {heading(labels.skills)}
          <Text style={{ fontSize: size, lineHeight: 1.45, fontFamily: font }}>{cv.skills.join("  ·  ")}</Text>
        </View>
      );
    default: {
      const lists = extrasOf(cv, k);
      return (
        <View key={k}>
          {lists.map((x, i) => (
            <View key={x.id}>
              {heading(lists.length > 1 || k === "extras" ? x.title : i === 0 ? labels[k] : x.title)}
              <Bullets items={x.items} size={size} font={font} />
            </View>
          ))}
        </View>
      );
    }
  }
}

/* --------------------------- single-column (ATS) --------------------------- */

type Theme = {
  base: number;
  margin: number;
  nameSize: number;
  accent: string;
  center: boolean;
  headingColor: string;
  headingRule: boolean;
  gap: number;
};

const THEMES: Record<"classic" | "modern" | "compact", Theme> = {
  classic: { base: 10, margin: 44, nameSize: 20, accent: "#111111", center: true, headingColor: "#111111", headingRule: true, gap: 12 },
  modern: { base: 10, margin: 44, nameSize: 24, accent: "#0e7c66", center: false, headingColor: "#0e7c66", headingRule: false, gap: 13 },
  compact: { base: 9, margin: 30, nameSize: 16, accent: "#111111", center: false, headingColor: "#111111", headingRule: true, gap: 8 },
};

function SingleColumnPage(props: CvDocumentProps & { theme: Theme }) {
  const { cv, profile, labels, theme: th, format } = props;
  const contact = contactParts(profile, format);
  const align = th.center ? "center" : "left";
  const birth = birthLine(props);

  const heading = (text: string) => (
    <View
      style={{ marginTop: th.gap, marginBottom: 4, paddingBottom: 2, borderBottomWidth: th.headingRule ? 0.8 : 0, borderBottomColor: "#999999" }}
      wrap={false}
    >
      <Text style={{ fontWeight: 700, fontSize: th.base + 0.5, color: th.headingColor, letterSpacing: 0.8 }}>{text.toUpperCase()}</Text>
    </View>
  );

  return (
    <Page size="A4" style={{ padding: th.margin, fontFamily: SANS, fontSize: th.base, color: INK }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: 700, fontSize: th.nameSize, textAlign: align }}>{profile.fullName}</Text>
          {cv.headline ? <Text style={{ fontSize: th.base + 2, textAlign: align, color: th.accent, marginTop: 3 }}>{cv.headline}</Text> : null}
          {contact.length ? (
            <Text style={{ fontSize: th.base - 0.5, textAlign: align, color: MUTED, marginTop: 5 }}>{contact.join("  |  ")}</Text>
          ) : null}
          {birth ? <Text style={{ fontSize: th.base - 0.5, textAlign: align, color: MUTED, marginTop: 2 }}>{birth}</Text> : null}
        </View>
        {wantsPhoto(props) ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
          <Image src={profile.photo} style={{ width: 64, height: 80, objectFit: "cover", marginLeft: 12, borderRadius: 2 }} />
        ) : null}
      </View>
      {props.template === "modern" ? <View style={{ height: 2, backgroundColor: th.accent, width: 48, marginTop: 6 }} /> : null}
      {cv.order.map((k) => (
        <SectionBody key={k} cv={cv} k={k} size={th.base} heading={heading} labels={labels} gap={th.gap} />
      ))}
    </Page>
  );
}

/* ----------------------------- creative: sidebar ----------------------------- */

function SidebarPage(props: CvDocumentProps) {
  const { cv, profile, labels, format } = props;
  const side = props.accent ?? "#0b3d35";
  const contact = contactParts(profile, format);
  const birth = birthLine(props);
  const sideHeading = { fontWeight: 700, fontSize: 9, color: "#ffffff", opacity: 0.75, letterSpacing: 1, marginTop: 16, marginBottom: 5 } as const;
  const sideText = { fontSize: 9, color: "#ffffff", lineHeight: 1.45 } as const;
  const mainHeading = (text: string) => (
    <Text style={{ fontWeight: 700, fontSize: 11, color: side, letterSpacing: 1, marginTop: 14, marginBottom: 5 }}>{text.toUpperCase()}</Text>
  );
  const mainKeys = cv.order.filter((k) => k !== "skills" && k !== "education");

  return (
    <Page size="A4" style={{ flexDirection: "row", fontFamily: SANS, fontSize: 10, color: INK }}>
      {/* `fixed` repeats the coloured panel on every page */}
      <View fixed style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: "34%", backgroundColor: side }} />
      <View style={{ width: "34%", padding: 24 }}>
        {wantsPhoto(props) ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
          <Image src={profile.photo} style={{ width: 84, height: 105, objectFit: "cover", marginBottom: 14, borderRadius: 4 }} />
        ) : null}
        <Text style={{ fontWeight: 700, fontSize: 18, color: "#ffffff", lineHeight: 1.2 }}>{profile.fullName}</Text>
        {cv.headline ? <Text style={{ fontSize: 10, color: "#ffffff", opacity: 0.85, marginTop: 4 }}>{cv.headline}</Text> : null}

        {contact.length || birth ? (
          <>
            <Text style={sideHeading}>{labels.contact.toUpperCase()}</Text>
            {contact.map((c) => (
              <Text key={c} style={sideText}>
                {c}
              </Text>
            ))}
            {birth ? <Text style={sideText}>{birth}</Text> : null}
          </>
        ) : null}

        {cv.skills.length ? (
          <>
            <Text style={sideHeading}>{labels.skills.toUpperCase()}</Text>
            {cv.skills.map((k) => (
              <Text key={k} style={sideText}>
                {k}
              </Text>
            ))}
          </>
        ) : null}

        {cv.education.length ? (
          <>
            <Text style={sideHeading}>{labels.education.toUpperCase()}</Text>
            {cv.education.map((e) => (
              <View key={e.id} style={{ marginBottom: 6 }}>
                <Text style={{ ...sideText, fontWeight: 700 }}>{e.degree}</Text>
                <Text style={sideText}>{[e.school, e.period].filter(Boolean).join(", ")}</Text>
                {e.details.map((d, i) => (
                  <Text key={i} style={{ ...sideText, opacity: 0.85 }}>
                    {d}
                  </Text>
                ))}
              </View>
            ))}
          </>
        ) : null}
      </View>

      <View style={{ width: "66%", padding: 28 }}>
        {mainKeys.map((k, i) => (
          <SectionBody
            key={k}
            cv={cv}
            k={k}
            size={10}
            labels={labels}
            gap={12}
            heading={(text) => (i === 0 ? <View style={{ marginTop: -14 }}>{mainHeading(text)}</View> : mainHeading(text))}
          />
        ))}
      </View>
    </Page>
  );
}

/* ------------------------------ registry ------------------------------ */

export const TEMPLATE_RENDERERS: Record<string, (p: CvDocumentProps) => React.ReactNode> = {
  classic: (p) => <SingleColumnPage {...p} theme={THEMES.classic} />,
  modern: (p) => <SingleColumnPage {...p} theme={THEMES.modern} />,
  compact: (p) => <SingleColumnPage {...p} theme={THEMES.compact} />,
  creative: (p) => <SidebarPage {...p} />,
};

export type { TemplateId };
