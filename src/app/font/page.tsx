import type { Metadata } from "next";

import { DISPLAY_CHOICE, DISPLAY_FONTS } from "@/lib/display-font";

import { displayFonts } from "../display-fonts";

export const metadata: Metadata = { title: "Pilih font · iwantwork" };

/** Temporary page: compare the four free (OFL) display-font candidates. */
export default function FontPage() {
  return (
    <main style={{ background: "#000", color: "#fff", minHeight: "100vh", padding: "64px 48px 96px" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <div className="mono-label" style={{ color: "#c9ccd3", borderColor: "rgba(255,255,255,.16)", background: "transparent" }}>
          pilih font · choose a font
        </div>
        <p style={{ color: "#a5a8b0", marginTop: 16, maxWidth: 640, lineHeight: 1.55 }}>
          Empat font gratis (lisensi OFL) yang paling mirip TWK Everett. Pilih nomornya, lalu font itu dipakai untuk logo, semua judul
          besar, dan nama di CV. Sekarang terpasang: <strong style={{ color: "#fff" }}>{DISPLAY_CHOICE}</strong>.
        </p>
        {(Object.keys(DISPLAY_FONTS) as unknown as (keyof typeof DISPLAY_FONTS)[]).map((n) => {
          const f = displayFonts[n];
          return (
            <section
              key={n}
              data-font={n}
              style={{ borderTop: "1px solid rgba(255,255,255,.12)", padding: "48px 0", display: "grid", gridTemplateColumns: "120px 1fr", gap: 32 }}
            >
              <div style={{ fontFamily: "var(--font-mono)", color: "#8cc4ff" }}>
                <div style={{ fontSize: 56, lineHeight: 1 }}>{String(n).padStart(2, "0")}</div>
                <div style={{ fontSize: 12, color: "#a5a8b0", marginTop: 8 }}>{DISPLAY_FONTS[n].name}</div>
              </div>
              <div style={{ fontFamily: f.style.fontFamily }}>
                <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.04em" }}>
                  iwant<span style={{ color: "#298dff" }}>work</span>
                </div>
                <div style={{ fontSize: "clamp(48px, 7vw, 104px)", fontWeight: 500, letterSpacing: "-0.045em", lineHeight: 0.98, marginTop: 24, textWrap: "balance" }}>
                  Your CV,
                  <br />
                  <span style={{ color: "#8cc4ff" }}>then your job.</span>
                </div>
                <div style={{ fontSize: 40, fontWeight: 500, letterSpacing: "-0.035em", marginTop: 24, color: "#d6d8de" }}>
                  CV-mu, lalu pekerjaanmu. 0123456789
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
