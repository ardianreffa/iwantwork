"use client";

import { defineComponent, useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod";

import { card, chip, muted, titleText } from "./styles";

const STATUS = {
  complete: { label: "Informasi lengkap", bg: "#e7f6ec", fg: "#17663a" },
  incomplete: { label: "Informasi kurang", bg: "#fff4dc", fg: "#8a5a00" },
  red_flags: { label: "Banyak tanda waspada", bg: "#fde8e8", fg: "#a12222" },
} as const;

function scoreColor(score: number) {
  if (score >= 75) return "#17a34a";
  if (score >= 50) return "#d97706";
  return "#dc2626";
}

export const JobMatchCard = defineComponent({
  name: "JobMatchCard",
  description:
    "One job vacancy matched against the user's CV. matchScore is an integer 0-100 (how well the CV fits). " +
    "missingKeywords are short skills/keywords the vacancy asks for that the CV lacks (max ~8); the user can click each one. " +
    "status: 'complete' = the vacancy has full info (salary, requirements, company), 'incomplete' = important info missing, " +
    "'red_flags' = several warning signs (e.g. asks for payment, vague company, unrealistic salary). " +
    "location is optional free text such as 'Jakarta (Hybrid)'.",
  props: z.object({
    title: z.string(),
    company: z.string(),
    matchScore: z.number(),
    missingKeywords: z.array(z.string()),
    status: z.enum(["complete", "incomplete", "red_flags"]),
    location: z.string().optional(),
  }),
  component: ({ props }) => <JobMatchCardView {...props} />,
});

function JobMatchCardView(props: {
  title: string;
  company: string;
  matchScore: number;
  missingKeywords: string[];
  status: keyof typeof STATUS;
  location?: string;
}) {
  const triggerAction = useTriggerAction();
  const isStreaming = useIsStreaming();
  const score = Math.max(0, Math.min(100, Math.round(Number(props.matchScore) || 0)));
  const status = STATUS[props.status] ?? STATUS.incomplete;
  const keywords = Array.isArray(props.missingKeywords) ? props.missingKeywords : [];

  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
        <div>
          <div style={titleText}>{props.title}</div>
          <div style={muted}>
            {props.company}
            {props.location ? ` · ${props.location}` : ""}
          </div>
        </div>
        <div style={{ textAlign: "center", minWidth: 72 }}>
          <div style={{ fontSize: 32, fontWeight: 500, letterSpacing: "-0.04em", fontFamily: "var(--font-mono, monospace)", color: scoreColor(score), lineHeight: 1 }}>{score}</div>
          <div style={{ ...muted, fontSize: 11 }}>skor cocok</div>
        </div>
      </div>

      <div style={{ height: 8, background: "#eef0f3", borderRadius: 99, margin: "14px 0" }}>
        <div style={{ width: `${score}%`, height: "100%", borderRadius: 99, background: scoreColor(score), transition: "width .4s" }} />
      </div>

      <span
        style={{
          display: "inline-block",
          padding: "3px 10px",
          borderRadius: 99,
          fontSize: 12,
          fontWeight: 600,
          background: status.bg,
          color: status.fg,
        }}
      >
        {status.label}
      </span>

      {keywords.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...muted, marginBottom: 6 }}>Kata kunci yang hilang dari CV-mu (klik untuk bantuan):</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {keywords.map((kw) => (
              <button
                key={kw}
                type="button"
                disabled={isStreaming}
                style={chip}
                onClick={() =>
                  triggerAction(`Bantu aku menambahkan kata kunci "${kw}" ke CV untuk lowongan ${props.title} di ${props.company}.`)
                }
              >
                + {kw}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
