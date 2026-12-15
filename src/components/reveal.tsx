"use client";

import { useEffect, useRef } from "react";

/**
 * Gently brings its children in when they scroll into view, once.
 * `dissolve`: the text appears from left to right (a sliding gradient mask) instead of fading up.
 * Both are off with prefers-reduced-motion (see app.css).
 */
export function Reveal({ children, delay = 0, dissolve = false }: { children: React.ReactNode; delay?: number; dissolve?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            el.classList.add("in");
            io.disconnect();
          }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={dissolve ? "dissolve" : "reveal"} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
