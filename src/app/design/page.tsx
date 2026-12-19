"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import { AiStylePanel } from "@/components/ai-style-panel";
import { AppShell } from "@/components/app-shell";
import { FormatToolbar } from "@/components/format-toolbar";
import { OrderList } from "@/components/order-list";
import { DesignEditor } from "@/components/design-editor";
import { PageEditor } from "@/components/page-editor";
import { isAts } from "@/lib/cv-style";
import { useDownloadSlot } from "@/lib/design-download";
import { qrInfo } from "@/components/pdf/cv-document";
import type { FitInfo } from "@/components/pdf/pdf-preview";
import { ProactivePanel } from "@/components/proactive-panel";
import type { CvDocumentProps } from "@/components/pdf/cv-document";
import { useDocProps } from "@/lib/use-doc-props";
import { ACCENTS } from "@/lib/templates";
import { findPlaceholders, refKey } from "@/lib/cv";
import { workRoles } from "@/lib/organisation";
import { type I18nKey, translate, useT } from "@/lib/i18n";
import { useJobs } from "@/lib/job-store";
import { type CvFormat, type TemplateId, useApp } from "@/lib/store";

// react-pdf only runs in the browser.
const PdfPreview = dynamic(() => import("@/components/pdf/pdf-preview"), { ssr: false });

type Tpl = { id: TemplateId; name: I18nKey; desc: I18nKey; ats: boolean };
const TEMPLATES: Tpl[] = [
  { id: "classic", name: "design.classic", desc: "design.classicDesc", ats: true },
  { id: "modern", name: "design.modern", desc: "design.modernDesc", ats: true },
  { id: "professional", name: "design.professional", desc: "design.professionalDesc", ats: true },
  { id: "compact", name: "design.compact", desc: "design.compactDesc", ats: true },
  { id: "highlight", name: "design.highlight", desc: "design.highlightDesc", ats: false },
  { id: "grid", name: "design.grid", desc: "design.gridDesc", ats: false },
  { id: "sidebar", name: "design.sidebar", desc: "design.sidebarDesc", ats: false },
  { id: "minimal", name: "design.minimal", desc: "design.minimalDesc", ats: false },
  { id: "swissclean", name: "design.swissclean", desc: "design.swisscleanDesc", ats: false },
  { id: "accentgrid", name: "design.accentgrid", desc: "design.accentgridDesc", ats: false },
  { id: "boldname", name: "design.boldname", desc: "design.boldnameDesc", ats: false },
  { id: "sideprofile", name: "design.sideprofile", desc: "design.sideprofileDesc", ats: false },
];

export default function DesignPage() {
  return (
    <AppShell>
      <Suspense>
        <Design />
      </Suspense>
    </AppShell>
  );
}

