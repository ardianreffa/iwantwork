"use client";

import { Suspense, useEffect, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell } from "@/components/app-shell";
import { ChainView, useChainRunner } from "@/components/screen-chain";
import { useT } from "@/lib/i18n";
import { useInterviews } from "@/lib/interview-store";
import { useJobs } from "@/lib/job-store";
import { useChains } from "@/lib/screen-chain";
import { useApp } from "@/lib/store";

export default function TodayPage() {
  return (
    <AppShell>
      <Suspense>
        <Today />
      </Suspense>
    </AppShell>
  );
}

const KEY = "iwantwork-today";

/**
 * "What should I do today?": the AI composes the screen from this browser's data. It is made
 * again only when the user's situation changes (or on Refresh), to save AI quota.
 */
function Today() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const hasCv = useApp((s) => !!s.cv);
  const tailored = useApp((s) => s.tailored.length);
  const saved = useJobs((s) => s.saved.length);
  const practised = useInterviews((s) => s.sessions.filter((x) => x.turns.some((t) => t.answer)).length);
  const runner = useChainRunner("today", "today");
  const pinned = useChains((s) => s.pinned);
  const unpin = useChains((s) => s.unpin);
  const [openPin, setOpenPin] = useState<string | null>(null);
  const state = JSON.stringify({ day: new Date().toISOString().slice(0, 10), hasCv, saved, tailored, practised, lang });
  const stage = !hasCv ? "new" : saved ? "saved-jobs" : "has-cv";

  function build(fresh = false) {
    localStorage.setItem(KEY, state);
    void runner.ask(t("today.question"), { fresh });
  }

  // Build once per situation; a timer so React's dev double-mount does not send two requests.
  useEffect(() => {
    if (localStorage.getItem(KEY) === state && runner.chain?.list.length) return;
    const timer = setTimeout(build, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the situation changes
  }, [state]);

  const pin = pinned.find((p) => p.id === openPin);
  return (
    <main className="page today-page" style={{ maxWidth: 980 }} data-testid="today" data-stage={stage}>
      <div className="row gap-16" style={{ alignItems: "flex-end", marginBottom: 20 }}>
        <div className="grow">
          <div className="mono-label">{new Date().toLocaleDateString(lang === "en" ? "en-GB" : "id-ID", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1 className="h1" style={{ fontSize: 40, margin: "10px 0 4px" }}>
            {t("today.title")}
          </h1>
          <p className="muted">{t("today.sub")}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => build(true)} disabled={runner.ai.streaming} data-testid="today-refresh">
          {t("today.refresh")}
        </button>
      </div>
      {pinned.length > 0 && (
        <section className="stack gap-8" style={{ marginBottom: 20 }}>
          <div className="row gap-8 wrap small">
            <span className="muted">{t("today.pinned")}:</span>
            {pinned.map((p) => (
              <span key={p.id} className="row gap-4">
                <button type="button" className={`chip ${openPin === p.id ? "on" : ""}`} onClick={() => setOpenPin(openPin === p.id ? null : p.id)}>
                  {p.meta.question.slice(0, 44)}
                </button>
                <button type="button" className="icon-btn" aria-label="×" onClick={() => unpin(p.id)}>
                  ×
                </button>
              </span>
            ))}
          </div>
          {pin && <AiScreenView program={pin.program} streaming={false} meta={pin.meta} onAction={runner.onAction} />}
        </section>
      )}
      <ChainView runner={runner} />
    </main>
  );
}
