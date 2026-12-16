"use client";

/**
 * Proactive AI screens: built by the AI without a question, from the data on a page.
 * Honesty by design: the AI writes labels, order and advice; every number, job and change to
 * the CV comes from the page's own code through ProactiveContext.
 */
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { createContext, useContext, useState } from "react";
import { z } from "zod";

import type { CheckKind } from "@/lib/cv-check";
import { useJobs } from "@/lib/job-store";
import { matchJob } from "@/lib/jobs";
import { LINK_LABELS, LINK_PLACEHOLDERS, type LinkKind, type Links } from "@/lib/links";
import { type Slot } from "@/lib/slots";
import { useApp } from "@/lib/store";

import { card, muted, titleText } from "./styles";

const BLUE = "#298dff";
const INK = "#0a0a0b";

export type SearchIdeaInput = { keywords: string[]; country: "id" | "us"; location: string };

/** What the page lets an AI screen do. A screen only shows the buttons its page supports. */
export type ProactiveActions = {
  fill?: { slots: Slot[]; apply: (values: Record<string, string>) => number };
  /** Profile links the form may ask for (slot "link:<kind>"); saved to the profile, never to the AI. */
  links?: { kinds: LinkKind[]; apply: (values: Links) => number };
  check?: { counts: Record<CheckKind, number>; health: number; open: (kind: CheckKind) => void };
  template?: { current: string; ids: string[]; use: (id: string) => void; names?: Record<string, string> };
  search?: (s: SearchIdeaInput) => void;
  startInterview?: () => void;
};
export const ProactiveContext = createContext<ProactiveActions>({});

function useL() {
  const lang = useApp((s) => s.lang);
  return (en: string, id: string) => (lang === "en" ? en : id);
}
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]).map((x) => ((x as { props?: T })?.props ?? x) as T) : []);

const btn = (solid = false): React.CSSProperties => ({
  border: `1px solid ${solid ? BLUE : "#dcdee3"}`,
  background: solid ? BLUE : "#fff",
  color: solid ? "#fff" : INK,
  borderRadius: 99,
  padding: "6px 14px",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
  fontFamily: "inherit",
  whiteSpace: "nowrap",
});
const label: React.CSSProperties = { fontSize: 11, fontFamily: "var(--font-mono, monospace)", color: "#8b8f98", letterSpacing: "0.02em" };
const input: React.CSSProperties = { border: "1px solid #dcdee3", borderRadius: 10, padding: "8px 10px", fontSize: 14, fontFamily: "inherit", width: "100%", boxSizing: "border-box", background: "#fff" };

/* ------------------------------ A1: MissingInfoForm ------------------------------ */

export const MissingField = defineComponent({
  name: "MissingField",
  description:
    "One question in MissingInfoForm. slot: a slot id from SLOTS (exactly as given), \"link:<kind>\" for a profile link from DATA.links, or \"\" for missing information that has no [placeholder] in the CV. " +
    "label: a short question. type: text | number | date | choice. reason: one short line on why a recruiter wants it. options: only for choice (2-6 short options).",
  props: z.object({ slot: z.string(), label: z.string(), type: z.enum(["text", "number", "date", "choice"]), reason: z.string(), options: z.array(z.string()).optional() }),
  component: () => null,
});

export const MissingInfoForm = defineComponent({
  name: "MissingInfoForm",
  description: "A form for the information the CV still lacks. One MissingField per [placeholder] slot (at most 8, most useful first), plus fields with slot \"\" for gaps without a placeholder. The app fills the CV with the user's answers.",
  props: z.object({ title: z.string(), fields: z.array(MissingField.ref), intro: z.string().optional() }),
  component: ({ props }) => <MissingInfoView title={props.title} intro={props.intro} fields={list<Record<string, unknown>>(props.fields)} />,
});

function formatDate(v: string, lang: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(v);
  if (!m) return v;
  return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { month: "short", year: "numeric" });
}

