"use client";

/**
 * After the user dictates an answer, the AI lists words the speech recognition probably misheard
 * (heard → meant). The page's code drops any pair that would add content (lib/dictation.ts);
 * the user ticks the ones to apply. Nothing changes in the answer without that click.
 */
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { createContext, useContext, useState } from "react";
import { z } from "zod";

import { type DictationFix, validFixes } from "@/lib/dictation";
import { useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

const BLUE = "#298dff";

/** What the interview page gives the review: the current answer, the words the user talks about, and how to apply. */
export type DictationActions = { answer: string; sources: string[]; apply: (fixes: DictationFix[]) => void; dismiss: () => void };
export const DictationContext = createContext<DictationActions | null>(null);

export const DictationChange = defineComponent({
  name: "DictationChange",
  description: "One misheard word or phrase. heard: copied EXACTLY from the answer. meant: what the candidate meant, spelled as in the CV, the job post or the question.",
  props: z.object({ heard: z.string(), meant: z.string() }),
  component: () => null,
});

export const DictationReview = defineComponent({
  name: "DictationReview",
  description: "Suggested fixes for speech-recognition mistakes in a dictated answer (0-10 DictationChange). The user picks which ones to apply.",
  props: z.object({ title: z.string(), changes: z.array(DictationChange.ref) }),
  // each child arrives as an element ({ props: { heard, meant } }) or as plain props
  component: ({ props }) => (
    <DictationReviewView title={props.title} changes={(Array.isArray(props.changes) ? props.changes : []).map((c) => ((c as { props?: DictationFix })?.props ?? c) as DictationFix)} />
  ),
});

function DictationReviewView({ title, changes }: { title: string; changes: DictationFix[] }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const ctx = useContext(DictationContext);
  const streaming = useIsStreaming();
  const [off, setOff] = useState<Set<string>>(new Set());
  if (!ctx) return null;
  const fixes = validFixes(changes, ctx.answer, ctx.sources);
  const dropped = changes.length - fixes.length;
  if (!fixes.length) {
    if (streaming) return null;
    return (
      <div style={{ ...card, padding: 14 }} data-component="DictationReview" data-fixes="0">
        <div style={muted}>{L("No misheard words found. Read your answer once more before sending.", "Tidak ada kata yang salah dengar. Baca sekali lagi jawabanmu sebelum dikirim.")}</div>
      </div>
    );
  }
  const chosen = fixes.filter((f) => !off.has(f.heard));
  const toggle = (heard: string) =>
    setOff((s) => {
      const n = new Set(s);
      if (n.has(heard)) n.delete(heard);
      else n.add(heard);
      return n;
    });
  return (
    <div style={{ ...card, padding: 16 }} data-component="DictationReview" data-fixes={fixes.length}>
      <div style={{ ...titleText, fontSize: 15 }}>{title}</div>
      <div style={{ ...muted, fontSize: 12, marginBottom: 10 }}>
        {L("Speech recognition may mishear English terms in Indonesian speech (and the other way round). Tick the fixes you want; nothing else in your answer changes.", "Pengenal suara bisa salah dengar istilah Inggris dalam ucapan Indonesia (dan sebaliknya). Centang perbaikan yang kamu mau; bagian lain jawabanmu tidak berubah.")}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {fixes.map((f) => (
          <label key={f.heard} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, cursor: "pointer" }} data-fix={f.heard}>
            <input type="checkbox" checked={!off.has(f.heard)} onChange={() => toggle(f.heard)} disabled={streaming} />
            <span style={{ textDecoration: "line-through", color: "#8b8f98" }}>{f.heard}</span>
            <span aria-hidden style={{ color: "#8b8f98" }}>→</span>
            <span style={{ fontWeight: 500 }}>{f.meant}</span>
          </label>
        ))}
      </div>
      {dropped > 0 && !streaming && (
        <div style={{ ...muted, fontSize: 12, marginTop: 8 }} data-dropped={dropped}>
          {L(`${dropped} suggestion(s) hidden: they would have added words you did not say.`, `${dropped} usulan disembunyikan: usulan itu menambah kata yang tidak kamu ucapkan.`)}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={streaming || !chosen.length}
          onClick={() => ctx.apply(chosen)}
          style={{ border: `1px solid ${BLUE}`, background: BLUE, color: "#fff", borderRadius: 99, padding: "6px 14px", fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", opacity: streaming || !chosen.length ? 0.5 : 1 }}
          data-apply-fixes={chosen.length}
        >
          {chosen.length === fixes.length ? L("Apply all fixes", "Pakai semua perbaikan") : L(`Apply ${chosen.length} selected`, `Pakai ${chosen.length} yang dipilih`)}
        </button>
        <button
          type="button"
          onClick={ctx.dismiss}
          style={{ border: "1px solid #dcdee3", background: "#fff", color: "#0a0a0b", borderRadius: 99, padding: "6px 14px", fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}
          data-keep-text
        >
          {L("Keep my text as is", "Biarkan teksku apa adanya")}
        </button>
      </div>
    </div>
  );
}
