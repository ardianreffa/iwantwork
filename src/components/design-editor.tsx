"use client";

/**
 * Design editor, side panel (creative templates only). It edits the SAME OpenUI Lang program as
 * AI Style: fonts and colours become TextStyle(...) in the StyleCard program, the reader
 * (styleFromProgram) checks it again, and the PDF is drawn from it. Shapes and the QR code are
 * edited on the page itself (PageEditor). The panel "How this screen was built" shows the program
 * changing with every edit.
 */
import { useEffect } from "react";

import { type EditorFont, programFromStyle } from "@/lib/ai-style";
import { isAts } from "@/lib/cv-style";
import { AiEditBox } from "./ai-edit-box";
import { type Adjust, type Editable, redo, resetDesign, undo, useDesignUi, useEditable } from "@/lib/design-edit";
import { cancelLater } from "@/lib/later";
import { type TemplateId, useApp } from "@/lib/store";

export const FONT_NAMES: Record<EditorFont, string> = {
  display: "Host Grotesk",
  serif: "Noto Serif",
  sans: "Noto Sans",
  tinos: "Tinos (Times)",
  arimo: "Arimo (Arial)",
  carlito: "Carlito (Calibri)",
};

/** Undo, Redo and Reset (also shown above the page editor). */
export function HistoryButtons({ L, where }: { L: (en: string, id: string) => string; where: "panel" | "page" }) {
  const past = useDesignUi((s) => s.past.length);
  const future = useDesignUi((s) => s.future.length);
  const has = useApp((s) => !!s.aiStyle);
  const id = (x: string) => (where === "panel" ? x : `${x}-page`);
  return (
    <span className="row gap-8 wrap" style={{ alignItems: "center" }}>
      <button type="button" className="btn btn-ghost btn-sm" onClick={undo} disabled={!past} data-testid={id("undo")}>
        ↶ {L("Undo", "Urungkan")}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={redo} disabled={!future} data-testid={id("redo")}>
        ↷ {L("Redo", "Ulangi")}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={resetDesign} disabled={!has} data-testid={id("reset-design")}>
        {L("Reset to template", "Atur ulang ke template")}
      </button>
    </span>
  );
}

/** "The name colour was darkened a little so it stays readable" + before → after swatches. */
export function AdjustNotes({ L }: { L: (en: string, id: string) => string }) {
  const adjust = useDesignUi((s) => s.adjust);
  if (!adjust.length) return null;
  const sw = (c: string) => <span aria-hidden style={{ display: "inline-block", width: 14, height: 14, borderRadius: 3, background: c, border: "1px solid #d7dae0", verticalAlign: "-2px" }} />;
  const line = (a: Adjust) => {
    if (a.what === "shape")
      return L(
        `Shape ${(a.index ?? 0) + 1} is behind text, so it was made paler (${Math.round(Number(a.before) * 100)}% → ${Math.round(Number(a.after) * 100)}%) to keep the text readable.`,
        `Bentuk ${(a.index ?? 0) + 1} ada di belakang teks, jadi dibuat lebih pucat (${Math.round(Number(a.before) * 100)}% → ${Math.round(Number(a.after) * 100)}%) agar teks tetap terbaca.`,
      );
    const who = { name: L("The name colour", "Warna nama"), headings: L("The heading colour", "Warna judul"), accent: L("The accent colour", "Warna aksen") }[a.what];
    if (a.ratio !== undefined) {
      const r = L(a.ratio.toFixed(1), a.ratio.toFixed(1).replace(".", ","));
      return L(`${who} is your choice and stays as it is, but its contrast here is only ${r}:1 (4.5:1 reads well): it may be hard to read.`, `${who} pilihanmu dan tidak diubah, tapi kontrasnya di sini hanya ${r}:1 (4,5:1 mudah dibaca): mungkin sulit dibaca.`);
    }
    return a.lighter ? L(`${who} was lightened a little so it stays readable`, `${who} dicerahkan sedikit agar tetap terbaca`) : L(`${who} was darkened a little so it stays readable`, `${who} digelapkan sedikit agar tetap terbaca`);
  };
  return (
    <div className="notice small stack gap-4" data-testid="editor-contrast-note">
      {adjust.map((a, i) => (
        <span key={i} className="row gap-8" style={{ alignItems: "center" }}>
          <span>{line(a)}</span>
          {a.what !== "shape" && a.ratio === undefined && (
            <span className="row gap-4" style={{ alignItems: "center" }} data-testid="adjust-swatches">
              {sw(a.before)} → {sw(a.after)}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

export function DesignEditor() {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const template = useApp((s) => s.template) as TemplateId;
  const { shown } = useEditable();
  useEffect(() => () => cancelLater("design-edit"), []);

  if (isAts(template) || !shown) {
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

  const program = programFromStyle(shown);

  return (
    <section className="card stack gap-16" data-testid="design-editor" data-locked="0">
      <div className="row gap-8 wrap" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="mono-label">{L("Design editor", "Editor desain")}</div>
        <HistoryButtons L={L} where="panel" />
      </div>
      <p className="small muted" style={{ marginTop: -8 }}>
        {L("Fonts, sizes and colours are in the toolbar above the preview; shapes and the QR code right on the page. Text stays real text.", "Huruf, ukuran, dan warna ada di toolbar di atas pratinjau; bentuk dan QR langsung di halaman. Teks tetap teks asli.")}
      </p>

      <AiEditBox shown={shown} />

      <AdjustNotes L={L} />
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

/** "Name contrast: good ✓" or "adjusted" (no ratios, no hex codes). */
function ContrastLine({ style, L }: { style: Editable; L: (en: string, id: string) => string }) {
  const adjust = useDesignUi((s) => s.adjust);
  const low = (style as { lowContrast?: { target: string }[] }).lowContrast ?? [];
  const rows: [string, "low" | "adj" | "ok"][] = [];
  const state = (t: "name" | "headings") => (low.some((x) => x.target === t) ? "low" : adjust.some((a) => a.what === t && a.ratio === undefined) ? "adj" : "ok");
  if (style.text.name?.color) rows.push([L("Name contrast", "Kontras nama"), state("name")]);
  if (style.text.headings?.color) rows.push([L("Heading contrast", "Kontras judul"), state("headings")]);
  if (!rows.length) return null;
  return (
    <div className="small" data-testid="editor-contrast">
      {rows.map(([n, st]) => (
        <span key={n} style={{ marginRight: 16 }} data-state={st}>
          {n}: {st === "low" ? L("low ⚠ (your colour is kept)", "rendah ⚠ (warnamu tetap dipakai)") : st === "adj" ? L("adjusted", "disesuaikan") : L("good ✓", "baik ✓")}
        </span>
      ))}
    </div>
  );
}
