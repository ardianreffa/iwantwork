"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { type SearchIdeaInput } from "@/components/genui/proactive";
import { ProactivePanel } from "@/components/proactive-panel";
import { type I18nKey, useT } from "@/lib/i18n";
import { useJobs } from "@/lib/job-store";
import { placeFromCv } from "@/lib/job-place";
import { cvProfile, type Job, type JobCountry, JOB_COUNTRIES, jobLabels, type JobSearch, type JobSearchResult, matchJob, suggestKeywords } from "@/lib/jobs";
import { workRoles } from "@/lib/organisation";
import { redact } from "@/lib/pii";
import { useApp } from "@/lib/store";

const COUNTRY_KEY = { id: "jobs.countryId", us: "jobs.countryUs", ph: "jobs.countryPh", my: "jobs.countryMy", sg: "jobs.countrySg" } as const;

export default function JobsPage() {
  return (
    <AppShell>
      <Jobs />
    </AppShell>
  );
}

const SOURCE_NAME = { jsearch: "JSearch", jooble: "Jooble" };

function Jobs() {
  const t = useT();
  const cv = useApp((s) => s.cv);
  const city = useApp((s) => s.profile.city);
  const last = useJobs((s) => s.search);
  const result = useJobs((s) => s.result);
  const setResult = useJobs((s) => s.setResult);
  const cached = useJobs((s) => s.cached);

  const suggested = cv ? suggestKeywords(cv) : [];
  const [chips, setChips] = useState<string[]>(() => [...new Set([...(last?.keywords ?? []), ...suggested])]);
  const [picked, setPicked] = useState<string[]>(() => last?.keywords ?? suggested.slice(0, 1));
  const [extra, setExtra] = useState("");
  // Country and Location come from the CV (city, address, format) unless a search was run before
  const profileAddress = useApp((s) => s.profile.address);
  const cvFormat = useApp((s) => s.format);
  const auto = placeFromCv({ city, address: profileAddress }, cvFormat);
  const [country, setCountry] = useState<JobCountry>(last?.country ?? auto.country);
  const [location, setLocation] = useState(last?.location ?? auto.location);
  const [busy, setBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lang = useApp((s) => s.lang);
  const profileData = useApp((s) => s.profile);

  // A4: after a search the AI shows the top 3 (enough results) or other searches to try (few).
  const proactiveBody = useMemo(() => {
    if (!cv || !result || !last) return null;
    const prof = cvProfile(cv);
    const ranked = result.jobs
      .map((job) => ({ job, m: matchJob(cv, job, prof) }))
      .sort((a, b) => b.m.score - a.m.score);
    const cvBrief = { headline: redact(cv.headline, profileData), roles: workRoles(cv.experiences).map((e) => e.role).slice(0, 4), skills: cv.skills.slice(0, 12) };
    if (ranked.length >= 4) {
      return {
        task: "jobs-top",
        lang,
        data: {
          cv: cvBrief,
          jobs: ranked.slice(0, 8).map(({ job, m }) => ({ id: job.id, title: job.title, company: job.company || null, location: job.location || null, matchScore: m.score, have: m.have.slice(0, 6), missing: m.missing.slice(0, 6), post: job.description.slice(0, 350) })),
        },
      };
    }
    return { task: "jobs-retry", lang, data: { search: last, found: ranked.length, cv: cvBrief } };
  }, [cv, result, last, lang, profileData]);

  if (!cv) {
    return (
      <main className="page page-narrow stack gap-16">
        <h1 className="h2">{t("jobs.title")}</h1>
        <p className="muted">{t("edit.empty")}</p>
        <Link href="/story" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
          {t("edit.toCreate")}
        </Link>
      </main>
    );
  }

  const toggle = (k: string) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= 3 ? [...p.slice(1), k] : [...p, k]));

  function runIdea(idea: SearchIdeaInput) {
    setChips((c) => [...new Set([...idea.keywords, ...c])]);
    setPicked(idea.keywords.slice(0, 3));
    setCountry(idea.country);
    setLocation(idea.location);
    void search({ keywords: idea.keywords.slice(0, 3), country: idea.country, location: idea.location.trim() });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function search(given?: JobSearch) {
    const s: JobSearch = given ?? { keywords: picked, country, location: location.trim() };
    setError(null);
    const hit = cached(s);
    if (hit) {
      setResult(s, hit);
      setFromCache(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only keywords and location leave the browser.
        body: JSON.stringify(s),
      });
      const data = (await res.json()) as JobSearchResult & { error?: { message: string; message_id?: string; type?: string } };
      if (data.error?.type === "rate_limited") {
        setError((lang === "id" && data.error.message_id) || data.error.message);
        return;
      }
      if (!res.ok) throw new Error(data.error?.message ?? `HTTP ${res.status}`);
      setResult(s, data);
      setFromCache(!!data.cached);
    } catch {
      setError(t("jobs.notice.failed", { s: "iwantwork" }));
    } finally {
      setBusy(false);
    }
  }

  const profile = cvProfile(cv);
  const jobs = (result?.jobs ?? [])
    .map((job) => ({ job, match: matchJob(cv, job, profile), labels: jobLabels(job) }))
    .sort((a, b) => b.match.score - a.match.score);

  return (
    <main className="page" style={{ maxWidth: 1200 }}>
      <div className="mono-label">{t("step.jobs").toLowerCase()}</div>
      <h1 className="h1" style={{ fontSize: 40 }}>
        {t("jobs.title")}
      </h1>
      <p className="muted" style={{ marginBottom: 24 }}>
        {t("jobs.lead")}
      </p>

      <div className="split" style={{ gridTemplateColumns: "minmax(0,1fr) 340px" }}>
        <div className="stack gap-16">
          <section className="card stack gap-16" data-testid="job-search">
            <div className="stack gap-8">
              <span className="small" style={{ fontWeight: 500 }}>
                {t("jobs.keywords")}
              </span>
              <div className="row gap-8 wrap">
                {chips.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`chip ${picked.includes(k) ? "on" : ""}`}
                    aria-pressed={picked.includes(k)}
                    onClick={() => toggle(k)}
                  >
                    {picked.includes(k) ? "✓ " : ""}
                    {k}
                  </button>
                ))}
                <form
                  className="row gap-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = extra.trim().slice(0, 40);
                    if (!v) return;
                    setChips((c) => (c.includes(v) ? c : [...c, v]));
                    if (!picked.includes(v)) toggle(v);
                    setExtra("");
                  }}
                >
                  <input
                    className="input"
                    style={{ height: 32, padding: "0 12px", borderRadius: 999, width: 170, fontSize: 13 }}
                    placeholder={`+ ${t("jobs.addKeyword")}`}
                    value={extra}
                    onChange={(e) => setExtra(e.target.value)}
                  />
                </form>
              </div>
            </div>
            <div className="row gap-16 wrap" style={{ alignItems: "flex-end" }}>
              <div className="field">
                <label>{t("jobs.country")}</label>
                <div className="row gap-4">
                  {JOB_COUNTRIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`chip ${country === c ? "on" : ""}`}
                      aria-pressed={country === c}
                      onClick={() => {
                        setCountry(c);
                        // the place from the CV only goes with the CV's own country
                        if (location === auto.location && c !== auto.country) setLocation("");
                        else if (!location.trim() && c === auto.country) setLocation(auto.location);
                      }}
                    >
                      {t(COUNTRY_KEY[c])}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field grow">
                <label htmlFor="job-loc">{t("jobs.location")}</label>
                <input id="job-loc" className="input" value={location} placeholder={t("jobs.locationPh")} onChange={(e) => setLocation(e.target.value.slice(0, 60))} />
              </div>
              <button type="button" className="btn btn-primary" disabled={busy || !picked.length} onClick={() => void search()}>
                {busy ? t("jobs.searching") : t("jobs.search")}
              </button>
            </div>
            <p className="small muted">{t("jobs.sentNote")}</p>
          </section>

          {error && <div className="notice notice-danger">{error}</div>}
          {/* a source that does not cover the country (e.g. Jooble for Indonesia) is expected: only in the technical details */}
          {result?.notices
            .filter((n) => n.kind !== "not_available")
            .map((n) => (
              <div key={n.source} className="notice notice-info small" data-testid="job-notice">
                {t(`jobs.notice.${n.kind}` as I18nKey, { s: SOURCE_NAME[n.source] })}
              </div>
            ))}
          {result && result.notices.length > 0 && (
            <details className="small muted job-tech" data-testid="job-tech">
              <summary>{lang === "en" ? "Search details (technical)" : "Detail pencarian (teknis)"}</summary>
              <ul>
                {result.notices.map((n) => (
                  <li key={n.source}>{t(`jobs.notice.${n.kind}` as I18nKey, { s: SOURCE_NAME[n.source] })}</li>
                ))}
              </ul>
            </details>
          )}

          {!busy && proactiveBody && (
            <ProactivePanel
              id={proactiveBody.task === "jobs-top" ? "jobs-top" : "jobs-retry"}
              followData
              body={proactiveBody}
              title={proactiveBody.task === "jobs-top" ? ["Best matches for your CV", "Paling cocok untuk CV-mu"] : ["Try these searches", "Coba pencarian ini"]}
              question={t(proactiveBody.task === "jobs-top" ? "jobs.topQuestion" : "jobs.retryQuestion")}
              actions={{ search: runIdea }}
            />
          )}

          {result && (
            <div className="row gap-8" style={{ justifyContent: "space-between" }}>
              <span className="h3">{t("jobs.results", { n: String(jobs.length) })}</span>
              {fromCache && <span className="badge badge-gray">{t("jobs.fromCache")}</span>}
            </div>
          )}
          {result && !jobs.length && <p className="muted">{t("jobs.none")}</p>}
          {jobs.map(({ job, match, labels }) => (
            <JobCard key={job.id} job={job} score={match.score} labels={labels} />
          ))}
          {jobs.length > 0 && <p className="small muted">{t("jobs.labelsNote")}</p>}
        </div>

        <aside className="sticky">
          <SavedTailored />
        </aside>
      </div>
    </main>
  );
}

