"use client";

/**
 * "AI Style" components. The AI composes a StyleCard from Layout, FontPair, SectionStyle,
 * AccentBand and Shape; this file renders it as a card (a small page preview, the font pair,
 * the colour, a heading sample and the reason) with the buttons the design page provides.
 * The page reads the SAME program with styleFromProgram (src/lib/ai-style.ts) for the PDF, and
 * the preview here draws with the same geometry (drawStyle), so the card matches the PDF.
 */
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { createContext, useContext } from "react";

import {
  accentBandProps,
  type AiStyle,
  DESCRIPTIONS,
  drawStyle,
  fontPairProps,
  layoutProps,
  PAGE_PT,
  sectionStyleProps,
  shapeProps,
  styleCardProps,
  textStyleProps,
  freeShapeProps,
  placeProps,
  styleFromProgram,
} from "@/lib/ai-style";
import { type TemplateId, useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

/** What the design page lets the card do. */
export type AiStyleActions = {
  /** The program the card was built from (the reader runs on it). */
  program: string;
  /** Layout names in the UI language. */
  names: Record<string, string>;
  /** The style currently applied to the CV is this one. */
  applied: boolean;
  use?: () => void;
  another?: () => void;
  back?: () => void;
  /** An AI style is applied (so "Back to the original template" does something). */
  active: boolean;
  /** The layout the style must use (the user's template), unless their wish asked for another. */
  layout?: TemplateId;
};
export const AiStyleContext = createContext<AiStyleActions | null>(null);

export const Layout = defineComponent({ name: "Layout", description: DESCRIPTIONS.Layout, props: layoutProps, component: () => null });
export const FontPair = defineComponent({ name: "FontPair", description: DESCRIPTIONS.FontPair, props: fontPairProps, component: () => null });
export const SectionStyle = defineComponent({ name: "SectionStyle", description: DESCRIPTIONS.SectionStyle, props: sectionStyleProps, component: () => null });
export const AccentBand = defineComponent({ name: "AccentBand", description: DESCRIPTIONS.AccentBand, props: accentBandProps, component: () => null });
export const Shape = defineComponent({ name: "Shape", description: DESCRIPTIONS.Shape, props: shapeProps, component: () => null });
export const TextStyle = defineComponent({ name: "TextStyle", description: DESCRIPTIONS.TextStyle, props: textStyleProps, component: () => null });
export const FreeShape = defineComponent({ name: "FreeShape", description: DESCRIPTIONS.FreeShape, props: freeShapeProps, component: () => null });
export const Place = defineComponent({ name: "Place", description: DESCRIPTIONS.Place, props: placeProps, component: () => null });
export const StyleCard = defineComponent({ name: "StyleCard", description: DESCRIPTIONS.StyleCard, props: styleCardProps, component: () => <StyleCardView /> });

/** CSS font stacks matching the PDF pairs (files in public/fonts). */
const FONT_CSS: Record<AiStyle["font"], { head: string; body: string; name: [string, string] }> = {
  display: { head: "'IwwDisplay', sans-serif", body: "'IwwNotoSans', sans-serif", name: ["Modern grotesk", "Grotesk modern"] },
  serif: { head: "'IwwNotoSerif', serif", body: "'IwwNotoSans', sans-serif", name: ["Serif + sans", "Serif + sans"] },
  tinos: { head: "'IwwTinos', serif", body: "'IwwTinos', serif", name: ["Times-like", "Mirip Times"] },
  arimo: { head: "'IwwArimo', sans-serif", body: "'IwwArimo', sans-serif", name: ["Arial-like", "Mirip Arial"] },
};
const FACES = `
@font-face{font-family:IwwDisplay;src:url(/fonts/display/HostGrotesk_700Bold.ttf);font-weight:700}
@font-face{font-family:IwwDisplay;src:url(/fonts/display/HostGrotesk_400Regular.ttf);font-weight:400}
@font-face{font-family:IwwNotoSans;src:url(/fonts/NotoSans-Regular.ttf);font-weight:400}
@font-face{font-family:IwwNotoSerif;src:url(/fonts/NotoSerif-Bold.ttf);font-weight:700}
@font-face{font-family:IwwTinos;src:url(/fonts/ats/Tinos-Bold.ttf);font-weight:700}
@font-face{font-family:IwwTinos;src:url(/fonts/ats/Tinos-Regular.ttf);font-weight:400}
@font-face{font-family:IwwArimo;src:url(/fonts/ats/Arimo-Bold.ttf);font-weight:700}
@font-face{font-family:IwwArimo;src:url(/fonts/ats/Arimo-Regular.ttf);font-weight:400}`;

const HEADING_NAME: Record<AiStyle["heading"], [string, string]> = {
  underline: ["Underlined headings", "Judul bergaris bawah"],
  pill: ["Pill headings", "Judul dalam pil"],
  caps: ["Small capitals", "Huruf kapital kecil"],
  number: ["Numbered headings", "Judul bernomor"],
  template: ["The template's own headings", "Judul bawaan template"],
};

const BLUE = "#298dff";
const btn = (solid = false): React.CSSProperties => ({
  border: `1px solid ${solid ? BLUE : "#dcdee3"}`,
  background: solid ? BLUE : "#fff",
  color: solid ? "#fff" : "#0a0a0b",
  borderRadius: 99,
  padding: "6px 14px",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
  fontFamily: "inherit",
  whiteSpace: "nowrap",
});

function StyleCardView() {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const streaming = useIsStreaming();
  const ctx = useContext(AiStyleContext);
  // The card shows what the PDF will get: the program read by the same reader.
  const style = ctx ? styleFromProgram(ctx.program, {}, { layout: ctx.layout }) : null;
  if (!style) return <div style={card}>{L("Preparing the style…", "Menyiapkan gaya…")}</div>;
  const f = FONT_CSS[style.font];
  return (
    <div style={card} data-component="StyleCard" data-layout={style.layout} data-accent={style.accent} data-shapes={style.shapes.length} data-heading={style.heading} data-font={style.font}>
      <style>{FACES}</style>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <MiniPage style={style} />
        <div style={{ flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={titleText}>{ctx?.names[style.layout] ?? style.layout}</div>
          {style.reason ? (
            <div style={{ ...muted, lineHeight: 1.45 }} data-reason>
              {style.reason}
            </div>
          ) : null}
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span title={style.accent} style={{ width: 22, height: 22, borderRadius: 99, background: style.accent, display: "inline-block", border: "1px solid rgba(0,0,0,.08)" }} data-swatch />
            <span style={{ fontFamily: f.head, fontWeight: 700, fontSize: 22, lineHeight: 1 }}>Aa</span>
            <span style={{ fontFamily: f.body, fontSize: 13 }}>Aa</span>
            <span style={muted}>{L(...f.name)}</span>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <HeadingSample style={style} text={L("Experience", "Pengalaman")} />
            <span style={muted}>{L(...HEADING_NAME[style.heading])}</span>
          </div>
          <div style={{ ...muted, fontSize: 12 }}>
            {style.shapes.length
              ? L(`${style.shapes.length} shape${style.shapes.length > 1 ? "s" : ""}, always behind the text`, `${style.shapes.length} bentuk, selalu di belakang teks`)
              : L("No shapes", "Tanpa bentuk")}
            {style.band ? L(" · accent band", " · pita aksen") : ""}
          </div>
          {style.fixes.length ? (
            <div style={{ ...muted, fontSize: 12 }} data-fixes={style.fixes.length} title={style.fixes.join("\n")}>
              {L(`Adjusted by the app to keep the rules: ${style.fixes.length}`, `Disesuaikan aplikasi agar sesuai aturan: ${style.fixes.length}`)}
            </div>
          ) : null}
        </div>
      </div>
      {ctx && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <button type="button" style={btn(!ctx.applied)} disabled={streaming || ctx.applied} onClick={ctx.use} data-testid="style-use">
            {ctx.applied ? L("✓ In use", "✓ Sedang dipakai") : L("Use this style", "Pakai gaya ini")}
          </button>
          <button type="button" style={btn()} disabled={streaming} onClick={ctx.another} data-testid="style-another">
            {L("Try another style", "Coba gaya lain")}
          </button>
          <button type="button" style={{ ...btn(), opacity: ctx.active ? 1 : 0.5 }} disabled={!ctx.active} onClick={ctx.back} data-testid="style-back">
            {L("Back to the original template", "Kembali ke template asli")}
          </button>
        </div>
      )}
    </div>
  );
}

/** The heading look in HTML (same rules as the PDF). */
export function HeadingSample({ style, text }: { style: AiStyle; text: string }) {
  const font = FONT_CSS[style.font].head;
  const base: React.CSSProperties = { fontFamily: font, fontWeight: 700, fontSize: 14 };
  if (style.heading === "pill") return <span style={{ ...base, fontSize: 12, color: "#fff", background: style.accent, borderRadius: 99, padding: "2px 9px" }}>{text}</span>;
  if (style.heading === "caps") return <span style={{ ...base, fontSize: 11, color: style.accent, letterSpacing: "0.12em" }}>{text.toUpperCase()}</span>;
  if (style.heading === "number")
    return (
      <span style={base}>
        <span style={{ color: style.accent }}>01</span> {text}
      </span>
    );
  return <span style={{ ...base, borderBottom: `2px solid ${style.accent}`, paddingBottom: 1 }}>{text}</span>;
}

/** Page 1 in miniature: the shapes from drawStyle, grey bars where the text goes. */
function MiniPage({ style }: { style: AiStyle }) {
  const { w: W, h: H } = PAGE_PT.a4;
  const scale = 150 / W;
  const drawn = drawStyle(style, "a4");
  return (
    <svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} style={{ border: "1px solid #e8e9ec", borderRadius: 6, background: "#fff", flexShrink: 0 }} data-testid="style-mini" aria-hidden>
      {drawn.flatMap((d, i) =>
        d.prims.map((p, j) =>
          p.type === "rect" ? <rect key={`${i}-${j}`} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r ?? 0} fill={p.fill} /> : <circle key={`${i}-${j}`} cx={p.cx} cy={p.cy} r={p.r} fill={p.fill} />,
        ),
      )}
      {style.layout === "sidebar" ? <rect x={0} y={0} width={196} height={H} fill={shadeHexCss(style.accent)} /> : null}
      {/* name and text lines */}
      <rect x={style.layout === "sidebar" ? 22 : 50} y={60} width={200} height={26} rx={3} fill={style.layout === "sidebar" ? "#ffffff" : "#1c1c1c"} />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
        <rect key={i} x={style.layout === "sidebar" ? 226 : 50} y={140 + i * 50} width={i % 4 === 0 ? 120 : 330} height={i % 4 === 0 ? 12 : 8} rx={2} fill={i % 4 === 0 ? style.accent : "#d9dbe0"} />
      ))}
    </svg>
  );
}
const shadeHexCss = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * 0.26));
  return `rgb(${c.join(",")})`;
};
