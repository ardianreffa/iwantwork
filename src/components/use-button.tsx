"use client";

import { useState } from "react";

import { useHonestySources } from "@/components/honest-text";
import { checkHonesty } from "@/lib/honesty";
import { translate } from "@/lib/i18n";
import { spellHints } from "@/lib/spell";
import { useApp } from "@/lib/store";

/**
 * "Pakai" button with the honesty guard: when the text has highlighted words, the first press
 * asks "Kata [x] tidak ada di ceritamu. Ini benar terjadi?" and only "Ya, benar" uses it.
 */
export function UseButton(props: { text: string; on: boolean; disabled?: boolean; onUse: () => void; onUnuse?: () => void }) {
  const lang = useApp((s) => s.lang);
  const sources = useHonestySources();
  const [asking, setAsking] = useState(false);
  const flagged = [...new Set(checkHonesty(props.text, sources).flagged)];
  const t = (k: Parameters<typeof translate>[1], v?: Record<string, string>) => translate(lang, k, v);

  if (asking) {
    return (
      <div className="confirm-pop" role="alertdialog" aria-label={t("honesty.yes")}>
        <p className="small">{t("honesty.confirm", { words: flagged.map((w) => `"${w}"`).join(", ") })}</p>
        <div className="row gap-8">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setAsking(false);
              props.onUse();
            }}
          >
            {t("honesty.yes")}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(false)}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`btn btn-sm ${props.on ? "btn-primary" : "btn-ghost"}`}
      disabled={props.disabled}
      aria-pressed={props.on}
      onClick={() => {
        if (props.on) props.onUnuse?.();
        else if (flagged.length) setAsking(true);
        else props.onUse();
      }}
    >
      {props.on ? t("common.used") : t("common.use")}
    </button>
  );
}

/** Small "did you mean …?" lines under AI text. */
export function SpellLine({ text, onFix }: { text: string; onFix?: (fixed: string, wrong: string) => void }) {
  const lang = useApp((s) => s.lang);
  const sources = useHonestySources();
  const hints = spellHints(text, sources);
  if (!hints.length) return null;
  return (
    <div className="stack gap-4" style={{ marginTop: 4 }}>
      {hints.map((h) => (
        <div key={h.wrong} className="small row gap-8" style={{ color: "var(--warn-ink)" }}>
          <span>{translate(lang, "spell.hint", { wrong: h.wrong, right: h.right })}</span>
          {onFix && (
            <button
              type="button"
              className="link-btn small"
              onClick={() => onFix(text.replace(new RegExp(`(?<![\\p{L}])${h.wrong}(?![\\p{L}])`, "gu"), h.right), h.wrong)}
            >
              {translate(lang, "spell.fix")}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
