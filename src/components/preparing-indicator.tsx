"use client";

import { useEffect, useState } from "react";

import { useApp } from "@/lib/store";

// Shown while the AI is still thinking and nothing can be drawn yet.
// The messages rotate so a 10-20 second wait doesn't look frozen.
const STEPS = {
  id: ["Sedang menyiapkan…", "Membaca permintaanmu…", "Menyusun tampilan…", "Hampir siap…"],
  en: ["Getting ready…", "Reading your request…", "Building the screen…", "Almost there…"],
};

export function PreparingIndicator() {
  const [seconds, setSeconds] = useState(0);
  const lang = useApp((s) => s.lang);
  const steps = STEPS[lang === "en" ? "en" : "id"];
  const step = Math.min(steps.length - 1, Math.floor(seconds / 4));

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div role="status" aria-live="polite" style={{ padding: "8px 4px" }}>
      <style>{`
        @keyframes iww-shimmer { 0% { background-position: -400px 0 } 100% { background-position: 400px 0 } }
        @keyframes iww-dot { 0%, 80%, 100% { opacity: .2; transform: translateY(0) } 40% { opacity: 1; transform: translateY(-3px) } }
        .iww-skel { border-radius: 10px; background: linear-gradient(90deg, #eef0f3 25%, #f8f9fb 50%, #eef0f3 75%); background-size: 800px 100%; animation: iww-shimmer 1.4s linear infinite; }
        .iww-dot { display: inline-block; width: 6px; height: 6px; margin-left: 3px; border-radius: 50%; background: #298dff; animation: iww-dot 1.2s infinite ease-in-out; }
        @media (prefers-reduced-motion: reduce) { .iww-skel, .iww-dot { animation: none; } }
      `}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, color: "#0b4f9c", marginBottom: 14 }}>
        <span>{steps[step]}</span>
        <span aria-hidden>
          <span className="iww-dot" />
          <span className="iww-dot" style={{ animationDelay: ".15s" }} />
          <span className="iww-dot" style={{ animationDelay: ".3s" }} />
        </span>
        <span style={{ marginLeft: "auto", fontWeight: 400, fontSize: 12, color: "#98a2b3" }}>{seconds} {lang === "en" ? "s" : "dtk"}</span>
      </div>
      <div className="iww-skel" style={{ height: 22, width: "45%", marginBottom: 12 }} />
      <div className="iww-skel" style={{ height: 14, width: "80%", marginBottom: 8 }} />
      <div className="iww-skel" style={{ height: 14, width: "65%", marginBottom: 18 }} />
      <div className="iww-skel" style={{ height: 120, width: "100%" }} />
    </div>
  );
}
