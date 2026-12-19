"use client";

import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { HonestText, useHonestySources } from "@/components/honest-text";
import { useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

export const InterviewReportCard = defineComponent({
  name: "InterviewReportCard",
  description:
    "Report card for ONE interview answer. structure, relevance, clarity are integer scores 0-100. " +
    "strongSentences / weakSentences quote short sentences from the user's answer (1-3 each). " +
    "betterAnswer is an improved example answer (3-6 sentences) built ONLY from what the user said plus their CV; any detail they did not give is a [placeholder] such as [jumlah] or [hasil]. Never invent experience.",
  props: z.object({
    question: z.string(),
    structure: z.number(),
    relevance: z.number(),
    clarity: z.number(),
    strongSentences: z.array(z.string()),
    weakSentences: z.array(z.string()),
    betterAnswer: z.string(),
  }),
  component: ({ props }) => <InterviewReportCardView {...props} />,
});

function InterviewReportCardView(props: {
  question: string;
  structure: number;
  relevance: number;
  clarity: number;
  strongSentences: string[];
  weakSentences: string[];
  betterAnswer: string;
}) {
  const en = useApp((s) => s.lang) === "en";
  const sources = useHonestySources();
  const bars: [string, number][] = [
    [en ? "Structure" : "Struktur", props.structure],
    [en ? "Relevance" : "Relevansi", props.relevance],
    [en ? "Clarity" : "Kejelasan", props.clarity],
  ];
  return (
    <div style={card} data-component="InterviewReportCard">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ ...muted, textTransform: "uppercase", letterSpacing: 0.5, fontSize: 11 }}>{en ? "Feedback on your answer" : "Rapor jawaban wawancara"}</div>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#6b4a00", background: "#fff3c4", borderRadius: 99, padding: "2px 8px" }}>
          {en ? "AI practice feedback" : "Umpan balik latihan AI"}
        </span>
      </div>
      <div style={{ ...titleText, marginBottom: 14 }}>{props.question}</div>

      {bars.map(([label, value]) => (
        <ScoreBar key={label} label={label} value={value} />
      ))}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }}>
        <SentenceList title={en ? "Strong sentences" : "Kalimat kuat"} items={props.strongSentences} color="#17663a" bg="#e7f6ec" />
        <SentenceList title={en ? "Weak sentences" : "Kalimat lemah"} items={props.weakSentences} color="#6b4a00" bg="#fff3c4" empty={en ? "No weak sentences in this answer." : "Tidak ada kalimat lemah di jawaban ini."} />
      </div>

      {props.betterAnswer && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 10, background: "#f5f7ff", border: "1px solid #dfe4ff" }}>
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, color: "#0b4f9c" }}>{en ? "A better answer" : "Contoh jawaban yang lebih baik"}</div>
          <div style={{ fontSize: 14, lineHeight: 1.6 }} data-better-answer>
            <HonestText text={String(props.betterAnswer)} sources={sources} />
          </div>
          <div style={{ fontSize: 12, color: "#5d6068", marginTop: 6 }}>
            {en
              ? "Fill in the [blanks]. Highlighted words are not in your story, CV or answers: say them only if they are true."
              : "Isi bagian [..]. Kata yang ditandai tidak ada di cerita, CV, atau jawabanmu: ucapkan hanya kalau memang benar."}
          </div>
        </div>
      )}
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const color = v >= 75 ? "#17a34a" : v >= 50 ? "#d97706" : "#dc2626";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "90px 1fr 40px", alignItems: "center", gap: 10, marginBottom: 8 }}>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      <div style={{ height: 10, background: "#eef0f3", borderRadius: 99 }}>
        <div style={{ width: `${v}%`, height: "100%", background: color, borderRadius: 99, transition: "width .4s" }} />
      </div>
      <span style={{ fontSize: 13, fontWeight: 600, color, textAlign: "right" }}>{v}</span>
    </div>
  );
}

function SentenceList({ title, items, color, bg, empty = "—" }: { title: string; items: string[]; color: string; bg: string; empty?: string }) {
  const list = Array.isArray(items) ? items : [];
  return (
    <div style={{ background: bg, borderRadius: 10, padding: 12 }}>
      <div style={{ fontWeight: 600, fontSize: 13, color, marginBottom: 6 }}>{title}</div>
      {list.length === 0 ? (
        <div style={muted}>{empty}</div>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.5 }}>
          {list.map((s, i) => (
            <li key={i}>&ldquo;{String(s).trim().replace(/^[“”"‘’']+|[“”"‘’']+$/g, "")}&rdquo;</li>
          ))}
        </ul>
      )}
    </div>
  );
}
