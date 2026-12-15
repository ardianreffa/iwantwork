"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell, Toast } from "@/components/app-shell";
import { ChainView, useChainRunner } from "@/components/screen-chain";
import { cvToPlainText, newId } from "@/lib/cv";
import { type I18nKey, useT } from "@/lib/i18n";
import { useJobs, useTailor } from "@/lib/job-store";
import { type Job, jobLabels, matchJob, skillName } from "@/lib/jobs";
import { redact } from "@/lib/pii";
import { useApp } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";

export default function JobDetailPage() {
  return (
    <AppShell>
      <Suspense>
        <JobDetailRoute />
      </Suspense>
    </AppShell>
  );
}

function JobDetailRoute() {
  const t = useT();
  const id = useSearchParams().get("id") ?? "";
  const job = useJobs((s) => s.find(id));
  const cv = useApp((s) => s.cv);
  if (!job || !cv) {
    return (
      <main className="page page-narrow stack gap-16">
        <p className="muted">{t("jobs.notFound")}</p>
        <Link href="/jobs" className="btn btn-ghost" style={{ alignSelf: "flex-start" }}>
          {t("jobs.back")}
        </Link>
      </main>
    );
  }
  return <JobDetail key={job.id} job={job} />;
}

function JobDetail({ job }: { job: Job }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const baseCv = useApp((s) => s.cv)!;
  const profile = useApp((s) => s.profile);
  const saveTailored = useApp((s) => s.saveTailored);
  const savedProgram = useJobs((s) => s.analysis[job.id] ?? "");
  const savedMeta = useJobs((s) => s.analysisMeta[job.id] ?? null);
  const saved = useJobs((s) => s.saved.some((j) => j.id === job.id));
  const toggleSave = useJobs((s) => s.toggleSave);
  const setAnalysis = useJobs((s) => s.setAnalysis);
  const start = useTailor((s) => s.start);
  const tailored = useTailor((s) => s.cv);
  const added = useTailor((s) => s.added);
  const removeAdded = useTailor((s) => s.remove);
  const setOnKeyword = useTailor((s) => s.setOnKeyword);

  const analysis = useAiScreen(savedProgram, savedMeta);
  // Screens that follow the analysis (keyword help, application pack, interview prep…), with Back.
  const chain = useChainRunner(`job:${job.id}`, "job-detail", job.id);
  const [keyword, setKeyword] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const helpRef = useRef<HTMLDivElement>(null);

  const match = matchJob(baseCv, job);
  const labels = jobLabels(job);
  const status = labels.some((l) => !l.ok && (l.id === "fee" || l.id === "whatsapp"))
    ? "red_flags"
    : labels.some((l) => !l.ok)
      ? "incomplete"
      : "complete";
  const context = redact(cvToPlainText(baseCv), profile);

  useEffect(() => {
    start(job.id, baseCv);
  }, [job.id, baseCv, start]);

  async function analyse(fresh = false) {
    const res = await analysis.run(
      {
      task: "job-match",
      lang,
      job: { id: job.id, title: job.title, company: job.company, location: job.location, description: job.description },
      score: match.score,
      status,
      have: match.have.map((k) => skillName(k, lang)),
      missing: match.missing.map((k) => skillName(k, lang)),
      context,
      },
      t("jobs.analysisQuestion"),
      { fresh },
    );
    if (res) setAnalysis(job.id, res.program, res.meta);
  }

  // Run the analysis once per job; the result is kept in this browser.
  // (A timer, so React's dev double-mount cancels the first one instead of aborting the request.)
  useEffect(() => {
    if (savedProgram) return;
    const timer = setTimeout(() => void analyse(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per job
  }, []);

  // A click on a keyword chip in the JobMatchCard asks for suggestions.
  function ask(k: string) {
    setKeyword(k);
    helpRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    void chain.run(
      {
      task: "keyword-help",
      lang,
      keyword: k,
      jobTitle: job.title,
      jobId: job.id,
      context,
      experiences: baseCv.experiences.map((e) => redact([e.role, e.organization].filter(Boolean).join(" — "), profile)),
      activities: baseCv.extras.filter((x) => x.kind !== "other").flatMap((x) => x.items).map((i) => redact(i, profile)),
      },
      t("jobs.keywordTitle", { k }),
    );
  }
  // Keep the chip handler current (the store does not re-render this page).
  useEffect(() => {
    setOnKeyword(ask);
  });
  useEffect(() => () => setOnKeyword(null), [setOnKeyword]);

  function save() {
    if (!tailored) return;
    const id = savedId ?? newId();
    saveTailored({ id, createdAt: new Date().toISOString(), jobTitle: job.title, company: job.company, jobLink: job.link, cv: tailored });
    setSavedId(id);
    setToast(t("jobs.savedToast"));
    setTimeout(() => setToast(null), 3000);
  }

  return (
    <main className="page" style={{ maxWidth: 1240 }}>
      <Link href="/jobs" className="small muted">
        {t("jobs.back")}
      </Link>
      <div className="row gap-16" style={{ alignItems: "flex-end", margin: "16px 0 24px" }}>
        <div className="grow">
          <div className="mono-label">{job.platform}</div>
          <h1 className="h1" style={{ fontSize: 36, margin: "12px 0 4px" }}>
            {job.title}
          </h1>
          <div className="muted">{[job.company, job.location].filter(Boolean).join(" · ")}</div>
        </div>
        <Link href={`/interview?new=1&job=${encodeURIComponent(job.id)}`} className="btn btn-ghost" data-testid="practice-interview">
          {t("jobs.practiceInterview")}
        </Link>
        <button type="button" className="btn btn-ghost" onClick={() => toggleSave(job)} data-testid="save-job">
          {saved ? t("jobs.savedJob") : t("jobs.saveJob")}
        </button>
        <a href={job.link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
          {t("jobs.apply", { p: job.platform })} ↗
        </a>
      </div>

      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) 380px" }}>
        <div className="stack gap-16">
          <section className="ai-area" data-testid="job-analysis">
            <AiScreenView
              program={analysis.program}
              streaming={analysis.streaming}
              error={analysis.error}
              meta={analysis.meta}
              onAction={(e) => {
                helpRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                chain.onAction(e);
              }}
            />
            {!analysis.streaming && (
              <button type="button" className="link-btn small" style={{ marginTop: 12 }} onClick={() => void analyse(true)}>
                {t("jobs.reanalyse")}
              </button>
            )}
          </section>

          <section ref={helpRef} className="stack gap-12" data-testid="keyword-help" style={{ scrollMarginTop: 96 }}>
            <h2 className="h3">{keyword && chain.ai.streaming ? t("jobs.keywordTitle", { k: keyword }) : t("jobs.nextScreens")}</h2>
            <ChainView runner={chain} empty={<p className="small muted">{t("jobs.keywordHint")}</p>} />
          </section>

          <details className="card">
            <summary className="h3" style={{ cursor: "pointer" }}>
              {t("jobs.description")}
            </summary>
            <p className="small" style={{ whiteSpace: "pre-wrap", marginTop: 12, lineHeight: 1.6 }}>
              {job.description}
            </p>
          </details>
        </div>

        <aside className="stack gap-16 sticky">
          <section className="card stack gap-8" data-testid="job-checklist">
            <h2 className="h3">{t("jobs.checklist")}</h2>
            {labels.map((l) => (
              <div key={l.id} className="row gap-8 small">
                <span style={{ color: l.ok ? "var(--accent)" : "var(--warn-ink)", fontWeight: 600, width: 14 }}>{l.ok ? "✓" : "!"}</span>
                <span>{t(`jobs.label.${l.id}.${l.ok ? "ok" : "bad"}` as I18nKey)}</span>
              </div>
            ))}
            <p className="small muted" style={{ marginTop: 4 }}>
              {t("jobs.labelsNote")}
            </p>
          </section>

          <section className="card stack gap-12" data-testid="tailor-panel">
            <h2 className="h3">{t("jobs.changes")}</h2>
            {!added.length && <p className="small muted">{t("jobs.noChanges")}</p>}
            {added.map((a) => (
              <div key={a.id} className="row gap-8 small" style={{ alignItems: "flex-start" }}>
                <span className="badge badge-gray">{t(a.kind === "skill" ? "section.skills" : a.kind === "summary" ? "section.summary" : a.kind === "activity" ? "section.activities" : "section.experience")}</span>
                <span className="grow">{a.text}</span>
                <button type="button" className="icon-btn" aria-label={t("jobs.delete")} onClick={() => removeAdded(a.id)}>
                  ×
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-primary" style={{ whiteSpace: "normal", height: "auto", minHeight: 44, padding: "10px 20px" }} onClick={save}>
              {t("jobs.saveTailored", { t: job.title, c: job.company || "-" })}
            </button>
            {savedId && (
              <Link href={`/design?version=${savedId}`} className="btn btn-ghost" data-testid="download-tailored">
                {t("jobs.downloadTailored")}
              </Link>
            )}
          </section>
        </aside>
      </div>
      <Toast text={toast} />
    </main>
  );
}
