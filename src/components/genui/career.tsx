"use client";

/**
 * Job-seeker components the AI can compose into screens (Ask iwantwork, Today, job pages).
 *
 * Honesty by design: components that show vacancies (JobList, JobCompare) take only job IDS.
 * Title, company, salary, location and the match score are read from the real API data kept
 * in this browser, so the AI cannot invent or change them. Missing facts show "Not stated".
 */
import { defineComponent, useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";

import { useHonestySources } from "@/components/honest-text";
import { cvToPlainText, splitSentences } from "@/lib/cv";
import { checkHonesty } from "@/lib/honesty";
import { useInterviews } from "@/lib/interview-store";
import { useJobs, useTailor } from "@/lib/job-store";
import { type Job, jobLabels, matchJob, skillName } from "@/lib/jobs";
import { stepsForUser } from "@/lib/next-steps";
import { useApp } from "@/lib/store";

import { card, chip, muted, titleText } from "./styles";

const BLUE = "#298dff";
const INK = "#0a0a0b";

/** EN / ID text inside AI components. */
function useL() {
  const lang = useApp((s) => s.lang);
  return (en: string, id: string) => (lang === "en" ? en : id);
}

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
  textAlign: "left",
});

const label: React.CSSProperties = { fontSize: 11, fontFamily: "var(--font-mono, monospace)", color: "#8b8f98", textTransform: "lowercase", letterSpacing: "0.02em" };

/** A real job from this browser's data (saved, found by the AI's search, or the last search). */
function useJob(id: string): Job | undefined {
  return useJobs((s) => s.find(String(id ?? "")));
}

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/* ---------------------------------- JobList ---------------------------------- */

export const JobList = defineComponent({
  name: "JobList",
  description:
    "Cards for real job vacancies. Pass ONLY job ids that appear in DATA (savedJobs, currentJob, recentJobs) or in a searchJobs tool result; never invent ids. " +
    "The app fills title, company, location, salary ('Not stated' when missing), source and the CV match score from the real data, so do not repeat these facts in text. " +
    "Use it to show search results, saved jobs or recommended jobs.",
  props: z.object({ jobIds: z.array(z.string()), title: z.string().optional() }),
  component: ({ props }) => <JobListView ids={list<string>(props.jobIds)} title={props.title} />,
});

function JobListView({ ids, title }: { ids: string[]; title?: string }) {
  const L = useL();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }} data-component="JobList">
      {title && <div style={titleText}>{title}</div>}
      {ids.length === 0 && <div style={muted}>{L("No jobs to show.", "Tidak ada lowongan untuk ditampilkan.")}</div>}
      {ids.map((id) => (
        <JobRow key={id} id={id} />
      ))}
    </div>
  );
}

