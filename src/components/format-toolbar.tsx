"use client";

/**
 * The format toolbar above the preview (like a word processor's): pick WHAT you format (name, section
 * headings, body text), then its font, size, colour; plus the accent colour and a compact "⋯ Page"
 * menu (paper, spacing, sidebar side, QR code, fit to one page). Creative templates edit the OpenUI
 * Lang design program (TextStyle), the same one AI Style and "Change with AI" write; ATS templates
 * only get the standard choices (font, size, the name's place) and no program.
 */
import { useEffect, useRef, useState } from "react";

import { ALIGN_SUPPORT, ALIGN_WHY, type Align, BODY_ALIGNS, EDITOR_FONTS, type EditorFont, NAME_SIZE, type TextStyles, type Weight } from "@/lib/ai-style";
import { type CvCustom, DEFAULT_FONT, DEFAULT_NAME_ALIGN, DENSITIES, FONT_CHOICES, isAts, NAME_TEMPLATES, paperFor, PAPERS, SIDE_TEMPLATES, SIZES } from "@/lib/cv-style";
import { commit, useDesignUi, useEditable } from "@/lib/design-edit";
import { type I18nKey, useT } from "@/lib/i18n";
import { type TemplateId, useApp } from "@/lib/store";

import { FONT_NAMES } from "./design-editor";
import type { FitInfo } from "./pdf/pdf-preview";

type Target = "name" | "headings" | "body";

const drop = <T extends object>(o: T | undefined, key: keyof T) => {
  if (!o) return undefined;
  const c = { ...o };
  delete c[key];
  return Object.keys(c).length ? c : undefined;
};

