"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppShell, Toast } from "@/components/app-shell";
import { BackupPanel } from "@/components/backup-panel";
import { useT } from "@/lib/i18n";
import { useApp, wipeAllData } from "@/lib/store";

export default function LandingPage() {
  return (
    <AppShell requireConsent={false}>
      <Landing />
    </AppShell>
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
    router.push(hasCv ? "/cv" : "/buat");
  }

  function wipe() {
    if (!window.confirm(t("privacy.wipeConfirm"))) return;
    wipeAllData();
    setAgreed(false);
    setToast(t("privacy.wiped"));
    setTimeout(() => setToast(null), 3000);
  }

  return (
    <main className="page">
      <section className="hero">
        <div className="kicker">{t("landing.kicker")}</div>
        <h1 className="h1" style={{ maxWidth: 760 }}>
          {t("landing.title")}
        </h1>
        <p className="lead">{t("landing.lead")}</p>
      </section>

      <div className="steps">
        {[t("landing.step1"), t("landing.step2"), t("landing.step3")].map((s, i) => (
          <div key={s} className="card-soft row gap-12">
            <span className="step-num">{i + 1}</span>
            <span className="h3">{s}</span>
          </div>
        ))}
      </div>

      <section className="card" style={{ maxWidth: 760, padding: 32 }} aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="h2">
          {t("privacy.title")}
        </h2>
        <ul className="privacy-list">
          <li>{t("privacy.p1")}</li>
          <li>{t("privacy.p2")}</li>
          <li>{t("privacy.p3")}</li>
          <li>{t("privacy.p4")}</li>
        </ul>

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
              <button type="button" className="btn btn-accent" onClick={start}>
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
              <button type="button" className="btn btn-accent" disabled={!agreed} onClick={start}>
                {t("privacy.start")}
              </button>
              <button type="button" className="btn btn-danger" onClick={wipe}>
                {t("privacy.wipe")}
              </button>
            </div>
          </div>
        )}
      </section>
      <section className="card" style={{ maxWidth: 760, padding: 32, marginTop: 16 }}>
        <BackupPanel />
      </section>
      <Toast text={toast} />
    </main>
  );
}
