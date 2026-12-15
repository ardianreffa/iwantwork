"use client";

import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

const USER_COLOR = "#298dff";
const JOB_COLOR = "#26272b";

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
  const en = useApp((s) => s.lang) === "en";
  // Wide viewBox with side padding so labels left/right of the chart are never clipped.
  const width = 520;
  const height = 400;
  const cx = width / 2;
  const cy = height / 2;
  const r = 120;
  const n = points.length;

  const at = (i: number, value: number) => {
    const angle = (Math.PI * 2 * i) / Math.max(n, 1) - Math.PI / 2;
    const d = (value / 100) * r;
    return [cx + d * Math.cos(angle), cy + d * Math.sin(angle)] as const;
  };
  const polygon = (key: "userLevel" | "requiredLevel") =>
    points.map((p, i) => at(i, p[key]).join(",")).join(" ");

  return (
    <div style={card}>
      <div style={titleText}>{title}</div>
      {n < 3 ? (
        <div style={{ ...muted, padding: "24px 0" }}>{en ? "Preparing chart…" : "Menyiapkan grafik…"}</div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          style={{ maxWidth: 560, display: "block", margin: "0 auto", overflow: "visible" }}
        >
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
            const [lx, ly] = at(i, 116);
            const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
            const lines = wrapLabel(p.skill, 14);
            // Labels above the chart grow upward, below grow downward, sides stay centred.
            const lineH = 13;
            const dy = ly < cy - 8 ? -(lines.length - 1) * lineH : ly > cy + 8 ? 4 : -((lines.length - 1) * lineH) / 2;
            return (
              <g key={p.skill + i}>
                <line x1={cx} y1={cy} x2={x} y2={y} stroke="#e3e6eb" />
                <text x={lx} y={ly + dy} fontSize={12} fill="#475467" textAnchor={anchor} dominantBaseline="middle">
                  {lines.map((line, j) => (
                    <tspan key={j} x={lx} dy={j === 0 ? 0 : lineH}>
                      {line}
                    </tspan>
                  ))}
                  <title>{`${p.skill}: kamu ${p.userLevel}, diminta ${p.requiredLevel}`}</title>
                </text>
              </g>
            );
          })}
          <polygon points={polygon("requiredLevel")} fill={JOB_COLOR} fillOpacity={0.15} stroke={JOB_COLOR} strokeWidth={2} />
          <polygon points={polygon("userLevel")} fill={USER_COLOR} fillOpacity={0.2} stroke={USER_COLOR} strokeWidth={2} />
        </svg>
      )}
      <div style={{ display: "flex", gap: 16, justifyContent: "center", fontSize: 12, marginTop: 6 }}>
        <Legend color={USER_COLOR} label={en ? "Your skills" : "Skill kamu"} />
        <Legend color={JOB_COLOR} label={en ? "Job requires" : "Diminta lowongan"} />
      </div>
    </div>
  );
}

// Break a label into lines of at most `max` characters, on spaces only.
function wrapLabel(label: string, max: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of label.split(/\s+/)) {
    if (current && (current + " " + word).length > max) {
      lines.push(current);
      current = word;
    } else {
      current = current ? current + " " + word : word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#475467" }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color }} />
      {label}
    </span>
  );
}
