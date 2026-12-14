/**
 * The CV as a real-text PDF (react-pdf). Used for both the live preview and the download,
 * so what the user sees is exactly what they get. Plain text, standard fonts and standard
 * section headings keep it readable for ATS software (except the two-column "creative" one).
 */
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

import type { Cv, Profile, SectionKey } from "@/lib/cv";
import type { CvFormat, TemplateId } from "@/lib/store";

export type CvLabels = Record<SectionKey | "contact" | "birthDate", string>;

export type CvDocumentProps = {
  cv: Cv;
  profile: Profile;
  template: TemplateId;
  format: CvFormat;
  labels: CvLabels;
};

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

const THEMES: Record<Exclude<TemplateId, "creative">, Theme> = {
  classic: { base: 10, margin: 44, nameSize: 20, accent: "#111111", center: true, headingColor: "#111111", headingRule: true, gap: 12 },
  modern: { base: 10, margin: 44, nameSize: 24, accent: "#0e7c66", center: false, headingColor: "#0e7c66", headingRule: false, gap: 13 },
  compact: { base: 9, margin: 30, nameSize: 16, accent: "#111111", center: false, headingColor: "#111111", headingRule: true, gap: 8 },
};

const INK = "#1a1a1a";
const MUTED = "#555555";

export function CvDocument(props: CvDocumentProps) {
  const title = props.profile.fullName ? `CV ${props.profile.fullName}` : "CV";
  return (
    <Document title={title} author={props.profile.fullName || undefined} subject="Curriculum Vitae" creator="iwantwork" producer="iwantwork">
      {props.template === "creative" ? <CreativePage {...props} /> : <SingleColumnPage {...props} theme={THEMES[props.template]} />}
    </Document>
  );
}

/* ------------------------------ helpers ------------------------------ */

function contactParts(profile: Profile, format: CvFormat) {
  const place = format === "id" ? profile.address || profile.city : profile.city;
  return [profile.email, profile.phone, place].map((s) => s.trim()).filter(Boolean);
}

const showPhoto = (p: CvDocumentProps) => p.format === "id" && !!p.profile.photo;

function Bullets({ items, size, color = INK }: { items: string[]; size: number; color?: string }) {
  return (
    <View>
      {items.map((b, i) => (
        <View key={i} style={{ flexDirection: "row", marginTop: 2 }} wrap={false}>
          <Text style={{ width: 10, fontSize: size, color }}>•</Text>
          <Text style={{ flex: 1, fontSize: size, lineHeight: 1.4, color }}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

function EntryHead(props: { title: string; sub: string; period: string; size: number; color?: string; mutedColor?: string }) {
  const color = props.color ?? INK;
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }} wrap={false}>
      <Text style={{ flex: 1, fontSize: props.size + 0.5, color }}>
        <Text style={{ fontFamily: "Helvetica-Bold" }}>{props.title}</Text>
        {props.sub ? <Text>{`${props.title ? " — " : ""}${props.sub}`}</Text> : null}
      </Text>
      {props.period ? (
        <Text style={{ fontSize: props.size - 0.5, color: props.mutedColor ?? MUTED, marginLeft: 8 }}>{props.period}</Text>
      ) : null}
    </View>
  );
}

/* --------------------------- single column --------------------------- */

function SingleColumnPage(props: CvDocumentProps & { theme: Theme }) {
  const { cv, profile, labels, theme: th, format } = props;
  const contact = contactParts(profile, format);
  const align = th.center ? "center" : "left";

  const heading = (text: string) => (
    <View
      style={{
        marginTop: th.gap,
        marginBottom: 4,
        paddingBottom: 2,
        borderBottomWidth: th.headingRule ? 0.8 : 0,
        borderBottomColor: "#999999",
      }}
      wrap={false}
    >
      <Text style={{ fontFamily: "Helvetica-Bold", fontSize: th.base + 0.5, color: th.headingColor, letterSpacing: 0.8 }}>
        {text.toUpperCase()}
      </Text>
    </View>
  );

  const sections: Record<SectionKey, React.ReactNode> = {
    summary: cv.summary ? (
      <View key="summary">
        {heading(labels.summary)}
        <Text style={{ fontSize: th.base, lineHeight: 1.45 }}>{cv.summary}</Text>
      </View>
    ) : null,
    experience: cv.experiences.length ? (
      <View key="experience">
        {heading(labels.experience)}
        {cv.experiences.map((e) => (
          <View key={e.id} style={{ marginBottom: th.gap / 2 }}>
            <EntryHead title={e.role} sub={[e.organization, e.location].filter(Boolean).join(", ")} period={e.period} size={th.base} />
            <Bullets items={e.bullets} size={th.base} />
          </View>
        ))}
      </View>
    ) : null,
    education: cv.education.length ? (
      <View key="education">
        {heading(labels.education)}
        {cv.education.map((e) => (
          <View key={e.id} style={{ marginBottom: th.gap / 2 }}>
            <EntryHead title={e.degree} sub={e.school} period={e.period} size={th.base} />
            <Bullets items={e.details} size={th.base} />
          </View>
        ))}
      </View>
    ) : null,
    skills: cv.skills.length ? (
      <View key="skills">
        {heading(labels.skills)}
        <Text style={{ fontSize: th.base, lineHeight: 1.45 }}>{cv.skills.join(" · ")}</Text>
      </View>
    ) : null,
    extras: cv.extras.length ? (
      <View key="extras">
        {cv.extras.map((x) => (
          <View key={x.id}>
            {heading(x.title)}
            <Bullets items={x.items} size={th.base} />
          </View>
        ))}
      </View>
    ) : null,
  };

  return (
    <Page size="A4" style={{ padding: th.margin, fontFamily: "Helvetica", fontSize: th.base, color: INK }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: th.nameSize, textAlign: align, color: th.accent === "#111111" ? INK : INK }}>
            {profile.fullName}
          </Text>
          {cv.headline ? (
            <Text style={{ fontSize: th.base + 2, textAlign: align, color: th.accent, marginTop: 3 }}>{cv.headline}</Text>
          ) : null}
          {contact.length ? (
            <Text style={{ fontSize: th.base - 0.5, textAlign: align, color: MUTED, marginTop: 5 }}>{contact.join("  |  ")}</Text>
          ) : null}
          {format === "id" && profile.birthDate ? (
            <Text style={{ fontSize: th.base - 0.5, textAlign: align, color: MUTED, marginTop: 2 }}>
              {labels.birthDate}: {profile.birthDate}
            </Text>
          ) : null}
        </View>
        {showPhoto(props) ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
          <Image src={profile.photo} style={{ width: 64, height: 80, objectFit: "cover", marginLeft: 12, borderRadius: 2 }} />
        ) : null}
      </View>
      {props.template === "modern" ? <View style={{ height: 2, backgroundColor: th.accent, width: 48, marginTop: 6 }} /> : null}
      {cv.order.map((k) => sections[k])}
    </Page>
  );
}