function MissingInfoView({ title, intro, fields }: { title: string; intro?: string; fields: Record<string, unknown>[] }) {
  const L = useL();
  const lang = useApp((s) => s.lang);
  const streaming = useIsStreaming();
  const { fill, links } = useContext(ProactiveContext);
  const [values, setValues] = useState<Record<string, string>>({});
  const [done, setDone] = useState<number | null>(null);
  const slots = new Map((fill?.slots ?? []).map((s) => [s.id, s]));
  const linkKind = (f: Record<string, unknown>) => {
    const k = String(f.slot ?? "").replace(/^link:/, "") as LinkKind;
    return String(f.slot ?? "").startsWith("link:") && links?.kinds.includes(k) ? k : null;
  };
  const fillable = fields.filter((f) => slots.has(String(f.slot ?? "")));
  const linkFields = fields.filter((f) => linkKind(f)).filter((f, i, all) => all.findIndex((g) => linkKind(g) === linkKind(f)) === i);
  const later = fields.filter((f) => !slots.has(String(f.slot ?? "")) && !linkKind(f) && !String(f.slot ?? "").startsWith("link:"));
  const typed = Object.values(values).some((v) => v.trim());
  function apply() {
    const slotValues = Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith("link:")));
    const linkValues = Object.fromEntries(Object.entries(values).filter(([k, v]) => k.startsWith("link:") && v.trim()).map(([k, v]) => [k.slice(5), v.trim()])) as Links;
    const n = (fill && Object.values(slotValues).some((v) => v.trim()) ? fill.apply(slotValues) : 0) + (links && Object.keys(linkValues).length ? links.apply(linkValues) : 0);
    setDone(n);
  }
  const used = new Set<string>();
  return (
    <div style={card} data-component="MissingInfoForm">
      <div style={titleText}>{title}</div>
      {intro && <div style={{ ...muted, marginBottom: 6 }}>{intro}</div>}
      {fillable.map((f, i) => {
        const slot = slots.get(String(f.slot))!;
        if (used.has(slot.id)) return null;
        used.add(slot.id);
        const type = String(f.type ?? "text");
        const id = `mf-${i}`;
        const set = (v: string) => setValues((x) => ({ ...x, [slot.id]: type === "date" ? formatDate(v, lang) : v }));
        return (
          <div key={slot.id} style={{ padding: "12px 0", borderTop: "1px solid #eef0f3" }} data-field={slot.id}>
            <label htmlFor={id} style={{ fontWeight: 500, fontSize: 14, display: "block" }}>
              {String(f.label ?? slot.placeholder)}
            </label>
            <div style={{ ...muted, margin: "2px 0 8px" }}>{String(f.reason ?? "")}</div>
            <div style={{ ...label, marginBottom: 6 }}>
              {L("in your CV", "di CV-mu")}: “{slot.text.replace(slot.placeholder, `⟦${slot.placeholder}⟧`)}”
            </div>
            {type === "choice" && list<string>(f.options).length ? (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {list<string>(f.options).map((o) => (
                  <button key={o} type="button" style={btn(values[slot.id] === o)} onClick={() => set(values[slot.id] === o ? "" : o)} aria-pressed={values[slot.id] === o}>
                    {o}
                  </button>
                ))}
              </div>
            ) : (
              <input id={id} style={input} type={type === "number" ? "number" : type === "date" ? "month" : "text"} placeholder={slot.placeholder} onChange={(e) => set(e.target.value)} />
            )}
          </div>
        );
      })}
      {linkFields.map((f) => {
        const k = linkKind(f)!;
        const id = `mf-link-${k}`;
        return (
          <div key={k} style={{ padding: "12px 0", borderTop: "1px solid #eef0f3" }} data-field={`link:${k}`}>
            <label htmlFor={id} style={{ fontWeight: 500, fontSize: 14, display: "block" }}>
              {String(f.label ?? LINK_LABELS[k][lang === "en" ? 0 : 1])}
            </label>
            <div style={{ ...muted, margin: "2px 0 8px" }}>{String(f.reason ?? "")}</div>
            <div style={{ ...label, marginBottom: 6 }}>{L("optional · in your CV's contact line, never sent to the AI", "opsional · di baris kontak CV-mu, tidak dikirim ke AI")}</div>
            <input id={id} style={input} type="url" inputMode="url" placeholder={LINK_PLACEHOLDERS[k]} onChange={(e) => setValues((x) => ({ ...x, [`link:${k}`]: e.target.value }))} />
          </div>
        );
      })}
      {later.length > 0 && (
        <div style={{ padding: "12px 0", borderTop: "1px solid #eef0f3" }}>
          <div style={{ ...label, marginBottom: 4 }}>{L("also missing (add it in Edit when you know it)", "juga masih kurang (tambahkan di Edit kalau kamu tahu)")}</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
            {later.map((f, i) => (
              <li key={i}>
                {String(f.label ?? "")} <span style={muted}>— {String(f.reason ?? "")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {((fill && fillable.length > 0) || linkFields.length > 0) && (
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          <button type="button" style={btn(true)} disabled={streaming || !typed} onClick={apply} data-testid="fill-cv">
            {L("Fill my CV", "Isi CV-ku")}
          </button>
          <span style={muted} data-testid="fill-result">
            {done === null ? L("Only what you type is added. Empty fields stay as [blanks].", "Hanya yang kamu ketik yang ditambahkan. Kolom kosong tetap [kosong].") : L(`${done} item(s) added.`, `${done} isian ditambahkan.`)}
          </span>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- A2: CvCheck --------------------------------- */

const KIND_NAMES: Record<CheckKind, [string, string]> = {
  empty: ["Empty sections", "Bagian kosong"],
  placeholders: ["Blanks to fill", "Bagian [kosong] untuk diisi"],
  noResults: ["Duties without a result", "Tugas tanpa hasil"],
  spelling: ["Possible typos", "Kemungkinan salah ketik"],
  numbers: ["Numbers that disagree", "Angka yang tidak cocok"],
};
const FIX_NAMES: Record<CheckKind, [string, string]> = {
  empty: ["Show me", "Tunjukkan"],
  placeholders: ["Fill the blanks", "Isi bagian kosong"],
  noResults: ["Get suggestions", "Minta saran"],
  spelling: ["Fix typos", "Perbaiki"],
  numbers: ["Check the summary", "Periksa ringkasan"],
};

export const CheckItem = defineComponent({
  name: "CheckItem",
  description: "One issue in CvCheck. kind: empty | placeholders | noResults | spelling | numbers (only kinds whose count in FACTS is above 0). advice: one short, concrete sentence. The app shows the count and the fix button.",
  props: z.object({ kind: z.enum(["empty", "placeholders", "noResults", "spelling", "numbers"]), advice: z.string() }),
  component: () => null,
});

export const CvCheck = defineComponent({
  name: "CvCheck",
  description: "CV health above the CV: verdict (one sentence) and CheckItem issues, most important first. The app shows the health score and the counts (computed by code).",
  props: z.object({ verdict: z.string(), items: z.array(CheckItem.ref) }),
  component: ({ props }) => <CvCheckView verdict={props.verdict} items={list<Record<string, unknown>>(props.items)} />,
});

function CvCheckView({ verdict, items }: { verdict: string; items: Record<string, unknown>[] }) {
  const L = useL();
  const { check } = useContext(ProactiveContext);
  const seen = new Set<string>();
  const shown = items.filter((it) => {
    const k = String(it.kind) as CheckKind;
    if (seen.has(k) || !(k in KIND_NAMES)) return false;
    seen.add(k);
    return !check || check.counts[k] > 0;
  });
  const health = check?.health;
  return (
    <div style={card} data-component="CvCheck">
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        {health !== undefined && (
          <div style={{ textAlign: "center", minWidth: 64 }} data-testid="cv-health">
            <div style={{ fontSize: 30, fontWeight: 500, color: health >= 80 ? "#0f8a4b" : health >= 50 ? BLUE : "#b4231b", fontFamily: "var(--font-mono, monospace)", lineHeight: 1 }}>{health}</div>
            <div style={label}>{L("health", "kesehatan")}</div>
          </div>
        )}
        <div style={{ flex: 1 }}>
          <div style={titleText}>{L("CV check", "Cek CV")}</div>
          <div style={muted}>{verdict}</div>
        </div>
      </div>
      {shown.length === 0 && check && <div style={{ ...muted, marginTop: 10 }}>{L("Nothing left to fix. Well done.", "Tidak ada yang perlu diperbaiki. Bagus.")}</div>}
      {shown.map((it) => {
        const k = String(it.kind) as CheckKind;
        return (
          <div key={k} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 0", borderTop: "1px solid #eef0f3", marginTop: 10 }} data-check={k}>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 20, color: BLUE, minWidth: 32, textAlign: "center" }} data-count={k}>
              {check ? check.counts[k] : "–"}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500, fontSize: 14 }}>{L(...KIND_NAMES[k])}</div>
              <div style={muted}>{String(it.advice ?? "")}</div>
            </div>
            {check && (
              <button type="button" style={btn()} onClick={() => check.open(k)} data-fix={k}>
                {L(...FIX_NAMES[k])} →
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------ A3: TemplateAdvice ------------------------------ */

export const TemplatePick = defineComponent({
  name: "TemplatePick",
  description: "One recommended CV template in TemplateAdvice. templateId: one id from TEMPLATES. reason: ONE short sentence (at most 14 words) tied to the user's goal in DATA.",
  props: z.object({ templateId: z.string(), reason: z.string() }),
  component: () => null,
});

export const TemplateAdvice = defineComponent({
  name: "TemplateAdvice",
  description: "1-2 recommended CV templates (TemplatePick), best first, each with a 'Use this template' button.",
  props: z.object({ title: z.string(), picks: z.array(TemplatePick.ref) }),
  component: ({ props }) => <TemplateAdviceView title={props.title} picks={list<Record<string, unknown>>(props.picks)} />,
});

function TemplateAdviceView({ title, picks }: { title: string; picks: Record<string, unknown>[] }) {
  const L = useL();
  const { template } = useContext(ProactiveContext);
  const valid = picks.filter((p) => !template || template.ids.includes(String(p.templateId))).slice(0, 2);
  return (
    <div style={card} data-component="TemplateAdvice">
      <div style={titleText}>{title}</div>
      {/* one full-width row per pick: the reason gets the whole width and never runs into the next card */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
        {valid.map((p) => {
          const id = String(p.templateId);
          const on = template?.current === id;
          return (
            // thumbnail left, wide text in the middle (name + reason, at most 3 lines), button on
            // the right; when the card is narrow the button wraps under the text instead of
            // squeezing the text into a thin column
            <div
              key={id}
              style={{ border: `1px solid ${on ? BLUE : "#eef0f3"}`, borderRadius: 14, padding: 12, display: "flex", flexWrap: "wrap", gap: "10px 14px", alignItems: "center", minWidth: 0 }}
              data-pick={id}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small static thumbnail */}
              <img src={`/thumbs/${id}.png`} alt="" style={{ width: 44, height: 62, flexShrink: 0, objectFit: "cover", objectPosition: "top", borderRadius: 6, border: "1px solid #eef0f3" }} />
              <div style={{ flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ fontWeight: 500 }} data-name>
                  {template?.names?.[id] ?? id}
                </div>
                <div
                  style={{ ...muted, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                  title={String(p.reason ?? "")}
                  data-reason
                >
                  {String(p.reason ?? "")}
                </div>
              </div>
              {template && (
                <button type="button" style={{ ...btn(!on), flexShrink: 0, marginLeft: "auto" }} disabled={on} onClick={() => template.use(id)} data-use-template={id}>
                  {on ? L("✓ In use", "✓ Dipakai") : L("Use this template", "Pakai template ini")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------- A4: TopMatches ------------------------------- */

export const TopMatch = defineComponent({
  name: "TopMatch",
  description: "One of the best jobs in TopMatches. jobId: an id from JOBS (never invent one). reason: one or two sentences that name facts from the job and the CV (skills both have, location, level).",
  props: z.object({ jobId: z.string(), reason: z.string() }),
  component: () => null,
});

export const TopMatches = defineComponent({
  name: "TopMatches",
  description: "The top 3 jobs of a search for this CV, best first. The app shows title, company and the match score from the real data.",
  props: z.object({ title: z.string(), matches: z.array(TopMatch.ref) }),
  component: ({ props }) => <TopMatchesView title={props.title} matches={list<Record<string, unknown>>(props.matches)} />,
});

function TopMatchesView({ title, matches }: { title: string; matches: Record<string, unknown>[] }) {
  return (
    <div style={card} data-component="TopMatches">
      <div style={titleText}>{title}</div>
      {matches.slice(0, 3).map((m, i) => (
        <TopMatchRow key={i} n={i + 1} id={String(m.jobId ?? "")} reason={String(m.reason ?? "")} />
      ))}
    </div>
  );
}

function TopMatchRow({ n, id, reason }: { n: number; id: string; reason: string }) {
  const L = useL();
  const job = useJobs((s) => s.find(id));
  const cv = useApp((s) => s.cv);
  if (!job) return null;
  const score = cv ? matchJob(cv, job).score : null;
  return (
    <div style={{ display: "flex", gap: 12, padding: "12px 0", borderTop: "1px solid #eef0f3", marginTop: 8 }} data-top-job={id}>
      <div style={{ fontFamily: "var(--font-mono, monospace)", color: BLUE, minWidth: 22 }}>{String(n).padStart(2, "0")}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <a href={`/jobs/detail?id=${encodeURIComponent(id)}`} style={{ fontWeight: 500, color: INK, textDecoration: "none" }}>
          {job.title}
        </a>
        <div style={muted}>{[job.company || L("Company not stated", "Perusahaan tidak disebut"), job.location || L("Location not stated", "Lokasi tidak disebut")].join(" · ")}</div>
        <div style={{ fontSize: 14, marginTop: 4 }}>{reason}</div>
      </div>
      {score !== null && (
        <div style={{ textAlign: "center", minWidth: 50 }}>
          <div style={{ fontSize: 22, fontWeight: 500, color: BLUE, fontFamily: "var(--font-mono, monospace)", lineHeight: 1 }}>{score}</div>
          <div style={label}>{L("match", "cocok")}</div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- A4: SearchIdeas ------------------------------- */

export const SearchIdea = defineComponent({
  name: "SearchIdea",
  description: "One search to try in SearchIdeas. label: short button text. keywords: 1-3 search keywords. country: id | us. location: a city, \"remote\", or \"\" for the whole country. why: one short line.",
  props: z.object({ label: z.string(), keywords: z.array(z.string()), country: z.enum(["id", "us"]), location: z.string(), why: z.string().optional() }),
  component: () => null,
});

export const SearchIdeas = defineComponent({
  name: "SearchIdeas",
  description: "2-4 other searches to try when a job search found few or no jobs. Each button runs that search on the real job sites. Never list jobs here.",
  props: z.object({ title: z.string(), ideas: z.array(SearchIdea.ref) }),
  component: ({ props }) => <SearchIdeasView title={props.title} ideas={list<Record<string, unknown>>(props.ideas)} />,
});

function SearchIdeasView({ title, ideas }: { title: string; ideas: Record<string, unknown>[] }) {
  const L = useL();
  const { search } = useContext(ProactiveContext);
  const streaming = useIsStreaming();
  return (
    <div style={card} data-component="SearchIdeas">
      <div style={titleText}>{title}</div>
      {ideas.slice(0, 4).map((idea, i) => {
        const keywords = list<string>(idea.keywords).map(String).filter(Boolean).slice(0, 3);
        const country = idea.country === "us" ? "us" : "id";
        const location = String(idea.location ?? "").slice(0, 60);
        return (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0", borderTop: "1px solid #eef0f3", marginTop: 8 }} data-idea={i}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500, fontSize: 14 }}>{String(idea.label ?? keywords.join(", "))}</div>
              <div style={muted}>
                {keywords.join(" · ")} — {country === "us" ? L("United States", "Amerika Serikat") : "Indonesia"}
                {location ? `, ${location}` : ""}
                {idea.why ? ` · ${String(idea.why)}` : ""}
              </div>
            </div>
            {search && (
              <button type="button" style={btn(true)} disabled={streaming || !keywords.length} onClick={() => search({ keywords, country, location })} data-run-idea={i}>
                {L("Search", "Cari")} →
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------- A5: PrepBrief --------------------------------- */

export const PrepPoint = defineComponent({
  name: "PrepPoint",
  description: "One likely topic in PrepBrief. topic: 2-5 words. why: one line quoting or naming what in the job post or CV makes it likely. tip: one short line on what to mention from the CV.",
  props: z.object({ topic: z.string(), why: z.string(), tip: z.string() }),
  component: () => null,
});

export const PrepBrief = defineComponent({
  name: "PrepBrief",
  description: "A short brief before a mock interview: 3-5 PrepPoint topics the interviewer will likely ask about, based only on the job post and the CV, and a Start interview button.",
  props: z.object({ jobTitle: z.string(), points: z.array(PrepPoint.ref), note: z.string().optional() }),
  component: ({ props }) => <PrepBriefView jobTitle={props.jobTitle} note={props.note} points={list<Record<string, unknown>>(props.points)} />,
});

function PrepBriefView({ jobTitle, note, points }: { jobTitle: string; note?: string; points: Record<string, unknown>[] }) {
  const L = useL();
  const { startInterview } = useContext(ProactiveContext);
  const streaming = useIsStreaming();
  return (
    <div style={card} data-component="PrepBrief">
      <div style={label}>{L("prep brief", "bekal wawancara")}</div>
      <div style={titleText}>{jobTitle}</div>
      {note && <div style={muted}>{note}</div>}
      {points.slice(0, 5).map((p, i) => (
        <div key={i} style={{ padding: "10px 0", borderTop: "1px solid #eef0f3", marginTop: 8 }}>
          <div style={{ fontWeight: 500, fontSize: 14 }}>{String(p.topic ?? "")}</div>
          <div style={muted}>{String(p.why ?? "")}</div>
          <div style={{ fontSize: 14, marginTop: 4 }}>→ {String(p.tip ?? "")}</div>
        </div>
      ))}
      {startInterview && (
        <button type="button" style={{ ...btn(true), marginTop: 10 }} disabled={streaming} onClick={startInterview} data-testid="brief-start">
          {L("Start interview", "Mulai wawancara")} →
        </button>
      )}
    </div>
  );
}