function Design() {
  const t = useT();
  const params = useSearchParams();
  const versionId = params.get("version") ?? params.get("versi");
  const version = useApp((s) => (versionId ? s.tailored.find((x) => x.id === versionId) : undefined));
  const doc = useDocProps(version ? versionId : null);
  const template = useApp((s) => s.template);
  const format = useApp((s) => s.format);
  const accent = useApp((s) => s.accent);
  const showPhoto = useApp((s) => s.showPhoto);
  const setTemplate = useApp((s) => s.setTemplate);
  const setFormat = useApp((s) => s.setFormat);
  const setAccent = useApp((s) => s.setAccent);
  const setShowPhoto = useApp((s) => s.setShowPhoto);
  const [fit, setFit] = useState<FitInfo>({ fit: 1, pages: 1, onePageMissed: false });
  // the design editor on the page: page 1 of the same PDF, with handles over it
  const [onPage, setOnPage] = useState(true);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  // A3: AI template advice, from the user's goal (format, job types, how they apply).
  const lang = useApp((s) => s.lang);
  const baseCv = useApp((s) => s.cv);
  const savedTitles = useJobs((s) => s.saved.slice(0, 6).map((j) => j.title).join("|"));
  const [route, setRoute] = useState<"portal" | "direct">("portal");
  useEffect(() => {
    const t = setTimeout(() => setRoute(localStorage.getItem("iwantwork-apply-route") === "direct" ? "direct" : "portal"), 0);
    return () => clearTimeout(t);
  }, []);
  const adviceBody = useMemo(() => {
    if (!baseCv) return null;
    const jobTypes = [baseCv.headline, ...workRoles(baseCv.experiences).map((e) => e.role), ...(version ? [version.jobTitle] : []), ...savedTitles.split("|")].map((x) => x.replace(/\[[^\]]*\]/g, "").trim()).filter(Boolean);
    return {
      task: "template-advice",
      lang,
      data: {
        goal: { format, jobTypes: [...new Set(jobTypes)].slice(0, 8), apply: route },
        templates: TEMPLATES.map((x) => ({ id: x.id, ats: x.ats, description: translate("en", x.desc) })),
      },
    };
  }, [baseCv, savedTitles, version, format, route, lang]);

  if (!doc) {
    return (
      <main className="page page-narrow stack gap-16">
        <h1 className="h2">{t("design.title")}</h1>
        <p className="muted">{t("edit.empty")}</p>
        <Link href="/story" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
          {t("edit.toCreate")}
        </Link>
      </main>
    );
  }

  const current = TEMPLATES.find((x) => x.id === template) ?? TEMPLATES[0];
  const styled = !!doc.aiStyle;
  const photoOn = showPhoto ?? format === "id";
  const editMode = !isAts(doc.template) && onPage;
  const group = (ats: boolean) => (
    <div className="tpl-grid">
      {TEMPLATES.filter((x) => x.ats === ats).map((tpl) => (
        <button
          key={tpl.id}
          type="button"
          className={`option-card tpl-card ${template === tpl.id ? "on" : ""}`}
          aria-pressed={template === tpl.id}
          onClick={() => setTemplate(tpl.id)}
          data-template={tpl.id}
          data-ats={tpl.ats}
          title={t(tpl.desc)}
        >
          {/* Real thumbnail: page 1 of the template's PDF with sample data (scripts/make-thumbs). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- small static PNG */}
          <img className="tpl-thumb" src={`/thumbs/${tpl.id}.png`} alt="" loading="lazy" style={{ objectFit: "cover", objectPosition: "top" }} />
          <span className="small" style={{ fontWeight: 500 }}>
            {t(tpl.name)}
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <main className="page" style={{ maxWidth: 1320 }}>
      <div className={`split-design ${editMode ? "edit-mode" : ""}`} data-testid="split-design">
        <div className="stack gap-24 scroll-left" data-testid="left-column">
          <div>
            <Link href="/edit" className="back-link" data-testid="back-to-edit" style={{ marginBottom: 16 }}>
              ← {t("design.back")}
            </Link>
            <br />
            <div className="mono-label" style={{ marginTop: 14 }}>{t("step.design").toLowerCase()}</div>
            <h1 className="h1" style={{ fontSize: 40, margin: "14px 0 8px" }}>
              {t("design.title")}
            </h1>
            <p className="muted">{t("design.lead")}</p>
          </div>
          {version && (
            <div className="notice notice-ok small stack gap-4" data-testid="tailored-banner">
              <span>{t("jobs.tailoredBanner", { t: version.jobTitle, c: version.company || "-" })}</span>
              <Link href="/design" className="link-btn small">
                {t("jobs.backToBase")}
              </Link>
            </div>
          )}

          <div className="stack gap-8">
            <div className="row gap-8 wrap" role="radiogroup" aria-label={t("design.routeLabel")}>
              <span className="small" style={{ fontWeight: 500 }}>
                {t("design.routeLabel")}
              </span>
              {(["portal", "direct"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={route === r}
                  className={`chip ${route === r ? "on" : ""}`}
                  data-route={r}
                  onClick={() => {
                    localStorage.setItem("iwantwork-apply-route", r);
                    setRoute(r);
                  }}
                >
                  {t(r === "portal" ? "design.routePortal" : "design.routeDirect")}
                </button>
              ))}
            </div>
            <ProactivePanel
              id="design-advice"
              followData
              body={adviceBody}
              title={["Templates for your goal", "Template untuk tujuanmu"]}
              question={t("design.adviceQuestion")}
              actions={{ template: { current: template, ids: TEMPLATES.map((x) => x.id), names: Object.fromEntries(TEMPLATES.map((x) => [x.id, t(x.name)])), use: (id) => setTemplate(id as TemplateId) } }}
            />
          </div>

          <section className="stack gap-12">
            <div className="row gap-8">
              <h2 className="h3">{t("design.groupAts")}</h2>
              <span className="badge">ATS</span>
            </div>
            <p className="small muted" data-testid="ats-why" style={{ marginTop: -4 }}>
              {t("design.atsWhy")}
            </p>
            {group(true)}
            <div className="stack gap-4" style={{ marginTop: 8 }}>
              <h2 className="h3">{t("design.groupCreative")}</h2>
              <span className="badge badge-warn" style={{ width: "fit-content", whiteSpace: "normal" }}>
                {t("design.creativeTag")}
              </span>
            </div>
            {group(false)}
            <div className="small muted">
              <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{t(current.name)}</strong> — {t(current.desc)}
            </div>
            {!current.ats && styled && (
              <div className="small muted" data-testid="accent-by-ai">
                {lang === "en" ? "Colour, fonts, headings and shapes come from your AI Style; the layout is the template you picked." : "Warna, huruf, judul, dan bentuk diatur oleh Gaya AI-mu; tata letaknya mengikuti template pilihanmu."}
              </div>
            )}
            {!current.ats && !styled && (
              <>
                <div className="row gap-8 wrap" role="radiogroup" aria-label={t("design.accent")}>
                  <span className="small" style={{ fontWeight: 500, marginRight: 4 }}>
                    {t("design.accent")}
                  </span>
                  {ACCENTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={accent === a.hex}
                      aria-label={a.id}
                      data-accent={a.hex}
                      className={`swatch ${accent === a.hex ? "on" : ""}`}
                      style={{ background: a.hex }}
                      onClick={() => setAccent(a.hex)}
                    />
                  ))}
                </div>
                <div className="notice notice-warn small" data-testid="creative-warning">
                  {t("design.creativeWarn")}
                </div>
              </>
            )}
          </section>

          <AiStylePanel names={Object.fromEntries(TEMPLATES.map((x) => [x.id, t(x.name)]))} jobTypes={[baseCv?.headline ?? "", ...(workRoles(baseCv?.experiences ?? []).slice(0, 3).map((e) => e.role) ?? [])].map((x) => x.replace(/\[[^\]]*\]/g, "").trim()).filter(Boolean)} />

          <DesignEditor />

          {!version && (
            <section className="card stack gap-8" data-testid="opt-order">
              <h2 className="h3">{t("design.order")}</h2>
              <p className="small muted" style={{ marginTop: -4 }}>{t("design.orderHint")}</p>
              <OrderList />
            </section>
          )}

          {!version && <CondenseOldJobs pages={fit.pages} />}

          <section className="stack gap-8">
            <h2 className="h3">{t("design.format")}</h2>
            {(
              [
                ["id", "design.formatId", "design.formatIdDesc"],
                ["intl", "design.formatIntl", "design.formatIntlDesc"],
              ] as [CvFormat, I18nKey, I18nKey][]
            ).map(([id, name, desc]) => (
              <label key={id} className={`option-card check ${format === id ? "on" : ""}`}>
                <input type="radio" name="format" checked={format === id} onChange={() => setFormat(id)} />
                <span>
                  <span className="h3">{t(name)}</span>
                  <span className="small muted" style={{ display: "block" }}>
                    {t(desc)}
                  </span>
                </span>
              </label>
            ))}
            <label className="check small" style={{ marginTop: 4 }}>
              <input type="checkbox" checked={photoOn} onChange={(e) => setShowPhoto(e.target.checked)} data-testid="photo-toggle" />
              <span>
                {t("design.photoShow")}
                <span className="muted" style={{ display: "block" }}>
                  {t("design.photoNote")}
                </span>
              </span>
            </label>
            {photoOn && <PhotoPicker />}
          </section>

          <ExportSlot doc={doc} />
        </div>

        <div className="sticky">
          {!isAts(doc.template) && (
            <div className="row gap-8" style={{ marginBottom: 8 }} role="group" aria-label={t("design.previewMode")}>
              <button type="button" className={`chip ${onPage ? "on" : ""}`} onClick={() => (setPdfBlob(null), setOnPage(true))} data-testid="mode-edit-page">
                ✎ {t("design.editOnPage")}
              </button>
              <button type="button" className={`chip ${!onPage ? "on" : ""}`} onClick={() => setOnPage(false)} data-testid="mode-all-pages">
                {t("design.allPages")}
              </button>
            </div>
          )}
          {editMode ? (
            <PageEditor blob={pdfBlob} busy={pdfBusy} busyLabel={t("design.previewUpdating")} qr={qrInfo(doc)} lead={<FormatToolbar template={doc.template} fit={fit} />} />
          ) : (
            <div className="pe-toolbar" data-testid="pe-toolbar-plain">
              <FormatToolbar template={doc.template} fit={fit} />
            </div>
          )}
          <PdfPreview doc={doc} loadingLabel={t("design.previewLoading")} onFit={setFit} onBlob={setPdfBlob} onBusy={setPdfBusy} updatingLabel={t("design.previewUpdating")} hidden={!isAts(doc.template) && onPage} bare={!isAts(doc.template) && onPage} />
          {/* the next step sits in the page flow, under the preview (a fixed corner button hid behind system notifications) */}
          <div className="row" style={{ justifyContent: "flex-end", margin: "16px 0 8px" }}>
            <Link href="/jobs" className="btn btn-primary" data-testid="to-jobs">
              {t("design.toJobs")}
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

/** Download as a real-text PDF — only when no [placeholder] is left. */
function ExportSlot({ doc }: { doc: CvDocumentProps }) {
  const t = useT();
  const { cv, profile } = doc;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const todo = findPlaceholders(cv, {
    headline: t("section.headline"),
    summary: t("section.summary"),
    experience: t("section.experience"),
    education: t("section.education"),
    skills: t("section.skills"),
  });
  const noName = !profile.fullName.trim();
  const section = useRef<HTMLElement>(null);
  const runRef = useRef<() => void>(() => {});

  async function download() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { makeCvPdf } = await import("@/components/pdf/pdf-preview");
      const blob = await makeCvPdf(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `CV-${profile.fullName.trim().replace(/[^\p{L}\p{N}]+/gu, "-") || "iwantwork"}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // the header's "Download PDF" does the same as the button below; with no name, or [blanks] left,
  // it shows this section instead (where the user decides) rather than downloading silently
  const mustCheck = noName || todo.length > 0;
  useEffect(() => {
    runRef.current = () => {
      if (mustCheck) {
        section.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        section.current?.classList.add("flash");
        setTimeout(() => section.current?.classList.remove("flash"), 1600);
        return;
      }
      void download();
    };
  });
  useEffect(() => {
    useDownloadSlot.getState().set(() => runRef.current());
    return () => useDownloadSlot.getState().set(null);
  }, []);

  if (noName) {
    return (
      <section ref={section} className="card stack gap-12" data-testid="export-blocked">
        <div className="notice notice-warn small">{t("export.blocked")}</div>
        <ul className="stack gap-8" style={{ listStyle: "none" }}>
          <li className="row gap-12">
            <span className="grow small">{t("export.needName")}</span>
            <Link className="link-btn" href="/story">
              {t("export.fix")}
            </Link>
          </li>
        </ul>
        <button type="button" className="btn" disabled>
          {t("export.download")}
        </button>
      </section>
    );
  }

  if (todo.length) {
    // [blanks] left: say so, link each one to Edit, but the user may still download
    return (
      <section ref={section} className="card stack gap-12" data-testid="export-todo">
        <div className="notice notice-warn small row gap-12" style={{ alignItems: "center" }}>
          <span className="grow">{t("export.todo")}</span>
          <Link className="btn btn-ghost btn-sm" href={todo[0].ref ? `/edit?focus=${encodeURIComponent(refKey(todo[0].ref))}` : "/edit"} data-testid="export-to-edit">
            {t("export.toEdit")}
          </Link>
        </div>
        <ul className="stack gap-8" style={{ listStyle: "none" }}>
          {todo.map((h, i) => (
            <li key={i} className="row gap-12" style={{ alignItems: "flex-start" }}>
              <span className="grow small">
                <strong>{h.where}</strong>
                <br />
                <span className="muted">{h.placeholders.join(", ")}</span>
              </span>
              <Link className="link-btn" href={h.ref ? `/edit?focus=${encodeURIComponent(refKey(h.ref))}` : "/edit"}>
                {t("export.fix")}
              </Link>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" disabled={busy} onClick={download} data-testid="export-anyway">
          {t("export.anyway")}
        </button>
      </section>
    );
  }

  return (
    <section ref={section} className="card stack gap-12" data-testid="export-ready">
      <p className="small muted">{t("export.ready")}</p>
      <button type="button" className="btn btn-accent" disabled={busy} onClick={download}>
        {t("export.download")}
      </button>
    </section>
  );
}

/**
 * Optional, only for a CV of 2+ pages: "Shorten older jobs" keeps the first 2 points of every
 * job except the 2 newest. It shows before → after and changes nothing until the user agrees.
 */
function CondenseOldJobs({ pages }: { pages: number }) {
  const t = useT();
  const cv = useApp((s) => s.cv);
  const updateCv = useApp((s) => s.updateCv);
  const [open, setOpen] = useState(false);
  if (!cv || pages < 2) return null;
  const older = cv.experiences.slice(2).filter((e) => e.bullets.length > 2);
  if (!older.length) return null;
  const apply = () => {
    const ids = new Set(older.map((e) => e.id));
    updateCv((c) => ({ ...c, experiences: c.experiences.map((e) => (ids.has(e.id) ? { ...e, bullets: e.bullets.slice(0, 2) } : e)) }));
    setOpen(false);
  };
  return (
    <section className="card stack gap-12" data-testid="condense">
      <div className="row gap-12" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <div className="h3">{t("condense.title")}</div>
          <p className="small muted">{t("condense.desc", { n: String(pages) })}</p>
        </div>
        {!open && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)} data-testid="condense-preview">
            {t("condense.preview")}
          </button>
        )}
      </div>
      {open && (
        <>
          {older.map((e) => (
            <div key={e.id} className="card-soft stack gap-4" style={{ padding: 12 }} data-condense-job={e.id}>
              <div className="small" style={{ fontWeight: 600 }}>
                {[e.role, e.organization].filter(Boolean).join(" · ")}
              </div>
              <ul className="small" style={{ paddingLeft: 18 }}>
                {e.bullets.map((b, i) => (
                  <li key={i} style={i < 2 ? undefined : { textDecoration: "line-through", color: "var(--faint)" }} data-removed={i >= 2 ? "1" : undefined}>
                    {b}
                  </li>
                ))}
              </ul>
              <div className="small muted">{t("condense.count", { a: String(e.bullets.length), b: "2" })}</div>
            </div>
          ))}
          <div className="row gap-8">
            <button type="button" className="btn btn-accent btn-sm" onClick={apply} data-testid="condense-apply">
              {t("condense.apply")}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function PhotoPicker() {
  const t = useT();
  const photo = useApp((s) => s.profile.photo);
  const setProfile = useApp((s) => s.setProfile);
  const input = useRef<HTMLInputElement>(null);

  // Shrink to 300 px wide JPEG so it stays small in browser storage.
  async function pick(file: File) {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    const scale = Math.min(1, 300 / img.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(img.src);
    setProfile({ photo: canvas.toDataURL("image/jpeg", 0.85) });
  }

  return (
    <div className="card-soft row gap-16" style={{ padding: 16 }}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- local data URL
        <img src={photo} alt="" style={{ width: 48, height: 60, objectFit: "cover", borderRadius: 6 }} />
      ) : (
        <div style={{ width: 48, height: 60, borderRadius: 6, background: "var(--line)" }} />
      )}
      <div className="stack gap-4 grow">
        <span className="small" style={{ fontWeight: 600 }}>
          {t("design.photo")}
        </span>
        <div className="row gap-8">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
            {t("design.photoUpload")}
          </button>
          {photo && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setProfile({ photo: "" })}>
              {t("design.photoRemove")}
            </button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
