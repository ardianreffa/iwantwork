"use client";

import { defineComponent, useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod";

import { useTailor } from "@/lib/job-store";
import { useApp } from "@/lib/store";

import { card, chip, muted, titleText } from "./styles";

const STATUS = {
  complete: { id: "Informasi lengkap", en: "Complete information", bg: "#eaf3ff", fg: "#0b4f9c" },
  incomplete: { id: "Informasi kurang", en: "Missing information", bg: "#fff3c4", fg: "#7a5300" },
  red_flags: { id: "Ada tanda waspada", en: "Warning signs", bg: "#fdeeec", fg: "#c4321f" },
} as const;

const ACCENT = "#298dff";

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
  const lang = useApp((s) => s.lang);
  const onKeyword = useTailor((s) => s.onKeyword);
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
          <div style={{ fontSize: 32, fontWeight: 500, letterSpacing: "-0.04em", fontFamily: "var(--font-mono, monospace)", color: ACCENT, lineHeight: 1 }}>{score}</div>
          <div style={{ ...muted, fontSize: 11, fontFamily: "var(--font-mono, monospace)" }}>{lang === "en" ? "match" : "skor cocok"}</div>
        </div>
      </div>

      <div style={{ height: 8, background: "#eef0f3", borderRadius: 99, margin: "14px 0" }}>
        <div style={{ width: `${score}%`, height: "100%", borderRadius: 99, background: ACCENT, transition: "width .4s" }} />
      </div>

      <span
        style={{
          display: "inline-block",
          padding: "3px 10px",
          borderRadius: 99,
          fontSize: 12,
          fontWeight: 500,
          background: status.bg,
          color: status.fg,
        }}
      >
        {status[lang === "en" ? "en" : "id"]}
      </span>

      {keywords.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...muted, marginBottom: 6 }}>
            {lang === "en" ? "Keywords missing from your CV (click for help):" : "Kata kunci yang belum ada di CV-mu (klik untuk bantuan):"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {keywords.map((kw) => (
              <button
                key={kw}
                type="button"
                disabled={isStreaming}
                style={chip}
                data-keyword={kw}
                onClick={() =>
                  onKeyword
                    ? onKeyword(kw)
                    : triggerAction(`Bantu aku menambahkan kata kunci "${kw}" ke CV untuk lowongan ${props.title} di ${props.company}.`)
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
