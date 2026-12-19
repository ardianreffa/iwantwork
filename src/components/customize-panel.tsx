"use client";

import { type CvCustom, DEFAULT_FONT, isAts, DEFAULT_NAME_ALIGN, DENSITIES, FONT_CHOICES, NAME_TEMPLATES, SIDE_TEMPLATES, SIZES, paperFor, PAPERS } from "@/lib/cv-style";
import { type I18nKey, useT } from "@/lib/i18n";
import { type TemplateId, useApp } from "@/lib/store";

import type { FitInfo } from "./pdf/pdf-preview";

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

/**
 * "Customize": font pairing, text size, spacing, sidebar side and name position for the chosen
 * template, plus the section order. Choices are stored per template in the browser.
 */
export function CustomizePanel({ template, fit: info, showOrder, fontByAi = false }: { template: TemplateId; fit: FitInfo; showOrder: boolean; fontByAi?: boolean }) {
  const fit = info.fit;
  const t = useT();
  const saved = useApp((s) => s.customs[template]);
  const setCustom = useApp((s) => s.setCustom);
  const cv = useApp((s) => s.cv);
  const updateCv = useApp((s) => s.updateCv);
  const c: CvCustom = saved ?? {};
  const paperChosen = useApp((s) => s.paper);
  const format = useApp((s) => s.format);
  const setPaper = useApp((s) => s.setPaper);
  const set = (patch: CvCustom) => setCustom(template, { ...c, ...patch });

  const move = (i: number, dir: -1 | 1) =>
    updateCv((x) => {
      const order = [...x.order];
      const j = i + dir;
      if (j < 0 || j >= order.length) return x;
      [order[i], order[j]] = [order[j], order[i]];
      return { ...x, order };
    });

  return (
    <section className="card stack gap-12 customize" data-testid="customize">
      <div className="row gap-8" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 className="h3">{t("design.customize")}</h2>
        {saved && Object.keys(saved).length > 0 && (
          <button type="button" className="link-btn small" onClick={() => setCustom(template, {})} data-testid="customize-reset">
            {t("design.reset")}
          </button>
        )}
      </div>
      <p className="small muted" style={{ marginTop: -6 }}>
        {t("design.customizeHint")}
      </p>
      {!fontByAi && <Choice label={t("design.font")} testid="opt-font" value={c.font ?? DEFAULT_FONT[template]} options={FONT_CHOICES(template)} name={(o) => t(`font.${o}` as I18nKey)} onPick={(font) => set({ font })} />}
      <Choice label={t("design.size")} testid="opt-size" value={c.size ?? "m"} options={SIZES} name={(o) => t(`size.${o}` as I18nKey)} onPick={(size) => set({ size })} />
      <Choice label={t("design.paper")} testid="opt-paper" value={paperFor(paperChosen, format)} options={PAPERS} name={(o) => t(`paper.${o}` as I18nKey)} onPick={(p) => setPaper(p === paperFor(null, format) ? null : p)} />
      <Choice label={t("design.density")} testid="opt-density" value={c.density ?? "normal"} options={DENSITIES} name={(o) => t(`density.${o}` as I18nKey)} onPick={(density) => set({ density })} />
      {SIDE_TEMPLATES.includes(template) && (
        <Choice label={t("design.side")} testid="opt-side" value={c.side ?? "left"} options={["left", "right"]} name={(o) => t(`side.${o}` as I18nKey)} onPick={(side) => set({ side })} />
      )}
      {NAME_TEMPLATES.includes(template) && (
        <Choice
          label={t("design.nameAlign")}
          testid="opt-name"
          value={c.nameAlign ?? DEFAULT_NAME_ALIGN(template)}
          options={["left", "center"]}
          name={(o) => t(`align.${o}` as I18nKey)}
          onPick={(nameAlign) => set({ nameAlign })}
        />
      )}
      {!isAts(template) && (
        <Choice
          label={t("design.qr")}
          testid="opt-qr"
          value={c.qr === false ? "off" : "on"}
          options={["on", "off"]}
          name={(o) => t(o === "on" ? "design.qrOn" : "design.qrOff")}
          onPick={(o) => set({ qr: o === "off" ? false : undefined })}
        />
      )}
      <Choice
        label={t("design.onePage")}
        testid="opt-onepage"
        value={c.onePage ? "on" : "off"}
        options={["off", "on"]}
        name={(o) => t(o === "on" ? "design.onePageOn" : "design.onePageOff")}
        onPick={(o) => set({ onePage: o === "on" || undefined })}
      />
      {fit < 1 && (
        <div className="small flag-note" data-testid="fit-note">
          {t("design.fitNote", { p: String(Math.round(fit * 100)) })}
        </div>
      )}
      {info.onePageMissed && (
        <div className="small notice notice-warn" data-testid="onepage-missed">
          {t("design.onePageMissed", { n: String(info.pages) })}
        </div>
      )}
      {showOrder && cv && (
        <div className="stack gap-4" data-testid="opt-order">
          <span className="small custom-label">{t("design.order")}</span>
          <ol className="order-list">
            {cv.order.map((k, i) => (
              <li key={k}>
                <span>{t(`section.${k}` as I18nKey)}</span>
                <span className="row gap-4">
                  <button type="button" className="icon-btn" aria-label={`↑ ${t(`section.${k}` as I18nKey)}`} disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button type="button" className="icon-btn" aria-label={`↓ ${t(`section.${k}` as I18nKey)}`} disabled={i === cv.order.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
