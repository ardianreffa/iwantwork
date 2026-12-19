"use client";

/**
 * Design editor (creative templates only). It edits the SAME OpenUI Lang program as AI Style:
 * every change is written back as a StyleCard program (TextStyle for the name, headings and body
 * text), the reader (styleFromProgram) checks it again, and the PDF is drawn from it. The panel
 * "How this screen was built" shows the program changing with each edit.
 */
import { useEffect, useMemo, useState } from "react";

import { type AiStyle, contrast, EDITOR_FONTS, type EditorFont, isAiLayout, NAME_SIZE, programFromStyle, readableAccent, startStyle, styleFromProgram, textBackground, type TextStyles } from "@/lib/ai-style";
import { DEFAULT_FONT, isAts } from "@/lib/cv-style";
import { cancelLater, later } from "@/lib/later";
import { type TemplateId, useApp } from "@/lib/store";

type Editable = Omit<AiStyle, "fixes">;


const FONT_NAMES: Record<EditorFont, string> = {
  display: "Host Grotesk",
  serif: "Noto Serif",
  sans: "Noto Sans",
  tinos: "Tinos (Times)",
  arimo: "Arimo (Arial)",
  carlito: "Carlito (Calibri)",
};

export function DesignEditor() {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const template = useApp((s) => s.template) as TemplateId;
  const accent = useApp((s) => s.accent);
  const font = useApp((s) => s.customs[s.template]?.font ?? DEFAULT_FONT[s.template]);
  const saved = useApp((s) => s.aiStyle);
  const savedProgram = saved?.program ?? "";
  const setAiStyle = useApp((s) => s.setAiStyle);

  // the style in the saved program (checked by the reader), or the template as it is
  const style = useMemo(() => (savedProgram ? styleFromProgram(savedProgram, { layout: template, accent }, { layout: template }) : null), [savedProgram, template, accent]);
  const base: Editable | null = useMemo(() => {
    if (!isAiLayout(template)) return null;
    if (style) return style;
    const f = font === "display" || font === "serif" || font === "tinos" || font === "arimo" ? font : "display";
    return startStyle(template, accent, f);
  }, [style, template, accent, font]);

  // colour pickers and the size slider fire many events: the program is written once they settle
  const [draft, setDraft] = useState<Editable | null>(null);
  useEffect(() => () => cancelLater("design-editor"), []);
  const shown = draft ?? base;

  if (isAts(template) || !base || !shown) {
    return (
      <section className="card stack gap-8" data-testid="design-editor" data-locked="1">
        <div className="mono-label">{L("Design editor", "Editor desain")}</div>
        <div className="notice small" data-testid="editor-ats-note">
          {L(
            "The design editor is only for creative templates. ATS templates stay plain on purpose: job portals read the text in order, and other fonts, colours or shapes can make a portal misread your CV.",
            "Editor desain hanya untuk template kreatif. Template ATS sengaja polos: portal lowongan membaca teksnya berurutan, dan huruf, warna, atau bentuk lain bisa membuat portal salah membaca CV-mu.",
          )}
        </div>
      </section>
    );
  }

  function commit(next: Editable, wait = 0) {
    setDraft(next);
    const write = () => {
      setDraft(null);
      setAiStyle({ program: programFromStyle(next), wish: saved?.wish ?? "", at: new Date().toISOString(), from: saved?.from ?? template });
    };
    later("design-editor", write, wait);
  }
  const setText = (fn: (t: TextStyles) => TextStyles, wait = 0) => commit({ ...shown, text: fn({ ...shown.text }) }, wait);
  const drop = <T extends object>(o: T | undefined, key: keyof T) => {
    if (!o) return undefined;
    const c = { ...o };
    delete c[key];
    return Object.keys(c).length ? c : undefined;
  };

  const program = programFromStyle(shown);
  const t = shown.text;
  const adjusted = (style?.fixes ?? []).filter((f) => /readable|colour/.test(f));
  const fontSelect = (value: EditorFont | undefined, onPick: (f: EditorFont | undefined) => void, testid: string, label: string) => (
    <label className="stack gap-4 small">
      <span>{label}</span>
      <select className="input" value={value ?? ""} onChange={(e) => onPick((e.target.value || undefined) as EditorFont | undefined)} data-testid={testid}>
        <option value="">{L("Template font", "Huruf bawaan template")}</option>
        {EDITOR_FONTS.map((f) => (
          <option key={f} value={f}>
            {FONT_NAMES[f]}
          </option>
        ))}
      </select>
    </label>
  );
  const colorPick = (value: string | undefined, fallback: string, onPick: (c: string | undefined) => void, testid: string, label: string) => (
    <div className="stack gap-4 small">
      <span>{label}</span>
      <span className="row gap-8" style={{ alignItems: "center" }}>
        <input type="color" value={value ?? fallback} onChange={(e) => onPick(e.target.value)} data-testid={testid} aria-label={label} />
        {value ? (
          <button type="button" className="link-btn small" onClick={() => onPick(undefined)} data-testid={`${testid}-clear`}>
            {L("Template colour", "Warna bawaan")}
          </button>
        ) : (
          <span className="muted">{L("template colour", "warna bawaan")}</span>
        )}
      </span>
    </div>
  );

  return (
    <section className="card stack gap-16" data-testid="design-editor" data-locked="0">
      <div className="row gap-8" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="mono-label">{L("Design editor", "Editor desain")}</div>
        <span className="small muted">{L("Text stays real text; the PDF is what you download.", "Teks tetap teks asli; PDF ini yang kamu unduh.")}</span>
      </div>

      <div className="stack gap-8">
        <strong className="small">{L("Accent colour", "Warna aksen")}</strong>
        <span className="row gap-8 small" style={{ alignItems: "center" }}>
          <input type="color" value={shown.accent} onChange={(e) => commit({ ...shown, accent: readableAccent(e.target.value) }, 300)} data-testid="editor-accent" aria-label={L("Accent colour", "Warna aksen")} />
          <span className="mono">{shown.accent}</span>
          <span className="muted">{L("darkened if needed so text on white stays readable (4.5:1)", "digelapkan bila perlu agar teks tetap terbaca di atas putih (4,5:1)")}</span>
        </span>
      </div>

      <div className="stack gap-8">
        <strong className="small">{L("Name", "Nama")}</strong>
        <div className="row gap-12 wrap">
          {fontSelect(t.name?.font, (f) => setText((x) => ({ ...x, name: f ? { ...x.name, font: f } : drop(x.name, "font") })), "editor-name-font", L("Font", "Huruf"))}
          <label className="stack gap-4 small">
            <span>
              {L("Size", "Ukuran")}: {t.name?.size ? `${t.name.size} pt` : L("template", "bawaan")}
            </span>
            <span className="row gap-8" style={{ alignItems: "center" }}>
              <input
                type="range"
                min={NAME_SIZE.min}
                max={NAME_SIZE.max}
                step={1}
                value={t.name?.size ?? 32}
                onChange={(e) => setText((x) => ({ ...x, name: { ...x.name, size: Number(e.target.value) } }), 300)}
                data-testid="editor-name-size"
              />
              {t.name?.size && (
                <button type="button" className="link-btn small" onClick={() => setText((x) => ({ ...x, name: drop(x.name, "size") }))} data-testid="editor-name-size-clear">
                  {L("Template size", "Ukuran bawaan")}
                </button>
              )}
            </span>
          </label>
          {colorPick(t.name?.color, shown.layout === "sidebar" ? "#ffffff" : "#151515", (c) => setText((x) => ({ ...x, name: c ? { ...x.name, color: c } : drop(x.name, "color") }), c ? 300 : 0), "editor-name-color", L("Colour", "Warna"))}
        </div>
      </div>

      <div className="stack gap-8">
        <strong className="small">{L("Section headings", "Judul bagian")}</strong>
        <div className="row gap-12 wrap">
          {fontSelect(t.headings?.font, (f) => setText((x) => ({ ...x, headings: f ? { ...x.headings, font: f } : drop(x.headings, "font") })), "editor-head-font", L("Font", "Huruf"))}
          {colorPick(t.headings?.color, "#151515", (c) => setText((x) => ({ ...x, headings: c ? { ...x.headings, color: c } : drop(x.headings, "color") }), c ? 300 : 0), "editor-head-color", L("Colour", "Warna"))}
        </div>
      </div>

      <div className="stack gap-8">
        <strong className="small">{L("Body text", "Teks isi")}</strong>
        <div className="row gap-12 wrap">{fontSelect(t.body?.font, (f) => setText((x) => ({ ...x, body: f ? { font: f } : undefined })), "editor-body-font", L("Font", "Huruf"))}</div>
      </div>

      {adjusted.length > 0 && (
        <div className="notice small" data-testid="editor-contrast-note">
          {L("A colour was adjusted so the text stays readable (contrast at least 4.5:1).", "Warna disesuaikan agar teks tetap terbaca (kontras minimal 4,5:1).")}
          <ul style={{ margin: "4px 0 0 18px" }}>
            {adjusted.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <ContrastLine style={shown} L={L} />

      <details className="card-soft" open data-testid="editor-code-panel">
        <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>
          {L("How this screen was built: the OpenUI Lang program", "Cara layar ini dibuat: program OpenUI Lang")}
        </summary>
        <p className="small muted" style={{ margin: "6px 0" }}>
          {L("Each edit rewrites this program; AI Style writes the same program, so you can start from an AI style and edit it by hand.", "Setiap perubahan menulis ulang program ini; Gaya AI menulis program yang sama, jadi kamu bisa mulai dari gaya AI lalu mengeditnya sendiri.")}
        </p>
        <pre className="small" style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "var(--font-mono)", fontSize: 12 }} data-testid="editor-code">
          {program}
        </pre>
      </details>
    </section>
  );
}

/** The contrast of the name and headings colours, as the PDF will draw them. */
function ContrastLine({ style, L }: { style: Editable; L: (en: string, id: string) => string }) {
  const rows: [string, string, string][] = [];
  if (style.text.name?.color) rows.push([L("Name", "Nama"), style.text.name.color, textBackground(style.layout, "name", style.accent)]);
  if (style.text.headings?.color) rows.push([L("Headings", "Judul"), style.text.headings.color, "#ffffff"]);
  if (!rows.length) return null;
  return (
    <div className="small muted" data-testid="editor-contrast">
      {rows.map(([n, c, bg]) => `${n} ${contrast(c, bg).toFixed(1)}:1`).join(" · ")}
    </div>
  );
}
