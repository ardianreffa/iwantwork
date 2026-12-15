"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppShell, Toast } from "@/components/app-shell";
import { BackupPanel } from "@/components/backup-panel";
import { Glow } from "@/components/glow";
import { Reveal } from "@/components/reveal";
import { useT } from "@/lib/i18n";
import { useApp, wipeAllData } from "@/lib/store";

export default function LandingPage() {
  return (
    <AppShell requireConsent={false}>
      <Landing />
    </AppShell>
  );
}

/** Renders "<em>…</em>" in a translated title as the lighter part. */
function Emph({ text }: { text: string }) {
  const [a, b = "", c = ""] = text.split(/<em>|<\/em>/);
  return (
    <>
      {a}
      {b && <em>{b}</em>}
      {c}
    </>
  );
}

function Landing() {
  const t = useT();
  const router = useRouter();
  const consentAt = useApp((s) => s.consentAt);
  const hasCv = useApp((s) => !!s.cv);
  const lang = useApp((s) => s.lang);
  const giveConsent = useApp((s) => s.giveConsent);
  // Never pre-ticked: the user must tick it themselves.
  const [agreed, setAgreed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function start() {
    if (!consentAt) giveConsent();
    router.push(hasCv ? "/edit" : "/story");
  }

  function goToConsent() {
    if (consentAt) start();
    else document.getElementById("privasi")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function wipe() {
    if (!window.confirm(t("privacy.wipeConfirm"))) return;
    wipeAllData();
    setAgreed(false);
    setToast(t("privacy.wiped"));
    setTimeout(() => setToast(null), 3000);
  }

  return (
    <main className="landing">
      <section className="hero">
        <Glow follow />
        <div className="mono-label">{t("landing.kicker")}</div>
        <h1 className="hero-title">
          <span>{t("landing.titleA")}</span>
          <br />
          <em>{t("landing.titleB")}</em>
        </h1>
        <p className="hero-sub">{t("landing.sub")}</p>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={goToConsent}>
            {t("landing.cta")}
          </button>
          <button
            type="button"
            className="btn btn-white btn-lg"
            onClick={() => document.getElementById("cara")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            {t("landing.how")}
          </button>
        </div>
      </section>

      <section className="steps-intro" id="cara">
        <Reveal dissolve>
          <div className="mono-label">{t("landing.featKicker")}</div>
          <h2 className="big-h" style={{ marginTop: 18, maxWidth: 900 }}>
            <Emph text={t("landing.featTitle")} />
          </h2>
        </Reveal>
      </section>

      <StepScreen n={1} title={t("landing.f1a")} sub={t("landing.f1b")} text={t("landing.f1c")}>
        <MiniDraft />
      </StepScreen>
      <StepScreen n={2} title={t("landing.f2a")} sub={t("landing.f2b")} text={t("landing.f2c")} flip>
        <MiniTemplates />
      </StepScreen>
      <StepScreen n={3} title={t("landing.f3a")} sub={t("landing.f3b")} text={t("landing.f3c")}>
        <MiniJob />
      </StepScreen>
      <StepScreen n={4} title={t("landing.f4a")} sub={t("landing.f4b")} text={t("landing.f4c")} soon={t("landing.soon")} flip>
        <MiniInterview />
      </StepScreen>

      <section className="stats-band" aria-label={t("landing.statsKicker")}>
        <Glow />
        <div className="stats-inner">
          <div className="mono-label">{t("landing.statsKicker")}</div>
          <div className="stats-grid">
            {[
              ["12", t("landing.s1")],
              ["0", t("landing.s2")],
              ["100%", t("landing.s3")],
              ["2", t("landing.s4")],
            ].map(([n, label], i) => (
              <Reveal key={n} delay={i * 80}>
                <div className="stat">
                  <div className="stat-num">
                    {n.replace("%", "")}
                    {n.endsWith("%") && <span>%</span>}
                  </div>
                  <div className="stat-label">{label}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <div className="landing-white">
        <div className="landing-inner">
          <div className="privacy-grid" id="privasi" style={{ scrollMarginTop: 96 }}>
            <Reveal dissolve>
              <div className="mono-label">{t("landing.privKicker")}</div>
              <h2 className="big-h" style={{ marginTop: 18 }}>
                <Emph text={t("landing.privTitle")} />
              </h2>
            </Reveal>
            <Reveal delay={90}>
              <section className="card" style={{ padding: 32 }} aria-labelledby="privacy-title">
                <h3 id="privacy-title" className="h3" style={{ marginBottom: 16 }}>
                  {t("privacy.title")}
                </h3>
                <ul className="privacy-list">
                  <li>{t("privacy.p1")}</li>
                  <li>{t("privacy.p2")}</li>
                  <li>{t("privacy.p3")}</li>
                  <li>{t("privacy.p4")}</li>
                </ul>
                <p className="small" style={{ margin: "-4px 0 20px" }}>
                  <Link href="/privacy">{t("privacy.more")} →</Link>
                </p>

                {consentAt ? (
                  <div className="stack gap-16">
                    <p className="small muted">
                      {t("privacy.given")}{" "}
                      {new Date(consentAt).toLocaleString(lang === "id" ? "id-ID" : "en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                      .
                    </p>
                    <div className="row gap-12">
                      <button type="button" className="btn btn-primary" onClick={start}>
                        {t("privacy.continue")}
                      </button>
                      <button type="button" className="btn btn-danger" onClick={wipe}>
                        {t("privacy.wipe")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="stack gap-24">
                    <label className="check">
                      <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                      <span>{t("privacy.consent")}</span>
                    </label>
                    <div className="row gap-12">
                      <button type="button" className="btn btn-primary" disabled={!agreed} onClick={start}>
                        {t("privacy.start")}
                      </button>
                      <button type="button" className="btn btn-danger" onClick={wipe}>
                        {t("privacy.wipe")}
                      </button>
                    </div>
                  </div>
                )}
                <div style={{ borderTop: "1px solid var(--line)", marginTop: 28, paddingTop: 24 }}>
                  <BackupPanel />
                </div>
              </section>
            </Reveal>
          </div>
        </div>
      </div>
      <section className="ribbon" aria-hidden="false">
        <div className="ribbon-lines" />
        <Reveal dissolve>
          <p className="ribbon-text">{t("landing.ribbon")}</p>
        </Reveal>
        <button type="button" className="btn btn-white btn-lg" onClick={goToConsent} style={{ position: "relative" }}>
          {t("landing.cta")}
        </button>
      </section>
      <Toast text={toast} />
    </main>
  );
}

/** One full-screen step: big mono number, title, text and a mini view of the app. */
function StepScreen(props: {
  n: number;
  title: string;
  sub: string;
  text: string;
  soon?: string;
  flip?: boolean;
  tone?: "white" | "blue";
  children: React.ReactNode;
}) {
  return (
    <section className={`step-wrap ${props.tone === "blue" ? "tone-blue" : "tone-white"}`}>
      <div className={`step-screen ${props.flip ? "flip" : ""}`} data-step={props.n}>
        <div className="step-copy">
          <Reveal dissolve>
            <div className="step-num-big">{String(props.n).padStart(2, "0")}</div>
            <h3 className="step-title">
              {props.title}
              <span>{props.sub}</span>
            </h3>
            <p className="step-text">{props.text}</p>
            {props.soon && <span className="mono-label soon">{props.soon}</span>}
          </Reveal>
        </div>
        <div className="step-visual">
          <Reveal delay={120}>
            <div className="step-stage">{props.children}</div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---- Mini views of the real app (pure HTML, no images), in the chosen language ---- */

function MiniInterview() {
  const t = useT();
  return (
    <div className="stack gap-8">
      <div className="mini">
        <div className="mono small muted">{t("mini.q")}</div>
        <div style={{ fontWeight: 600, fontSize: 14, marginTop: 6 }}>{t("mini.qText")}</div>
        <div className="row gap-8" style={{ marginTop: 12 }}>
          <span className="mono" style={{ color: "var(--accent)", fontSize: 18 }}>01:24</span>
          <div className="mini-line" style={{ flex: 1, marginTop: 0, background: "var(--accent-soft)" }} />
        </div>
      </div>
      <div className="mini" style={{ marginLeft: 28 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span style={{ fontWeight: 600 }}>{t("mini.structure")}</span>
          <span className="mono" style={{ color: "var(--accent)" }}>7 / 10</span>
        </div>
        <div className="mini-line" style={{ width: "85%" }} />
        <div className="mini-line" style={{ width: "60%" }} />
      </div>
    </div>
  );
}

function MiniDraft() {
  const t = useT();
  return (
    <div className="stack gap-8">
      <div className="mini">
        <div style={{ fontWeight: 600 }}>Customer Service Intern</div>
        <div className="muted">{t("mini.roleMeta")}</div>
        <div className="row gap-8" style={{ marginTop: 10, alignItems: "flex-start" }}>
          <span style={{ flex: 1 }}>{t("mini.b1")}</span>
          <span className="btn btn-primary btn-sm" style={{ height: 24, fontSize: 11, padding: "0 10px" }}>
            ✓
          </span>
        </div>
        <div className="row gap-8" style={{ marginTop: 8, alignItems: "flex-start" }}>
          <span style={{ flex: 1 }}>
            {t("mini.b2")} <mark className="honesty">25%</mark>.
          </span>
          <span className="btn btn-ghost btn-sm" style={{ height: 24, fontSize: 11, padding: "0 10px" }}>
            +
          </span>
        </div>
      </div>
      <div className="mini" style={{ marginLeft: 28 }}>
        <div className="mono small muted">{t("mini.summary")}</div>
        <div className="mini-line" style={{ width: "90%" }} />
        <div className="mini-line" style={{ width: "70%" }} />
      </div>
    </div>
  );
}

function MiniTemplates() {
  const t = useT();
  const page = (accent: string | null, on = false) => (
    <div
      className="mini"
      style={{ padding: 0, height: 150, overflow: "hidden", display: "flex", outline: on ? "2px solid var(--accent)" : undefined }}
    >
      {accent && <div style={{ width: "34%", background: accent }} />}
      <div style={{ flex: 1, padding: 10 }}>
        <div style={{ height: 8, width: "60%", borderRadius: 4, background: "var(--ink)" }} />
        {[90, 75, 85, 60, 80, 70].map((w, i) => (
          <div key={i} className="mini-line" style={{ width: `${w}%`, height: 5 }} />
        ))}
      </div>
    </div>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, alignItems: "end", paddingTop: 50 }}>
      {page(null)}
      {page("#0a0a0b", true)}
      {page("#298dff")}
      <span className="badge" style={{ width: "fit-content" }}>
        ATS
      </span>
      <span className="badge badge-gray" style={{ width: "fit-content" }}>
        {t("mini.creative")}
      </span>
    </div>
  );
}

function MiniJob() {
  const t = useT();
  return (
    <div className="stack gap-8">
      <div className="mini">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <div style={{ fontWeight: 600 }}>Customer Service Officer</div>
            <div className="muted">{t("mini.jobMeta")}</div>
          </div>
          <div className="mono" style={{ fontSize: 20, fontWeight: 500, color: "var(--accent)" }}>
            82%
          </div>
        </div>
        <div className="row gap-4 wrap" style={{ marginTop: 10 }}>
          <span className="chip on" style={{ minHeight: 22, fontSize: 11 }}>
            Excel
          </span>
          <span className="chip" style={{ minHeight: 22, fontSize: 11 }}>
            + CRM
          </span>
        </div>
      </div>
      <div className="mini" style={{ marginLeft: 28 }}>
        <div style={{ fontWeight: 600 }}>Teller</div>
        <div className="muted">{t("mini.job2Meta")}</div>
      </div>
    </div>
  );
}
