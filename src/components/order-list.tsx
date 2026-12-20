"use client";

/**
 * The section order as a list you drag (grab the handle) instead of one-step arrow buttons. It also
 * works from the keyboard: focus a handle, then ↑ / ↓ (Home / End go to the ends). The order stays in
 * the CV data (cv.order); every template, the Edit page and tailored CVs read the same list.
 */
import { useRef, useState } from "react";

import { useT, type I18nKey } from "@/lib/i18n";
import { fixedSections, lockNote, withMovable } from "@/lib/section-lock";
import { useApp } from "@/lib/store";

export function OrderList() {
  const t = useT();
  const cv = useApp((s) => s.cv);
  const updateCv = useApp((s) => s.updateCv);
  const template = useApp((s) => s.template);
  const lang = useApp((s) => s.lang) === "en" ? "en" : "id";
  const items = useRef<(HTMLLIElement | null)[]>([]);
  // while dragging: which section, and where it would land
  const [drag, setDrag] = useState<{ key: string; from: number; to: number } | null>(null);
  const [note, setNote] = useState("");
  if (!cv) return null;
  // sections this template always draws in the same place: first, with a lock, not movable
  const fixed = fixedSections(template).filter((k) => cv.order.includes(k));
  const movable = cv.order.filter((k) => !fixed.includes(k));
  const order = [...fixed, ...movable];
  const first = fixed.length; // the first index that can move
  const name = (k: string) => t(`section.${k}` as I18nKey);

  const moveTo = (from: number, to: number) => {
    to = Math.max(first, to);
    if (from === to || from < first || to >= order.length) return;
    updateCv((x) => {
      const m = x.order.filter((k) => !fixed.includes(k));
      const [k] = m.splice(from - first, 1);
      m.splice(to - first, 0, k);
      return { ...x, order: withMovable(x.order, fixed, m) };
    });
  };
  const targetAt = (y: number) => {
    let to = order.length - 1;
    for (let i = first; i < order.length; i++) {
      const r = items.current[i]?.getBoundingClientRect();
      if (r && y < r.top + r.height / 2) {
        to = i;
        break;
      }
    }
    return to;
  };
  return (
    <>
      <ol className="order-list" data-dragging={drag ? "1" : "0"}>
        {order.map((k, i) => {
          if (i < first)
            return (
              <li key={k} ref={(el) => void (items.current[i] = el)} className="locked" data-section={k} data-locked="1">
                <span>{name(k)}</span>
                <span className="lock-icon" role="img" aria-label={lang === "en" ? "Locked in this template" : "Terkunci di template ini"} title={lang === "en" ? "Locked in this template" : "Terkunci di template ini"} data-testid={`order-lock-${k}`}>
                  🔒
                </span>
              </li>
            );
          const shown = drag && drag.key === k;
          // a line where the dragged section would land
          const line = drag && drag.to === i && drag.from !== i ? (drag.to < drag.from ? "before" : "after") : undefined;
          return (
            <li key={k} ref={(el) => void (items.current[i] = el)} className={`${shown ? "dragging" : ""} ${line ? `drop-${line}` : ""}`} data-section={k}>
              <span>{name(k)}</span>
              <button
                type="button"
                className="drag-handle"
                aria-label={t("design.orderMove", { s: name(k) })}
                title={t("design.orderMove", { s: name(k) })}
                data-testid={`order-handle-${k}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  setDrag({ key: k, from: i, to: i });
                }}
                onPointerMove={(e) => drag && setDrag({ ...drag, to: targetAt(e.clientY) })}
                onPointerUp={() => {
                  if (drag) {
                    moveTo(drag.from, drag.to);
                    setNote(t("design.orderMoved", { s: name(k), n: String(drag.to + 1) }));
                  }
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : e.key === "Home" ? first : e.key === "End" ? order.length - 1 : null;
                  if (to === null) return;
                  e.preventDefault();
                  if (to < first || to >= order.length || to === i) return;
                  moveTo(i, to);
                  setNote(t("design.orderMoved", { s: name(k), n: String(to + 1) }));
                  // keep the keyboard on the same section after it moved
                  setTimeout(() => (document.querySelector(`[data-testid="order-handle-${k}"]`) as HTMLElement | null)?.focus(), 0);
                }}
              >
                ⠿
              </button>
            </li>
          );
        })}
      </ol>
      {fixed.length > 0 && (
        <p className="small muted" style={{ margin: 0 }} data-testid="order-lock-note">
          🔒 {lockNote(template, lang)}
        </p>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {note}
      </span>
    </>
  );
}
