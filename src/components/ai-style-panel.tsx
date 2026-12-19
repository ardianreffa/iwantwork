"use client";

/**
 * "AI Style" on the design page (creative templates only). The user types a wish ("bolder,
 * green tones"); the AI writes an OpenUI Lang program from the design components; the OpenUI
 * renderer shows it as a style card with "Use this style", "Try another style" and "Back to the
 * original template". The PDF preview reads the SAME saved program with styleFromProgram.
 */
import { useEffect, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AiStyleContext } from "@/components/genui/ai-style";
import { styleFromProgram, styleSummary, wishChangesLayout } from "@/lib/ai-style";
import { DEFAULT_FONT, isAts } from "@/lib/cv-style";
import { type TemplateId, useApp } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";

/** A short signature of a string (FNV-1a), for cache keys only. */
function sig(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

export function AiStylePanel({ names, jobTypes }: { names: Record<string, string>; jobTypes: string[] }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const template = useApp((s) => s.template);
  const accent = useApp((s) => s.accent);
  const font = useApp((s) => s.customs[s.template]?.font ?? DEFAULT_FONT[s.template]);
  const saved = useApp((s) => s.aiStyle);
  const setAiStyle = useApp((s) => s.setAiStyle);
  const setTemplate = useApp((s) => s.setTemplate);
  const cv = useApp((s) => s.cv);
  const ai = useAiScreen(saved?.program ?? "");
  const [wish, setWish] = useState(saved?.wish ?? "");
  const [avoid, setAvoid] = useState<string[]>([]);
  const ats = isAts(template as TemplateId);
  // "AI Style" on the one-click CV screen opens /design#ai-style
  useEffect(() => {
    if (window.location.hash === "#ai-style") setTimeout(() => document.getElementById("ai-style")?.scrollIntoView({ block: "start" }), 300);
  }, []);

  // The layout follows the user's template unless the wish asks for another one.
  const asked = wish.trim() || saved?.wish || "";
  const force = wishChangesLayout(asked) ? undefined : (template as TemplateId);
  // cvKey: only for the screen cache (a new template or a changed CV is a new request); the server ignores it
  const cvKey = sig(JSON.stringify([cv?.headline, cv?.experiences.map((e) => e.role), cv?.skills.length]));
  const body = (wishText: string, avoidList: string[]) => ({ task: "cv-style", lang, wish: wishText, current: { template, accent, font }, jobTypes, avoid: avoidList, cvKey });
  const make = () => {
    const w = wish.trim();
    if (!w || ai.streaming) return;
    setAvoid([]);
    void ai.run(body(w, []), w);
  };
  const another = () => {
    const now = styleFromProgram(ai.program);
    const next = now ? [...avoid, styleSummary(now)].slice(-4) : avoid;
    setAvoid(next);
    const w = wish.trim() || saved?.wish || "";
    if (w) void ai.run(body(w, next), w);
  };

  function back() {
    const from = saved?.from;
    setAiStyle(null);
    if (from && from !== template) setTemplate(from);
  }

  if (ats && !saved) {
    return (
      <section className="card stack gap-8" data-testid="ai-style" id="ai-style" style={{ scrollMarginTop: 96 }}>
        <div className="mono-label">
          <span aria-hidden>✦</span> {L("AI Style", "Gaya AI")}
        </div>
        <div className="notice small" data-testid="ai-style-ats-note">
          {L(
            "AI Style is only for creative templates. ATS templates stay plain on purpose: job portals read the text in order, and decorative shapes or colour blocks can make a portal misread your CV. Pick a creative template to try it.",
            "Gaya AI hanya untuk template kreatif. Template ATS sengaja polos: portal lowongan membaca teksnya berurutan, dan bentuk atau blok warna hiasan bisa membuat portal salah membaca CV-mu. Pilih template kreatif untuk mencobanya.",
          )}
        </div>
      </section>
    );
  }

  const ctx = {
    program: ai.program,
    names,
    layout: force,
    applied: !!saved && saved.program === ai.program,
    active: !!saved,
    use: () => {
      const st = styleFromProgram(ai.program, {}, { layout: force });
      if (!st) return;
      const from = saved?.from ?? (template as TemplateId);
      // a wish that asked for another layout moves the CV to it; "Back" returns to `from`
      if (st.layout !== template) setTemplate(st.layout);
      setAiStyle({ program: ai.program, wish: asked, at: new Date().toISOString(), from });
    },
    another,
    back,
  };

  return (
    <section className="card stack gap-12" data-testid="ai-style" data-active={saved ? "1" : "0"} id="ai-style" style={{ scrollMarginTop: 96 }}>
      <div className="row gap-8" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="mono-label">
          <span aria-hidden>✦</span> {L("AI Style", "Gaya AI")}
        </div>
        {saved && (
          <button type="button" className="link-btn small" onClick={back} data-testid="style-back-top">
            {L("Back to the original template", "Kembali ke template asli")}
          </button>
        )}
      </div>
      <p className="small muted" style={{ marginTop: -6 }}>
        {L(
          "Describe the look you want. The AI picks fonts, colour, headings and shapes for the template you chose (it changes the layout only if you ask, e.g. \"another layout\"); your text stays exactly as it is.",
          "Ceritakan tampilan yang kamu mau. AI memilih huruf, warna, judul, dan bentuk untuk template pilihanmu (tata letak hanya berubah kalau kamu memintanya, mis. \"ganti tata letak\"); teks CV-mu tidak berubah sama sekali.",
        )}
      </p>
      <form
        className="row gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          make();
        }}
      >
        <input
          className="input grow"
          value={wish}
          maxLength={300}
          onChange={(e) => setWish(e.target.value)}
          placeholder={L("e.g. bolder, green tones", "mis. lebih berani, nuansa hijau")}
          aria-label={L("Your style wish", "Gaya yang kamu mau")}
          data-testid="style-wish"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!wish.trim() || ai.streaming} data-testid="style-make">
          {L("Make a style", "Buat gaya")}
        </button>
      </form>
      {saved && !ai.program && <p className="small muted">{L("An AI style is in use.", "Gaya AI sedang dipakai.")}</p>}
      <AiStyleContext.Provider value={ctx}>
        <AiScreenView program={ai.program} streaming={ai.streaming} error={ai.error} meta={ai.meta} testid="screen-ai-style" />
      </AiStyleContext.Provider>
    </section>
  );
}