function JobRow({ id }: { id: string }) {
  const L = useL();
  const job = useJob(id);
  const cv = useApp((s) => s.cv);
  const saved = useJobs((s) => s.saved.some((j) => j.id === id));
  const toggleSave = useJobs((s) => s.toggleSave);
  if (!job) {
    return (
      <div style={{ ...card, padding: 14 }} data-job-missing={id}>
        <span style={muted}>{L("This job is not in your data any more.", "Lowongan ini tidak ada lagi di datamu.")}</span>
      </div>
    );
  }
  const score = cv ? matchJob(cv, job).score : null;
  return (
    <div style={{ ...card, padding: 16, display: "flex", gap: 14, alignItems: "flex-start" }} data-job={id}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 500, fontSize: 16, letterSpacing: "-0.01em" }}>{job.title}</div>
        <div style={muted}>{[job.company || L("Company not stated", "Perusahaan tidak disebut"), job.location || L("Location not stated", "Lokasi tidak disebut")].join(" · ")}</div>
        <div style={{ ...muted, marginTop: 4 }}>
          {L("Salary", "Gaji")}: {job.salary || L("Not stated", "Tidak disebut")} · {job.platform}
          {job.postedAt ? ` · ${job.postedAt.slice(0, 10)}` : ""}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <Link href={`/jobs/detail?id=${encodeURIComponent(job.id)}`} style={{ ...btn(true), textDecoration: "none" }}>
            {L("Open", "Buka")}
          </Link>
          <button type="button" style={btn()} onClick={() => toggleSave(job)} data-save-job={id}>
            {saved ? L("✓ Saved", "✓ Tersimpan") : L("Save job", "Simpan lowongan")}
          </button>
        </div>
      </div>
      {score !== null && (
        <div style={{ textAlign: "center", minWidth: 60 }}>
          <div style={{ fontSize: 26, fontWeight: 500, color: BLUE, fontFamily: "var(--font-mono, monospace)", lineHeight: 1 }}>{score}</div>
          <div style={label}>{L("match", "cocok")}</div>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- JobCompare -------------------------------- */

export const JobCompare = defineComponent({
  name: "JobCompare",
  description:
    "Side-by-side table of 2-3 real vacancies (ids from DATA or searchJobs only). The app computes match score, matched and missing skills, location, salary ('Not stated' when missing) and warning labels from the real data. " +
    "verdict: optional 1-2 sentences of your own advice on which fits the user better and why, based only on the table and the CV. Use when the user wants to compare jobs.",
  props: z.object({ jobIds: z.array(z.string()), verdict: z.string().optional() }),
  component: ({ props }) => <JobCompareView ids={list<string>(props.jobIds).slice(0, 3)} verdict={props.verdict} />,
});

function JobCompareView({ ids, verdict }: { ids: string[]; verdict?: string }) {
  const L = useL();
  const lang = useApp((s) => s.lang);
  const names = (list: string[]) => list.map((k) => skillName(k, lang)).join(", ");
  const cv = useApp((s) => s.cv);
  const all = useJobs((s) => ids.map((id) => s.find(id)));
  const jobs = all.filter((j): j is Job => !!j);
  if (!jobs.length) return <div style={card}>{L("These jobs are not in your data.", "Lowongan ini tidak ada di datamu.")}</div>;
  const rows: [string, (j: Job) => React.ReactNode][] = [
    [L("Match", "Kecocokan"), (j) => (cv ? <b style={{ color: BLUE, fontSize: 18 }}>{matchJob(cv, j).score}</b> : "—")],
    [L("Skills you have", "Keahlian yang kamu punya"), (j) => (cv ? names(matchJob(cv, j).have) || "—" : "—")],
    [L("Missing skills", "Keahlian yang belum ada"), (j) => (cv ? names(matchJob(cv, j).missing.slice(0, 6)) || "—" : "—")],
    [L("Location", "Lokasi"), (j) => j.location || L("Not stated", "Tidak disebut")],
    [L("Salary", "Gaji"), (j) => j.salary || L("Not stated", "Tidak disebut")],
    [
      L("Check", "Periksa"),
      (j) => {
        const bad = jobLabels(j).filter((l) => !l.ok).length;
        return bad ? L(`${bad} thing(s) to check`, `${bad} hal perlu dicek`) : L("Looks complete", "Tampak lengkap");
      },
    ],
    [L("Source", "Sumber"), (j) => j.platform],
  ];
  return (
    <div style={{ ...card, padding: 0, overflow: "hidden" }} data-component="JobCompare">
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>
              <th style={{ padding: 12 }} />
              {jobs.map((j) => (
                <th key={j.id} style={{ padding: 12, textAlign: "left", verticalAlign: "top", fontWeight: 500, fontSize: 14 }}>
                  <Link href={`/jobs/detail?id=${encodeURIComponent(j.id)}`} style={{ color: INK }}>
                    {j.title}
                  </Link>
                  <div style={muted}>{j.company || L("Company not stated", "Perusahaan tidak disebut")}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, cell]) => (
              <tr key={name} style={{ borderTop: "1px solid #eef0f3" }}>
                <td style={{ padding: "10px 12px", ...label, verticalAlign: "top", width: 120 }}>{name}</td>
                {jobs.map((j) => (
                  <td key={j.id} style={{ padding: "10px 12px", verticalAlign: "top", lineHeight: 1.45 }}>
                    {cell(j)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {verdict && (
        <div style={{ padding: "12px 16px", borderTop: "1px solid #eef0f3", background: "#f7f9fc", fontSize: 14, lineHeight: 1.5 }}>
          <span style={{ ...label, marginRight: 8 }}>{L("AI opinion", "Pendapat AI")}</span>
          {verdict}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- GapList ---------------------------------- */

export const GapList = defineComponent({
  name: "GapList",
  description:
    "Keywords a vacancy asks for that the user's CV does not show yet. Each row has two buttons: 'Write a sentence from my experience' (opens honest CV suggestions) and " +
    "'I don't have this yet' (opens a learning tip). jobId: the vacancy id when known. Use after a job analysis or when the user asks what they are missing.",
  props: z.object({ keywords: z.array(z.string()), jobId: z.string().optional(), jobTitle: z.string().optional() }),
  component: ({ props }) => <GapListView keywords={list<string>(props.keywords).slice(0, 10)} jobId={props.jobId} jobTitle={props.jobTitle} />,
});

function GapListView({ keywords, jobId, jobTitle }: { keywords: string[]; jobId?: string; jobTitle?: string }) {
  const L = useL();
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const onKeyword = useTailor((s) => s.onKeyword);
  const tailorJob = useTailor((s) => s.jobId);
  const job = useJob(jobId ?? "");
  const title = job?.title ?? jobTitle ?? "";
  const forJob = title ? L(` for the job "${title}"`, ` untuk lowongan "${title}"`) : "";
  return (
    <div style={card} data-component="GapList">
      <div style={titleText}>{L("Not in your CV yet", "Belum ada di CV-mu")}</div>
      <div style={{ ...muted, marginBottom: 12 }}>{L("Add only what is true. If you don't have it yet, get a learning tip.", "Tambahkan hanya yang benar. Kalau belum punya, minta tips belajar.")}</div>
      {keywords.length === 0 && <div style={muted}>{L("Nothing missing: your CV covers the keywords we found.", "Tidak ada yang kurang: CV-mu sudah memuat kata kunci yang kami temukan.")}</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {keywords.map((k) => (
          <div key={k} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: "1px solid #eef0f3" }}>
            <span style={{ ...chip, cursor: "default", minWidth: 0 }}>{k}</span>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              disabled={streaming}
              style={btn(true)}
              data-gap-write={k}
              onClick={() =>
                onKeyword && (!jobId || jobId === tailorJob)
                  ? onKeyword(k)
                  : trigger(L(`Write a CV sentence that uses "${k}" from my real experience${forJob}.`, `Tulis kalimat CV yang memakai "${k}" dari pengalamanku yang nyata${forJob}.`))
              }
            >
              {L("Write a sentence from my experience", "Tulis kalimat dari pengalamanku")}
            </button>
            <button
              type="button"
              disabled={streaming}
              style={btn()}
              data-gap-learn={k}
              onClick={() => trigger(L(`I don't have "${k}" yet. Give me an honest learning tip.`, `Aku belum punya "${k}". Beri aku tips belajar yang jujur.`))}
            >
              {L("I don't have this yet → learning tip", "Belum punya → tips belajar")}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------- ApplicationPack ------------------------------ */

export const ApplicationPack = defineComponent({
  name: "ApplicationPack",
  description:
    "Ready-to-send application texts for ONE vacancy: a short WhatsApp message, an email (subject + body) and a short cover letter (max ~180 words). " +
    "The user can edit and copy each. Use ONLY facts from the user's CV and the vacancy text; write the user's name as [NAMA] and contact details as [HP]/[EMAIL] (the app fills them in). " +
    "Never invent achievements, numbers, company facts or salary. jobId: the vacancy id when known.",
  props: z.object({
    jobTitle: z.string(),
    company: z.string(),
    whatsapp: z.string(),
    emailSubject: z.string(),
    emailBody: z.string(),
    coverLetter: z.string(),
    jobId: z.string().optional(),
  }),
  component: ({ props }) => <ApplicationPackView {...props} />,
});

function ApplicationPackView(props: { jobTitle: string; company: string; whatsapp: string; emailSubject: string; emailBody: string; coverLetter: string; jobId?: string }) {
  const L = useL();
  const job = useJob(props.jobId ?? "");
  const cv = useApp((s) => s.cv);
  const profile = useApp((s) => s.profile);
  // Allowed facts: the user's own words, their CV, profile, and the vacancy itself.
  const sources = [
    ...useHonestySources(),
    cv ? cvToPlainText(cv) : "",
    Object.values(profile).filter((v) => typeof v === "string" && v.length < 200).join(" "),
    props.jobTitle,
    props.company,
    job ? `${job.title} ${job.company} ${job.location} ${job.description}` : "",
  ];
  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 16 }} data-component="ApplicationPack">
      <div>
        <div style={titleText}>{L("Application pack", "Paket lamaran")}</div>
        <div style={muted}>
          {props.jobTitle} · {props.company || L("Company not stated", "Perusahaan tidak disebut")}
        </div>
      </div>
      <PackField name={L("WhatsApp message", "Pesan WhatsApp")} text={props.whatsapp} sources={sources} rows={4} id="whatsapp" />
      <PackField name={L("Email subject", "Subjek email")} text={props.emailSubject} sources={sources} rows={1} id="subject" />
      <PackField name={L("Email body", "Isi email")} text={props.emailBody} sources={sources} rows={7} id="email" />
      <PackField name={L("Cover letter", "Surat lamaran")} text={props.coverLetter} sources={sources} rows={9} id="cover" />
      {props.jobId ? (
        <Link href={`/interview?new=1&job=${encodeURIComponent(props.jobId)}`} style={{ ...btn(true), display: "inline-block", marginTop: 14, textDecoration: "none" }} data-practice-link>
          {L("Practice interview for this job", "Latihan wawancara untuk lowongan ini")} →
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Ordinary words of an application letter (greetings, thanks, "applying", "attached"…). They say
 * nothing about the person, so they are not flagged; names, numbers and skills still are.
 */
const LETTER_WORDS = `halo hai hello hi dear yth kepada bapak ibu sir madam tim rekrutmen recruitment recruiter hiring hrd hr manager
perkenalkan perkenalan nama name introduce tertarik interested interest melamar lamaran apply applying application
posisi position lowongan vacancy opening role terima kasih thank thanks hormat regards sincerely salam best kind
mohon please berharap harap harapan hope look forward kesempatan opportunity wawancara interview diskusi discuss
lampirkan melampirkan terlampir lampiran attached attach attachment dokumen document documents pendukung supporting
siap ready hubungi menghubungi contact reach waktu time mana where which besar great would like love senang glad
berkontribusi kontribusi contribute bergabung join joining menyampaikan submit mengirimkan send sent semoga
informasi information info lebih lanjut further detail details berikut following below tersebut that terbiasa
used accustomed menarik excited excellent sebelumnya previously writing write express have having has had
eager keen bring background how fully consideration additionally furthermore moreover believe confident would could
will can may ingin berminat seleksi tahap selanjutnya next step steps`;

function PackField({ name, text, sources, rows, id }: { name: string; text: string; sources: string[]; rows: number; id: string }) {
  const L = useL();
  const streaming = useIsStreaming();
  const [edited, setEdited] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const value = edited ?? String(text ?? "");
  const flagged = streaming ? [] : checkHonesty(value, [...sources, LETTER_WORDS]).flagged;
  const placeholders = value.match(/\[[^\]\n]{1,40}\]/g) ?? [];
  async function copy() {
    if ((flagged.length || placeholders.length) && !confirm) {
      setConfirm(true);
      return;
    }
    await navigator.clipboard?.writeText(value).catch(() => {});
    setConfirm(false);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-pack={id}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={label}>{name}</span>
        <button type="button" style={btn(!confirm)} onClick={copy} disabled={streaming} data-copy={id}>
          {copied ? L("Copied ✓", "Tersalin ✓") : confirm ? L("Copy anyway", "Tetap salin") : L("Copy", "Salin")}
        </button>
      </div>
      <textarea
        value={value}
        rows={rows}
        onChange={(e) => setEdited(e.target.value)}
        style={{ width: "100%", boxSizing: "border-box", border: "1px solid #dcdee3", borderRadius: 10, padding: 10, fontFamily: "inherit", fontSize: 14, lineHeight: 1.5, resize: "vertical" }}
      />
      {(flagged.length > 0 || placeholders.length > 0) && (
        <div className="flag-note" style={{ fontSize: 12 }} data-pack-flags={id}>
          {placeholders.length > 0 && <div>{L(`Fill in: ${placeholders.join(", ")}`, `Isi dulu: ${placeholders.join(", ")}`)}</div>}
          {flagged.length > 0 && (
            <div>
              {L("Not found in your story, CV or the job post — check it is true:", "Tidak ada di ceritamu, CV, atau lowongan — pastikan benar:")} {flagged.slice(0, 8).join(", ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- NextSteps --------------------------------- */

const APP_LINKS = ["/story", "/edit", "/design", "/jobs", "/today", "/interview"] as const;

export const NextStep = defineComponent({
  name: "NextStep",
  description:
    "One next step inside NextSteps. label: short button text. prompt: the full question to send to iwantwork when clicked (a self-contained request that opens the next AI screen). " +
    "href: instead of a prompt, open an app page: one of /story, /edit, /design, /jobs, /today, /interview (mock interview; set jobId to practise for that job). description: optional one line.",
  props: z.object({ label: z.string(), prompt: z.string().optional(), href: z.enum(APP_LINKS).optional(), description: z.string().optional(), jobId: z.string().optional() }),
  component: () => null,
});

export const NextSteps = defineComponent({
  name: "NextSteps",
  description:
    "A short list (2-4) of next steps; each is a button that opens the next AI screen (prompt) or an app page (href). Put it at the end of most screens so the user can keep going.",
  props: z.object({ steps: z.array(NextStep.ref), title: z.string().optional() }),
  component: ({ props }) => <NextStepsView title={props.title} steps={list<{ props?: Record<string, unknown> }>(props.steps).map((s) => (s?.props ?? s) as Record<string, unknown>)} />,
});

function NextStepsView({ title, steps: all }: { title?: string; steps: Record<string, unknown>[] }) {
  const L = useL();
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const hasCv = useApp((s) => !!s.cv);
  const steps = streaming ? all : stepsForUser(all, hasCv, L);
  return (
    <div style={{ ...card, background: INK, color: "#fff", border: "1px solid #1d1f24" }} data-component="NextSteps">
      <div style={{ ...label, color: "#8b8f98", marginBottom: 10 }}>{title || L("next steps", "langkah berikutnya")}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.map((s, i) => {
          const text = String(s.label ?? "");
          const app = APP_LINKS.includes(s.href as (typeof APP_LINKS)[number]) ? String(s.href) : "";
          // the interview page starts fresh each time it is opened from here
          const href = app === "/interview" ? `/interview?new=1${s.jobId ? `&job=${encodeURIComponent(String(s.jobId))}` : ""}` : app;
          const inner = (
            <>
              <span style={{ fontFamily: "var(--font-mono, monospace)", color: BLUE, marginRight: 10 }}>{String(i + 1).padStart(2, "0")}</span>
              <span style={{ flex: 1 }}>
                <span style={{ fontWeight: 500 }}>{text}</span>
                {s.description ? <span style={{ display: "block", fontSize: 12, color: "#a5a8b0", marginTop: 2 }}>{String(s.description)}</span> : null}
              </span>
              <span style={{ color: BLUE }}>→</span>
            </>
          );
          const style: React.CSSProperties = {
            display: "flex",
            alignItems: "center",
            width: "100%",
            textAlign: "left",
            background: "#141519",
            color: "#fff",
            border: "1px solid #24262c",
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 14,
            cursor: "pointer",
            fontFamily: "inherit",
            textDecoration: "none",
          };
          return href ? (
            <Link key={i} href={href} style={style} data-next-step={text}>
              {inner}
            </Link>
          ) : (
            <button key={i} type="button" disabled={streaming || !s.prompt} style={style} data-next-step={text} onClick={() => trigger(String(s.prompt ?? text))}>
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* --------------------------------- HonestNote -------------------------------- */

export const HonestNote = defineComponent({
  name: "HonestNote",
  description:
    "A small honest warning box. kind: 'missing' (information is not available, e.g. salary not stated), 'ai' (this is an AI assessment and can be wrong), 'source' (where the data comes from). " +
    "Use it whenever you could not find a fact, or to say what data a screen is based on. text: one or two sentences.",
  props: z.object({ kind: z.enum(["missing", "ai", "source"]), text: z.string() }),
  component: ({ props }) => <HonestNoteView kind={props.kind} text={props.text} />,
});

function HonestNoteView({ kind, text }: { kind: "missing" | "ai" | "source"; text: string }) {
  const L = useL();
  const look = {
    missing: { bg: "#fff3c4", fg: "#6b4a00", line: "#e8b600", tag: L("not available", "tidak tersedia") },
    ai: { bg: "#f2f3f5", fg: "#3a3d44", line: "#c9ccd3", tag: L("AI can be wrong", "AI bisa salah") },
    source: { bg: "#eaf3ff", fg: "#0b4f9c", line: BLUE, tag: L("data source", "sumber data") },
  }[kind] ?? { bg: "#f2f3f5", fg: "#3a3d44", line: "#c9ccd3", tag: "" };
  return (
    <div style={{ background: look.bg, color: look.fg, borderRadius: 12, padding: "10px 14px", boxShadow: `inset 0 -2px 0 ${look.line}`, fontSize: 14, lineHeight: 1.5, width: "100%", boxSizing: "border-box" }} data-component="HonestNote">
      {/* the tag on its own line, so it never runs into the sentence */}
      <div style={{ ...label, color: look.fg, marginBottom: 2 }}>{look.tag}</div>
      <div>{text}</div>
    </div>
  );
}

/* ------------------------------ CvVersionCompare ----------------------------- */

export const CvVersionCompare = defineComponent({
  name: "CvVersionCompare",
  description:
    "Compares the base CV with one saved tailored CV (sentences and skills added or changed). versionId: an id from DATA.tailoredCvs; omit for the newest. The app computes the differences itself.",
  props: z.object({ versionId: z.string().optional() }),
  component: ({ props }) => <CvVersionCompareView versionId={props.versionId} />,
});

function CvVersionCompareView({ versionId }: { versionId?: string }) {
  const L = useL();
  const base = useApp((s) => s.cv);
  const versions = useApp((s) => s.tailored);
  const v = versions.find((x) => x.id === versionId) ?? versions[0];
  if (!base || !v) return <div style={card}>{L("No tailored CV saved yet.", "Belum ada CV khusus yang disimpan.")}</div>;
  const sentences = (cv: typeof base) => [cv.summary, ...cv.experiences.flatMap((e) => e.bullets), ...cv.extras.flatMap((x) => x.items)].flatMap((t) => splitSentences(t));
  const before = new Set(sentences(base));
  const after = sentences(v.cv);
  const added = after.filter((s) => !before.has(s));
  const removed = sentences(base).filter((s) => !after.includes(s));
  const skills = v.cv.skills.filter((k) => !base.skills.includes(k));
  return (
    <div style={card} data-component="CvVersionCompare">
      <div style={titleText}>{L("Base CV vs tailored CV", "CV dasar vs CV khusus")}</div>
      <div style={{ ...muted, marginBottom: 12 }}>
        {v.jobTitle} · {v.company || "-"} · {v.createdAt.slice(0, 10)}
      </div>
      {!added.length && !removed.length && !skills.length && <div style={muted}>{L("No differences.", "Tidak ada perbedaan.")}</div>}
      {added.map((s) => (
        <div key={s} style={{ fontSize: 14, lineHeight: 1.5, padding: "6px 10px", borderLeft: `3px solid ${BLUE}`, background: "#f3f8ff", marginBottom: 6 }}>
          <span style={{ ...label, marginRight: 6 }}>+ {L("added", "ditambah")}</span>
          {s}
        </div>
      ))}
      {removed.map((s) => (
        <div key={s} style={{ fontSize: 14, lineHeight: 1.5, padding: "6px 10px", borderLeft: "3px solid #c9ccd3", color: "#5d6068", marginBottom: 6, textDecoration: "line-through" }}>
          {s}
        </div>
      ))}
      {skills.length > 0 && (
        <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={label}>+ {L("skills", "keahlian")}</span>
          {skills.map((k) => (
            <span key={k} style={{ ...chip, cursor: "default" }}>
              {k}
            </span>
          ))}
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <Link href={`/design?version=${v.id}`} style={{ ...btn(), textDecoration: "none", display: "inline-block" }}>
          {L("Open tailored CV", "Buka CV khusus")}
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------ InterviewPrepCard ----------------------------- */

export const PrepTopic = defineComponent({
  name: "PrepTopic",
  description: "One likely interview topic inside InterviewPrepCard: topic (2-5 words), why (one line tied to the vacancy text), question (one practice question).",
  props: z.object({ topic: z.string(), why: z.string(), question: z.string() }),
  component: () => null,
});

export const InterviewPrepCard = defineComponent({
  name: "InterviewPrepCard",
  description:
    "Topics an interviewer will likely ask about for ONE vacancy (3-5 PrepTopic), each with a 'Practice this' button, plus a link to the full mock interview. Set jobId (from DATA) when known. Base topics only on the vacancy text and the CV.",
  props: z.object({ jobTitle: z.string(), topics: z.array(PrepTopic.ref), jobId: z.string().optional() }),
  component: ({ props }) => <InterviewPrepView jobId={props.jobId} jobTitle={props.jobTitle} topics={list<{ props?: Record<string, unknown> }>(props.topics).map((t) => (t?.props ?? t) as Record<string, unknown>)} />,
});

function InterviewPrepView({ jobTitle, topics, jobId }: { jobTitle: string; topics: Record<string, unknown>[]; jobId?: string }) {
  const L = useL();
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  return (
    <div style={card} data-component="InterviewPrepCard">
      <div style={titleText}>{L("Interview prep", "Persiapan wawancara")}</div>
      <div style={{ ...muted, marginBottom: 12 }}>{jobTitle}</div>
      <Link href={`/interview?new=1${jobId ? `&job=${encodeURIComponent(jobId)}` : ""}`} style={{ ...btn(true), display: "inline-block", marginBottom: 8, textDecoration: "none" }} data-practice-link>
        {L("Start a mock interview for this job", "Mulai simulasi wawancara untuk lowongan ini")} →
      </Link>
      {topics.map((t, i) => (
        <div key={i} style={{ padding: "12px 0", borderTop: "1px solid #eef0f3", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 500 }}>{String(t.topic ?? "")}</div>
            <div style={muted}>{String(t.why ?? "")}</div>
            <div style={{ fontSize: 14, marginTop: 6 }}>“{String(t.question ?? "")}”</div>
          </div>
          <button
            type="button"
            style={btn(true)}
            disabled={streaming}
            data-practice={String(t.topic ?? i)}
            onClick={() =>
              trigger(
                L(
                  `Practice interview for ${jobTitle}: ask me "${String(t.question ?? "")}" and let me type my answer.`,
                  `Latihan wawancara untuk ${jobTitle}: tanyakan "${String(t.question ?? "")}" dan biarkan aku mengetik jawabanku.`,
                ),
              )
            }
          >
            {L("Practice this", "Latih ini")}
          </button>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ StatTile / ProgressCard ----------------------------- */

export const StatTile = defineComponent({
  name: "StatTile",
  description: "One big number with a label, e.g. saved jobs or average match. value must come from DATA (counts, scores); never invent it. hint: optional short line.",
  props: z.object({ label: z.string(), value: z.union([z.string(), z.number()]), hint: z.string().optional() }),
  component: ({ props }) => (
    <div style={{ ...card, background: "#f4f5f7", borderRadius: 20, position: "relative", overflow: "hidden", minWidth: 140 }} data-component="StatTile">
      <div style={{ position: "absolute", inset: "45% -25% -45% -25%", background: "radial-gradient(closest-side, rgba(41,141,255,.22), rgba(41,141,255,0))" }} />
      <div style={{ position: "relative" }}>
        <div style={{ fontSize: 40, fontWeight: 500, letterSpacing: "-0.04em", lineHeight: 1, color: INK }}>{String(props.value ?? "")}</div>
        <div style={{ fontSize: 13, color: "#3a3d44", marginTop: 10 }}>{props.label}</div>
        {props.hint ? <div style={{ ...muted, fontSize: 12, marginTop: 2 }}>{props.hint}</div> : null}
      </div>
    </div>
  ),
});

export const ProgressCard = defineComponent({
  name: "ProgressCard",
  description:
    "The user's progress through iwantwork (CV written, CV complete, design chosen, jobs saved, tailored CVs, interview practice), computed by the app from this browser's data. No props needed besides an optional title.",
  props: z.object({ title: z.string().optional() }),
  component: ({ props }) => <ProgressView title={props.title} />,
});

function ProgressView({ title }: { title?: string }) {
  const L = useL();
  const cv = useApp((s) => s.cv);
  const tailored = useApp((s) => s.tailored.length);
  const saved = useJobs((s) => s.saved.length);
  const practised = useInterviews((s) => s.sessions.filter((x) => x.turns.some((t) => t.answer)).length);
  const open = cv ? (cvToPlainText(cv).match(/\[[^\]\n]{1,60}\]/g) ?? []).length : 0;
  const items: [string, boolean, string][] = [
    [L("CV written", "CV ditulis"), !!cv, "/story"],
    [L("No [blanks] left", "Tidak ada [isian] tersisa"), !!cv && open === 0, "/edit"],
    [L("Jobs saved", "Lowongan disimpan"), saved > 0, "/jobs"],
    [L("Tailored CV", "CV khusus"), tailored > 0, "/jobs"],
    [L("Interview practice", "Latihan wawancara"), practised > 0, "/interview"],
  ];
  const done = items.filter((i) => i[1]).length;
  return (
    <div style={card} data-component="ProgressCard">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div style={titleText}>{title || L("Your progress", "Kemajuanmu")}</div>
        <div style={{ fontFamily: "var(--font-mono, monospace)", color: BLUE }}>
          {done}/{items.length}
        </div>
      </div>
      <div style={{ height: 6, background: "#eef0f3", borderRadius: 99, margin: "10px 0 14px" }}>
        <div style={{ width: `${(done / items.length) * 100}%`, height: "100%", background: BLUE, borderRadius: 99 }} />
      </div>
      {items.map(([name, ok, href]) => (
        <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", fontSize: 14 }}>
          <span style={{ width: 18, height: 18, borderRadius: 99, display: "inline-grid", placeItems: "center", fontSize: 11, background: ok ? BLUE : "#eef0f3", color: ok ? "#fff" : "#8b8f98" }}>{ok ? "✓" : ""}</span>
          <span style={{ flex: 1, color: ok ? INK : "#5d6068" }}>{name}</span>
          {!ok && (
            <Link href={href} style={{ fontSize: 12, color: BLUE }}>
              {L("Do it", "Kerjakan")} →
            </Link>
          )}
        </div>
      ))}
      {open > 0 && <div className="flag-note" style={{ fontSize: 12, marginTop: 8 }}>{L(`${open} [blank(s)] still to fill in your CV.`, `${open} [isian] masih perlu diisi di CV-mu.`)}</div>}
    </div>
  );
}
