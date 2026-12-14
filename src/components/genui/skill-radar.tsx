"use client";

import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { card, muted, titleText } from "./styles";

const USER_COLOR = "#4f46e5";
const JOB_COLOR = "#f97316";

export const SkillPoint = defineComponent({
  name: "SkillPoint",
  description:
    "One axis of a SkillRadar. Only use inside SkillRadar. userLevel = the user's level, requiredLevel = the level the job asks for, both integers 0-100.",
  props: z.object({
    skill: z.string(),
    userLevel: z.number(),
    requiredLevel: z.number(),
  }),
  // Rendered by SkillRadar itself; on its own it shows a simple text line.
  component: ({ props }) => (
    <div style={muted}>
      {props.skill}: {props.userLevel} / {props.requiredLevel}
    </div>
  ),
});

export const SkillRadar = defineComponent({
  name: "SkillRadar",
  description:
    "Radar (spider) chart comparing the user's skills with the skills a job requires. Use 4-8 SkillPoint items. " +
    "title is a short heading such as 'Skill kamu vs Data Analyst'.",
  props: z.object({
    title: z.string(),
    points: z.array(SkillPoint.ref),
  }),
  component: ({ props }) => <SkillRadarView title={props.title} points={props.points as unknown[]} />,
});

type Point = { skill: string; userLevel: number; requiredLevel: number };

// Child refs arrive as element nodes: { type: "element", typeName, props }.
function toPoints(raw: unknown[]): Point[] {
  const out: Point[] = [];
  for (const node of raw ?? []) {
    // Accept a SkillPoint element, or a plain {skill, userLevel, requiredLevel} object as a fallback.
    const n = node as { props?: Record<string, unknown> } & Record<string, unknown>;
    const p = n?.props ?? n;
    if (!p || typeof p.skill !== "string") continue;
    out.push({
      skill: p.skill,
      userLevel: clamp(Number(p.userLevel)),
      requiredLevel: clamp(Number(p.requiredLevel)),
    });
  }
  return out;
}

function clamp(n: number) {
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

function SkillRadarView({ title, points: raw }: { title: string; points: unknown[] }) {
  const points = toPoints(raw);
  const size = 340;
  const c = size / 2;
  const r = 110;
  const n = points.length;

  const at = (i: number, value: number) => {
    const angle = (Math.PI * 2 * i) / Math.max(n, 1) - Math.PI / 2;
    const d = (value / 100) * r;
    return [c + d * Math.cos(angle), c + d * Math.sin(angle)] as const;
  };
  const polygon = (key: "userLevel" | "requiredLevel") =>
    points.map((p, i) => at(i, p[key]).join(",")).join(" ");

  return (
    <div style={card}>
      <div style={titleText}>{title}</div>
      {n < 3 ? (
        <div style={{ ...muted, padding: "24px 0" }}>Menyiapkan grafik…</div>
      ) : (
        <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: 420, display: "block", margin: "0 auto" }}>
          {[25, 50, 75, 100].map((lvl) => (
            <polygon
              key={lvl}
              points={points.map((_, i) => at(i, lvl).join(",")).join(" ")}
              fill="none"
              stroke="#e3e6eb"
            />
          ))}
          {points.map((p, i) => {
            const [x, y] = at(i, 100);
            const [lx, ly] = at(i, 122);
            return (
              <g key={p.skill + i}>
                <line x1={c} y1={c} x2={x} y2={y} stroke="#e3e6eb" />
                <text
                  x={lx}
                  y={ly}
                  fontSize={11}
                  fill="#475467"
                  textAnchor={Math.abs(lx - c) < 8 ? "middle" : lx > c ? "start" : "end"}
                  dominantBaseline="middle"
                >
                  {p.skill}
                </text>
              </g>
            );
          })}
          <polygon points={polygon("requiredLevel")} fill={JOB_COLOR} fillOpacity={0.15} stroke={JOB_COLOR} strokeWidth={2} />
          <polygon points={polygon("userLevel")} fill={USER_COLOR} fillOpacity={0.2} stroke={USER_COLOR} strokeWidth={2} />
        </svg>
      )}
      <div style={{ display: "flex", gap: 16, justifyContent: "center", fontSize: 12, marginTop: 6 }}>
        <Legend color={USER_COLOR} label="Skill kamu" />
        <Legend color={JOB_COLOR} label="Diminta lowongan" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#475467" }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
      {label}
    </span>
  );
}