function formatDate(iso: string, lang: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(lang === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function JobCard({ job, score, labels }: { job: Job; score: number; labels: ReturnType<typeof jobLabels> }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const date = formatDate(job.postedAt, lang);
  return (
    <article className="card stack gap-12" data-testid="job-card">
      <div className="row gap-16" style={{ alignItems: "flex-start" }}>
        <div className="grow stack gap-4">
          <h2 className="h3" style={{ fontSize: 18 }}>
            {job.title}
          </h2>
          <div className="small muted">
            {[job.company, job.location, date && t("jobs.posted", { d: date })].filter(Boolean).join(" · ")}
          </div>
          <div className="small">{job.salary || <span className="muted">{t("jobs.noSalary")}</span>}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="mono" style={{ fontSize: 28, fontWeight: 500, letterSpacing: "-0.04em", color: "var(--accent)", lineHeight: 1 }}>
            {score}%
          </div>
          <div className="mono small muted">{t("jobs.match")}</div>
        </div>
      </div>
      <div className="row gap-4 wrap">
        <span className="badge badge-gray">{job.platform}</span>
        {labels.map((l) => (
          <span key={l.id} className={`badge ${l.ok ? "" : "badge-warn"}`} data-label={`${l.id}-${l.ok ? "ok" : "bad"}`}>
            {l.ok ? "✓ " : "! "}
            {t(`jobs.label.${l.id}.${l.ok ? "ok" : "bad"}` as I18nKey)}
          </span>
        ))}
      </div>
      <div className="row gap-8">
        <Link href={`/jobs/detail?id=${encodeURIComponent(job.id)}`} className="btn btn-primary btn-sm">
          {t("jobs.detail")}
        </Link>
        <a href={job.link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
          {t("jobs.apply", { p: job.platform })} ↗
        </a>
      </div>
    </article>
  );
}

function SavedTailored() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const list = useApp((s) => s.tailored);
  const remove = useApp((s) => s.deleteTailored);
  return (
    <section className="card stack gap-12" data-testid="tailored-list">
      <h2 className="h3">{t("jobs.saved")}</h2>
      {!list.length && <p className="small muted">{t("jobs.savedEmpty")}</p>}
      {list.map((x) => (
        <div key={x.id} className="stack gap-8" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          <div>
            <div style={{ fontWeight: 500 }}>{x.jobTitle}</div>
            <div className="small muted">
              {x.company} · {formatDate(x.createdAt, lang)}
            </div>
          </div>
          <div className="row gap-8">
            <Link href={`/design?version=${x.id}`} className="btn btn-ghost btn-sm">
              {t("jobs.open")}
            </Link>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                if (window.confirm(t("jobs.deleteConfirm"))) remove(x.id);
              }}
            >
              {t("jobs.delete")}
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
