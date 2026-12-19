"use client";

import "@openuidev/react-ui/styles/index.css";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell } from "@/components/app-shell";
import { QuickContext } from "@/components/genui/cv-result";
import { ProactivePanel } from "@/components/proactive-panel";
import { type Links, suggestLinks } from "@/lib/links";
import { redact } from "@/lib/pii";
import { slotsOf } from "@/lib/slots";
import { useApp, useDraft } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";

/** The one-click CV screen (/result; /cv is an old alias of /edit): the story from the home page → one AI screen (see CvResult). */
export default function QuickCvPage() {
  return (
    <AppShell>
      <Suspense>
        <QuickCv />
      </Suspense>
    </AppShell>
  );
}

function QuickCv() {
  const router = useRouter();
  const params = useSearchParams();
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const cvLang = useApp((s) => s.cvLang ?? s.lang);
  const format = useApp((s) => s.format);
  const story = useApp((s) => s.storyDraft);
  const profile = useApp((s) => s.profile);
  const setProfile = useApp((s) => s.setProfile);
  const saved = useApp((s) => s.quickProgram);
  const setQuickProgram = useApp((s) => s.setQuickProgram);
  const addUserText = useApp((s) => s.addUserText);
  const ai = useAiScreen(saved);
  const [showSent, setShowSent] = useState(false);
  // what goes to the AI: the story with every personal detail as a token
  const sentText = useMemo(() => redact(story, profile), [story, profile]);

  const started = useRef(false);
  const isNew = params.get("new") === "1";
  useEffect(() => {
    if (!isNew || started.current || !story.trim()) return;
    started.current = true;
    router.replace("/result");
    void ai.run({ task: "cv-quick", lang: cvLang, text: sentText, format: format === "intl" ? "intl" : "id" }, L("Make my CV from my story", "Buat CV dari ceritaku")).then((res) => {
      if (res) setQuickProgram(res.program);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the home page sent the user here
  }, [isNew]);

  // the AI's form for what the CV still lacks (the same as on the story page)
  const base = useDraft((s) => s.base);
  const setFills = useDraft((s) => s.setFills);
  const done = !!ai.program && !ai.streaming && !ai.error && !!base;
  const slots = useMemo(() => (base ? slotsOf({ ...base, missing: [] }) : []), [base]);
  const suggestedLinks = useMemo(() => (base ? suggestLinks(`${base.headline} ${base.skills.join(" ")} ${base.experiences.map((e) => e.role).join(" ")}`) : (["linkedin"] as const).slice()), [base]);
  const missingBody = useMemo(() => {
    if (!done || !base) return null;
    const own = useApp.getState().profile.links ?? {};
    const links = suggestedLinks.filter((k) => !(own[k] ?? "").trim());
    if (!slots.length && !base.missing.length && !links.length) return null;
    return { task: "missing-form", lang: cvLang, data: { slots: slots.map((x) => ({ id: x.id, placeholder: x.placeholder, sentence: x.text })), missing: base.missing, links } };
  }, [done, base, slots, cvLang, suggestedLinks]);

  const missingPanel = missingBody ? (
    <ProactivePanel
      id="quick-missing"
      body={missingBody}
      title={["What your CV still needs", "Info yang masih kurang"]}
      question={L("What does my CV still need?", "Apa yang masih kurang di CV-ku?")}
      actions={{
        fill: {
          slots,
          apply: (values) => {
            const own = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
            Object.values(own).forEach((v) => addUserText(v));
            setFills(own);
            return Object.keys(own).length;
          },
        },
        links: { kinds: suggestedLinks, apply: (v: Links) => (setProfile({ links: { ...(useApp.getState().profile.links ?? {}), ...v } }), Object.keys(v).length) },
      }}
    />
  ) : null;

  if (!story.trim() && !ai.program) {
    return (
      <main className="page page-narrow stack gap-16">
        <h1 className="h1">{L("No story yet", "Belum ada cerita")}</h1>
        <p className="lead">{L("Tell your story on the home page and press “Make my CV”.", "Ceritakan dirimu di halaman depan lalu tekan “Buat CV saya”.")}</p>
        <div className="row gap-12">
          <Link className="btn btn-primary" href="/">
            {L("To the home page", "Ke halaman depan")}
          </Link>
          <Link className="btn btn-ghost" href="/story">
            {L("Fill in more detail", "Isi lebih detail")}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page quick-page" data-testid="quick-page">
      <div className="row gap-12 wrap" style={{ justifyContent: "flex-end", marginBottom: 8 }}>
        <button type="button" className="link-btn small" onClick={() => setShowSent((v) => !v)} data-testid="toggle-sent">
          {showSent ? L("Hide what is sent to the AI", "Sembunyikan yang dikirim ke AI") : L("See what is sent to the AI", "Lihat yang dikirim ke AI")}
        </button>
        <Link className="link-btn small" href="/story">
          {L("Fill in more detail", "Isi lebih detail")}
        </Link>
      </div>
      {showSent && (
        <pre data-testid="sent-preview" className="card-soft small" style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", padding: 16, marginBottom: 16 }}>
          {sentText}
        </pre>
      )}
      <QuickContext.Provider value={{ story, program: ai.program, missingPanel }}>
        <AiScreenView program={ai.program} streaming={ai.streaming} error={ai.error} meta={ai.meta} testid="screen-cv-quick" />
      </QuickContext.Provider>
    </main>
  );
}