/** One row of choices: all options visible, the active one blue. */
function Choice<T extends string>(props: { label: string; value: T; options: T[]; name: (o: T) => string; onPick: (o: T) => void; testid: string }) {
  return (
    <div className="custom-row" role="radiogroup" aria-label={props.label} data-testid={props.testid}>
      <span className="small custom-label">{props.label}</span>
      <div className="seg">
        {props.options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={props.value === o} className={props.value === o ? "on" : ""} data-value={o} onClick={() => props.onPick(o)}>
            {props.name(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "⋯ Page": paper, spacing, side, QR, fit to one page, and back to the start. */
function PageMenu({ template }: { template: TemplateId }) {
  const t = useT();
  const saved = useApp((s) => s.customs[template]);
  const setCustom = useApp((s) => s.setCustom);
  const paperChosen = useApp((s) => s.paper);
  const format = useApp((s) => s.format);
  const setPaper = useApp((s) => s.setPaper);
  const c: CvCustom = saved ?? {};
  const set = (patch: CvCustom) => setCustom(template, { ...c, ...patch });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // closes on Escape or a click outside
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="tb-menu-wrap" ref={box}>
      <button type="button" className={`chip ${open ? "on" : ""}`} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="tb-menu">
        ⋯ {t("design.menuPage")}
      </button>
      {open && (
        <div className="tb-menu card stack gap-12" role="dialog" aria-label={t("design.menuPage")} data-testid="tb-menu-panel">
          <Choice label={t("design.paper")} testid="opt-paper" value={paperFor(paperChosen, format)} options={PAPERS} name={(o) => t(`paper.${o}` as I18nKey)} onPick={(p) => setPaper(p === paperFor(null, format) ? null : p)} />
          <Choice label={t("design.density")} testid="opt-density" value={c.density ?? "normal"} options={DENSITIES} name={(o) => t(`density.${o}` as I18nKey)} onPick={(density) => set({ density })} />
          {SIDE_TEMPLATES.includes(template) && <Choice label={t("design.side")} testid="opt-side" value={c.side ?? "left"} options={["left", "right"]} name={(o) => t(`side.${o}` as I18nKey)} onPick={(side) => set({ side })} />}
          {!isAts(template) && (
            <Choice label={t("design.qr")} testid="opt-qr" value={c.qr === false ? "off" : "on"} options={["on", "off"]} name={(o) => t(o === "on" ? "design.qrOn" : "design.qrOff")} onPick={(o) => set({ qr: o === "off" ? false : undefined })} />
          )}
          <Choice label={t("design.onePage")} testid="opt-onepage" value={c.onePage ? "on" : "off"} options={["off", "on"]} name={(o) => t(o === "on" ? "design.onePageOn" : "design.onePageOff")} onPick={(o) => set({ onePage: o === "on" || undefined })} />
          {saved && Object.keys(saved).length > 0 && (
            <button type="button" className="link-btn small" style={{ alignSelf: "flex-start" }} onClick={() => setCustom(template, {})} data-testid="customize-reset">
              {t("design.reset")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function FormatToolbar({ template, fit }: { template: TemplateId; fit: FitInfo }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const { shown } = useEditable();
  const saved = useApp((s) => s.customs[template]);
  const setCustom = useApp((s) => s.setCustom);
  const target = useDesignUi((s) => s.textTarget);
  const setTarget = useDesignUi((s) => s.setTextTarget);
  const c: CvCustom = saved ?? {};
  const set = (patch: CvCustom) => setCustom(template, { ...c, ...patch });
  const ats = isAts(template);

  const sizePick = (
    <select className="input tb-select" value={c.size ?? "m"} onChange={(e) => set({ size: e.target.value as CvCustom["size"] })} aria-label={t("design.size")} data-testid="tb-size-global" title={t("design.size")}>
      {SIZES.map((o) => (
        <option key={o} value={o}>
          {t(`size.${o}` as I18nKey)}
        </option>
      ))}
    </select>
  );

  let body: React.ReactNode;
  if (ats || !shown) {
    // ATS: standard office fonts, text size, where the name sits; no design program
    body = (
      <>
        <select className="input tb-select" value={c.font ?? DEFAULT_FONT[template]} onChange={(e) => set({ font: e.target.value as CvCustom["font"] })} aria-label={t("design.font")} data-testid="tb-font" title={t("design.font")}>
          {FONT_CHOICES(template).map((o) => (
            <option key={o} value={o}>
              {t(`font.${o}` as I18nKey)}
            </option>
          ))}
        </select>
        {sizePick}
        {NAME_TEMPLATES.includes(template) && (
          <Choice label={t("design.nameAlign")} testid="opt-name" value={c.nameAlign ?? DEFAULT_NAME_ALIGN(template)} options={["left", "center"]} name={(o) => t(`align.${o}` as I18nKey)} onPick={(nameAlign) => set({ nameAlign })} />
        )}
      </>
    );
  } else {
    const text: TextStyles = shown.text;
    const cur = text[target] ?? {};
    const setText = (fn: (x: TextStyles) => TextStyles, wait = 0) => commit({ ...shown, text: fn({ ...shown.text }) }, wait);
    const patch = (p: Partial<{ font: EditorFont | undefined; size: number | undefined; color: string | undefined; align: string | undefined; weight: Weight | undefined }>) =>
      setText((x) => {
        let v = { ...(x[target] ?? {}) } as Record<string, unknown>;
        for (const [k, val] of Object.entries(p)) {
          if (val === undefined) v = (drop(v, k as never) ?? {}) as Record<string, unknown>;
          else v[k] = val;
        }
        return { ...x, [target]: Object.keys(v).length ? v : undefined };
      }, "color" in p && p.color ? 300 : 0);
    const nameSize = (cur as { size?: number }).size;
    // pressed = bold now: what was chosen, else the template's own look (accentgrid draws light type)
    const bold = (cur as { weight?: Weight }).weight ? (cur as { weight?: Weight }).weight === "bold" : shown.layout !== "accentgrid";
    body = (
      <>
        <select className="input tb-select" value={cur.font ?? ""} onChange={(e) => patch({ font: (e.target.value || undefined) as EditorFont | undefined })} aria-label={L("Font", "Huruf")} data-testid="tb-font" title={L("Font", "Huruf")}>
          <option value="">{L("Template font", "Huruf bawaan template")}</option>
          {EDITOR_FONTS.map((f) => (
            <option key={f} value={f}>
              {FONT_NAMES[f]}
            </option>
          ))}
        </select>
        {target === "name" ? (
          <span className="tb-size" role="group" aria-label={L("Name size", "Ukuran nama")}>
            <button type="button" className="chip" onClick={() => patch({ size: Math.max(NAME_SIZE.min, (nameSize ?? 32) - 2) })} aria-label={L("Smaller", "Perkecil")} data-testid="tb-size-down">
              −
            </button>
            <input type="number" className="input tb-num" min={NAME_SIZE.min} max={NAME_SIZE.max} step={1} value={nameSize ?? ""} placeholder={L("auto", "bawaan")} onChange={(e) => patch({ size: e.target.value ? Number(e.target.value) : undefined })} data-testid="tb-size" aria-label={L("Name size in points", "Ukuran nama dalam pt")} />
            <button type="button" className="chip" onClick={() => patch({ size: Math.min(NAME_SIZE.max, (nameSize ?? 32) + 2) })} aria-label={L("Larger", "Perbesar")} data-testid="tb-size-up">
              +
            </button>
            <span className="small muted">pt</span>
          </span>
        ) : (
          sizePick
        )}
        {target !== "body" ? (
          <span className="tb-color">
            <input type="color" value={(cur as { color?: string }).color ?? (target === "name" && shown.layout === "sidebar" ? "#ffffff" : "#151515")} onChange={(e) => patch({ color: e.target.value })} aria-label={L("Colour", "Warna")} data-testid="tb-color" title={L("Colour", "Warna")} />
            {(cur as { color?: string }).color && (
              <button type="button" className="link-btn small" onClick={() => patch({ color: undefined })} data-testid="tb-color-clear">
                {L("template colour", "warna bawaan")}
              </button>
            )}
          </span>
        ) : (
          <span className="small muted">{L("ink (fixed)", "tinta (tetap)")}</span>
        )}
        {target !== "body" && (
          <button type="button" className={`chip tb-bold ${bold ? "on" : ""}`} aria-pressed={bold} onClick={() => patch({ weight: bold ? "regular" : "bold" })} title={L("Bold", "Tebal")} aria-label={L("Bold", "Tebal")} data-testid="tb-bold">
            <b>B</b>
          </button>
        )}
        <span className="seg" role="radiogroup" aria-label={L("Alignment", "Perataan")} data-testid="tb-align">
          {(target === "body" ? BODY_ALIGNS : ALIGN_SUPPORT[shown.layout][target]).map((a) => (
            <button key={a} type="button" role="radio" aria-checked={(cur.align ?? (target === "body" ? "left" : null)) === a} className={(cur.align ?? (target === "body" ? "left" : null)) === a ? "on" : ""} data-value={a} onClick={() => patch({ align: cur.align === a || (target === "body" && a === "left") ? undefined : a })} data-testid={`tb-align-${a}`} title={L(a === "justify" ? "Justified" : `Align ${a}`, a === "justify" ? "Rata kiri-kanan" : a === "left" ? "Rata kiri" : a === "center" ? "Rata tengah" : "Rata kanan")}>
              {a === "left" ? "⇤" : a === "center" ? "↔" : a === "right" ? "⇥" : "☰"}
            </button>
          ))}
          {target !== "body" &&
            (["left", "center", "right"] as Align[])
              .filter((a) => !ALIGN_SUPPORT[shown.layout][target].includes(a))
              .map((a) => (
                <button key={`off-${a}`} type="button" role="radio" aria-checked={false} disabled data-testid={`tb-align-${a}`} data-value={a} title={`${L("Not possible in this design", "Tidak bisa di desain ini")}: ${ALIGN_WHY[shown.layout][target]?.[lang === "en" ? 0 : 1] ?? ""}`}>
                  {a === "left" ? "⇤" : a === "center" ? "↔" : "⇥"}
                </button>
              ))}
        </span>
        <span className="tb-color" title={L("Accent: rules, dates and shapes", "Aksen: garis, tanggal, dan bentuk")}>
          <span className="small muted">{L("Accent", "Aksen")}</span>
          <input type="color" value={shown.accent} onChange={(e) => commit({ ...shown, accent: e.target.value }, 300)} aria-label={L("Accent colour", "Warna aksen")} data-testid="tb-accent" />
        </span>
      </>
    );
  }

  return (
    <div className="tb stack gap-4" data-testid="format-toolbar" data-ats={ats ? "1" : "0"}>
      <div className="row gap-8 wrap tb-row">
        {!ats && shown && (
          <span className="seg" role="radiogroup" aria-label={L("What to format", "Yang diformat")} data-testid="tb-target">
            {(["name", "headings", "body"] as Target[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={target === k} className={target === k ? "on" : ""} data-value={k} onClick={() => setTarget(k)} data-testid={`tb-target-${k}`}>
                {k === "name" ? L("Name", "Nama") : k === "headings" ? L("Headings", "Judul bagian") : L("Body", "Isi")}
              </button>
            ))}
          </span>
        )}
        {body}
        <PageMenu template={template} />
      </div>
      {fit.fit < 1 && (
        <div className="small flag-note" data-testid="fit-note">
          {t("design.fitNote", { p: String(Math.round(fit.fit * 100)) })}
        </div>
      )}
      {fit.onePageMissed && (
        <div className="small notice notice-warn" data-testid="onepage-missed">
          {t("design.onePageMissed", { n: String(fit.pages) })}
        </div>
      )}
    </div>
  );
}
