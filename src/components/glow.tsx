"use client";

import { useEffect, useRef } from "react";

/**
 * Slow, breathing blue light behind a dark section: three radial gradients drifting on CSS
 * keyframes, plus (optionally) a soft light that follows the mouse with a lag.
 * No video, no library. Everything stops with prefers-reduced-motion (see app.css).
 */
export function Glow({ follow = false }: { follow?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!follow || !el || !host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = host.getBoundingClientRect();
        el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
        el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
      });
    };
    host.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener("pointermove", move);
    };
  }, [follow]);
  return (
    <div ref={ref} className="glow" aria-hidden>
      <span className="g1" />
      <span className="g2" />
      <span className="g3" />
      {follow && <span className="gf" />}
    </div>
  );
}