/* ----------------------------- creative ----------------------------- */

const SIDE = "#0b3d35";

function CreativePage(props: CvDocumentProps) {
  const { cv, profile, labels, format } = props;
  const contact = contactParts(profile, format);
  const s = StyleSheet.create({
    sideHeading: { fontFamily: "Helvetica-Bold", fontSize: 9, color: "#9fe3cf", letterSpacing: 1, marginTop: 16, marginBottom: 5 },
    sideText: { fontSize: 9, color: "#ffffff", lineHeight: 1.45 },
    mainHeading: { fontFamily: "Helvetica-Bold", fontSize: 11, color: SIDE, letterSpacing: 1, marginTop: 14, marginBottom: 5 },
  });

  return (
    <Page size="A4" style={{ flexDirection: "row", fontFamily: "Helvetica", fontSize: 10, color: INK }}>
      {/* `fixed` repeats the coloured panel on every page */}
      <View fixed style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: "34%", backgroundColor: SIDE }} />
      <View style={{ width: "34%", padding: 24 }}>
        {showPhoto(props) ? (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt prop
          <Image src={profile.photo} style={{ width: 84, height: 105, objectFit: "cover", marginBottom: 14, borderRadius: 4 }} />
        ) : null}
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 18, color: "#ffffff", lineHeight: 1.2 }}>{profile.fullName}</Text>
        {cv.headline ? <Text style={{ fontSize: 10, color: "#9fe3cf", marginTop: 4 }}>{cv.headline}</Text> : null}

        {contact.length || (format === "id" && profile.birthDate) ? (
          <>
            <Text style={s.sideHeading}>{labels.contact.toUpperCase()}</Text>
            {contact.map((c) => (
              <Text key={c} style={s.sideText}>
                {c}
              </Text>
            ))}
            {format === "id" && profile.birthDate ? (
              <Text style={s.sideText}>
                {labels.birthDate}: {profile.birthDate}
              </Text>
            ) : null}
          </>
        ) : null}

        {cv.skills.length ? (
          <>
            <Text style={s.sideHeading}>{labels.skills.toUpperCase()}</Text>
            {cv.skills.map((k) => (
              <Text key={k} style={s.sideText}>
                {k}
              </Text>
            ))}
          </>
        ) : null}

        {cv.education.length ? (
          <>
            <Text style={s.sideHeading}>{labels.education.toUpperCase()}</Text>
            {cv.education.map((e) => (
              <View key={e.id} style={{ marginBottom: 6 }}>
                <Text style={{ ...s.sideText, fontFamily: "Helvetica-Bold" }}>{e.degree}</Text>
                <Text style={s.sideText}>{[e.school, e.period].filter(Boolean).join(", ")}</Text>
                {e.details.map((d, i) => (
                  <Text key={i} style={{ ...s.sideText, color: "#cfeee5" }}>
                    {d}
                  </Text>
                ))}
              </View>
            ))}
          </>
        ) : null}
      </View>

      <View style={{ width: "66%", padding: 28 }}>
        {cv.order
          .filter((k) => k === "summary" || k === "experience" || k === "extras")
          .map((k) => {
            if (k === "summary" && cv.summary)
              return (
                <View key={k}>
                  <Text style={{ ...s.mainHeading, marginTop: 0 }}>{labels.summary.toUpperCase()}</Text>
                  <Text style={{ lineHeight: 1.45 }}>{cv.summary}</Text>
                </View>
              );
            if (k === "experience" && cv.experiences.length)
              return (
                <View key={k}>
                  <Text style={s.mainHeading}>{labels.experience.toUpperCase()}</Text>
                  {cv.experiences.map((e) => (
                    <View key={e.id} style={{ marginBottom: 8 }}>
                      <EntryHead title={e.role} sub={[e.organization, e.location].filter(Boolean).join(", ")} period={e.period} size={10} />
                      <Bullets items={e.bullets} size={10} />
                    </View>
                  ))}
                </View>
              );
            if (k === "extras" && cv.extras.length)
              return (
                <View key={k}>
                  {cv.extras.map((x) => (
                    <View key={x.id}>
                      <Text style={s.mainHeading}>{x.title.toUpperCase()}</Text>
                      <Bullets items={x.items} size={10} />
                    </View>
                  ))}
                </View>
              );
            return null;
          })}
      </View>
    </Page>
  );
}
