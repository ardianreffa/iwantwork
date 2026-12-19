"use client";

/**
 * The section order as a list you drag (grab the handle) instead of one-step arrow buttons. It also
 * works from the keyboard: focus a handle, then ↑ / ↓ (Home / End go to the ends). The order stays in
 * the CV data (cv.order); every template, the Edit page and tailored CVs read the same list.
 */
import { useRef, useState } from "react";

import { useT, type I18nKey } from "@/lib/i18n";
import { useApp } from "@/lib/store";

export function OrderList() {
  const t = useT();
  const cv = useApp((s) => s.cv);
  const updateCv = useApp((s) => s.updateCv);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  // while dragging: which section, and where it would land
  const [drag, setDrag] = useState<{ key: string; from: number; to: number } | null>(null);
  const [note, setNote] = useState("");
  if (!cv) return null;
  const order = cv.order;
  const name = (k: string) => t(`section.${k}` as I18nKey);

  const moveTo = (from: number, to: number) => {
    if (from === to || to < 0 || to >= order.length) return;
    updateCv((x) => {
      const o = [...x.order];
      const [k] = o.splice(from, 1);
      o.splice(to, 0, k);
      return { ...x, order: o };
    });
  };
  const targetAt = (y: number) => {
    let to = order.length - 1;
    for (let i = 0; i < order.length; i++) {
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
                  const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? order.length - 1 : null;
                  if (to === null) return;
                  e.preventDefault();
                  if (to < 0 || to >= order.length || to === i) return;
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
      <span className="sr-only" role="status" aria-live="polite">
        {note}
      </span>
    </>
  );
}
