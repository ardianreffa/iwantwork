"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AppShell, Toast } from "@/components/app-shell";
import { BackupPanel } from "@/components/backup-panel";
import { Glow } from "@/components/glow";
import { Reveal } from "@/components/reveal";
import { EMPTY_PROFILE } from "@/lib/cv";
import { useT } from "@/lib/i18n";
import { detectIdentity } from "@/lib/identity";
import { EXAMPLES } from "@/lib/sample-story";
import { type CvFormat, type Lang, useApp, useDraft, wipeAllData } from "@/lib/store";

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

  function goToStory() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    // focus once the smooth scroll has arrived (the cursor is then ready to type), not before
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (window.scrollY < 4 || Date.now() - t0 > 2500) {
        clearInterval(timer);
        document.getElementById("hero-story")?.focus({ preventScroll: true });
      }
    }, 60);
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
      <BackToTop />
      <section className="hero hero-story">
        <Glow follow />
        <div className="mono-label">{t("landing.kicker")}</div>
        <h1 className="hero-title">
          <span>{t("landing.titleA")}</span> <em>{t("landing.titleB")}</em>
        </h1>
        <p className="hero-sub">
          {lang === "en"
            ? "Tell your story once, press one button: your CV appears as a screen, ready to check and download."
            : "Ceritakan dirimu sekali, tekan satu tombol: CV-mu langsung jadi sebagai layar, siap dicek dan diunduh."}
        </p>
        <StoryBox agreed={agreed} setAgreed={setAgreed} />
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
      <StepScreen n={4} title={t("landing.f4a")} sub={t("landing.f4b")} text={t("landing.f4c")} flip>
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
        <button type="button" className="btn btn-white btn-lg" onClick={goToStory} style={{ position: "relative" }}>
          {t("landing.cta")}
        </button>
      </section>
      <Toast text={toast} />
    </main>
  );
}

/**
 * The hero's story box: one story, one click. Name, email, phone, city and links are found in
 * the story in this browser (lib/identity) and hidden from the AI (lib/pii). If no name is found,
 * one small field asks for it. The privacy consent is the same one as below (never pre-ticked).
 */
function StoryBox({ agreed, setAgreed }: { agreed: boolean; setAgreed: (v: boolean) => void }) {
  const router = useRouter();
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const consentAt = useApp((s) => s.consentAt);
  const hasCv = useApp((s) => !!s.cv);
  const t = useT();
  // the story and choices of an earlier visit (AppShell renders the page once the browser data is loaded)
  const [text, setText] = useState(() => useApp.getState().storyDraft);
  const [nameIn, setNameIn] = useState("");
  const [picking, setPicking] = useState(false);
  const [cvLang, setCvLang] = useState<Lang>(() => useApp.getState().cvLang ?? useApp.getState().lang);
  const [format, setFormat] = useState<CvFormat>(() => useApp.getState().format);
  const found = useMemo(() => detectIdentity(text), [text]);
  const name = found.fullName || nameIn.trim();
  const long = text.trim().length >= 40;
  const askName = long && !found.fullName;
  const can = long && name.length >= 2 && (!!consentAt || agreed);

  function go() {
    if (!can) return;
    const app = useApp.getState();
    if (!app.consentAt) app.giveConsent();
    // the same person keeps what the profile already holds (photo, address); someone else starts empty
    const cur = app.profile;
    const same = !cur.fullName.trim() || cur.fullName.trim().toLowerCase() === name.toLowerCase();
    const base = same ? cur : { ...EMPTY_PROFILE };
    app.setProfile({
      ...base,
      fullName: name,
      email: found.email || base.email,
      phone: found.phone || base.phone,
      city: found.city || base.city,
      links: { ...(base.links ?? {}), ...found.links },
    });
    app.setStoryDraft(text);
    app.setCvLang(cvLang);
    app.setFormat(format);
    app.setAiStyle(null);
    app.setQuickProgram("");
    app.setDraftProgram("");
    useDraft.getState().reset();
    router.push("/result?new=1");
  }

  const chips = [
    found.fullName && L("name", "nama"),
    found.email && "email",
    found.phone && L("phone", "HP"),
    found.city && L("city", "kota"),
    Object.keys(found.links).length && `${Object.keys(found.links).length} ${L("link(s)", "tautan")}`,
  ].filter(Boolean) as string[];

  return (
    <div className="story-box" data-testid="story-box">
      <label htmlFor="hero-story" className="sr-only">
        {L("Your story", "Ceritamu")}
      </label>
      <textarea
        id="hero-story"
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-testid="hero-story"
        placeholder={L(
          "Tell us about yourself: name, contact, education, experience, skills…\n\ne.g. “My name is Rina Wijaya, email rina@mail.com, 0812 3456 7890, I live in Bandung. I studied Management at Unpad (GPA 3.45). I interned as customer service at Bank BJB for 3 months and served about 40 customers a day. I can use Excel and Canva, and my English is good.”",
          "Ceritakan tentang dirimu: nama, kontak, pendidikan, pengalaman, keahlian…\n\nmis. “Nama saya Rina Wijaya, email rina@mail.com, 0812 3456 7890, tinggal di Bandung. Saya lulusan S1 Manajemen Unpad (IPK 3,45). Saya magang customer service di Bank BJB 3 bulan dan melayani sekitar 40 nasabah per hari. Saya bisa Excel dan Canva, bahasa Inggris saya cukup baik.”",
        )}
      />
      {chips.length > 0 && (
        <div className="story-box-row" data-testid="story-found">
          <span>{L("Found in your story (stays in this browser):", "Ditemukan di ceritamu (tetap di browser ini):")}</span>
          <span className="story-box-found">
            {chips.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </span>
        </div>
      )}
      {askName && (
        <div className="story-box-row name-ask" data-testid="name-ask">
          <label htmlFor="hero-name">{L("What is your full name?", "Siapa nama lengkapmu?")}</label>
          <input id="hero-name" value={nameIn} onChange={(e) => setNameIn(e.target.value)} autoComplete="name" data-testid="hero-name" />
        </div>
      )}
      <div className="story-box-row">
        <strong className="cvlang-label">{L("CV language", "Bahasa CV")}</strong>
        <span className="seg cvlang-seg" role="group" aria-label={L("CV language", "Bahasa CV")}>
          {(["en", "id"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={cvLang === l} onClick={() => setCvLang(l)} data-testid={`cvlang-${l}`}>
              {l === "en" ? "English" : "Indonesia"}
            </button>
          ))}
        </span>
        <span className="small" data-testid="cvlang-note">
          {L(`Your CV will be written in ${cvLang === "en" ? "English" : "Indonesian"}.`, `CV-mu akan ditulis dalam bahasa ${cvLang === "en" ? "Inggris" : "Indonesia"}.`)}
        </span>
        <span>{L("Format", "Format")}</span>
        <span className="seg" role="group" aria-label={L("CV format", "Format CV")}>
          {(["id", "intl"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} data-testid={`format-${f}`}>
              {f === "id" ? L("Indonesia", "Indonesia") : L("International", "Internasional")}
            </button>
          ))}
        </span>
      </div>
      <div className="story-box-row small">
        <span aria-hidden>🔒</span>
        <span className="grow">
          {L(
            "Your data stays in this browser. Your name, email, phone and links are hidden before anything goes to the AI.",
            "Datamu tetap di browser ini. Nama, email, HP, dan tautanmu disembunyikan sebelum apa pun dikirim ke AI.",
          )}{" "}
          <Link href="/privacy">{L("Privacy", "Privasi")}</Link>
        </span>
      </div>
      {!consentAt && (
        <div className="story-box-row">
          <label className="check">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} data-testid="hero-consent" />
            <span>{t("privacy.consent")}</span>
          </label>
        </div>
      )}
      <div className="story-box-row" style={{ marginTop: 18 }}>
        <button type="button" className="btn btn-primary btn-lg" disabled={!can} onClick={go} data-testid="hero-make">
          {L("Make my CV", "Buat CV saya")}
        </button>
        <button type="button" className="btn btn-white btn-lg" onClick={() => setPicking((v) => !v)} aria-expanded={picking} data-testid="hero-example">
          {L("Try an example", "Coba contoh")}
        </button>
        <span className="grow" />
        <Link href="/story" className="small" data-testid="hero-detail" onClick={() => text.trim() && useApp.getState().consentAt && useApp.getState().setStoryDraft(text)}>
          {L("Fill in more detail →", "Isi lebih detail →")}
        </Link>
      </div>
      {picking && (
        <div className="example-picker" data-testid="example-picker">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <span className="small">{L("Pick a fictional person (all data is made up):", "Pilih orang fiktif (semua datanya karangan):")}</span>
            <button type="button" className="example-close" onClick={() => setPicking(false)} aria-label={L("Close", "Tutup")} data-testid="example-close">
              ×
            </button>
          </div>
          <div className="example-grid">
            {EXAMPLES.map((e) => (
              <button
                key={e.id}
                type="button"
                className="example-card"
                data-testid={`example-${e.id}`}
                onClick={() => {
                  // the story and its language; the user still ticks the consent and presses the button
                  setText(e.story);
                  setCvLang(e.lang);
                  useApp.getState().setCvLang(e.lang);
                  // a US résumé example also picks the US format (no photo, no date of birth, Letter paper)
                  if (e.format) setFormat(e.format);
                  setNameIn("");
                  setPicking(false);
                }}
              >
                <span className="example-flag" aria-hidden>
                  {e.flag}
                </span>
                <span className="example-lang">{e.lang === "en" ? "English" : "Indonesia"}</span>
                <strong>{e.name}</strong>
                <span>{e.role}</span>
                <span className="example-level">{lang === "en" ? e.level[0] : e.level[1]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!long && text.trim() && <p className="story-box-row small">{L("A few more sentences, please (at least 40 characters).", "Tambah beberapa kalimat lagi ya (minimal 40 karakter).")}</p>}
      {hasCv && long && <p className="story-box-row small">{L("This replaces the CV saved in this browser (you can download a backup below first).", "Ini mengganti CV yang tersimpan di browser ini (kamu bisa unduh cadangan di bawah dulu).")}</p>}
      {!consentAt && long && !agreed && <p className="story-box-row small">{L("Tick the consent above to start.", "Centang persetujuan di atas untuk mulai.")}</p>}
    </div>
  );
}

/** One full-screen step: big mono number, title, text and a mini view of the app. */
/** A round "back to top" button, bottom right, after the hero has scrolled away. */
function BackToTop() {
  const t = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > Math.max(480, window.innerHeight * 0.8));
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button type="button" className={`back-top ${show ? "on" : ""}`} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label={t("back.top")} title={t("back.top")} tabIndex={show ? 0 : -1} aria-hidden={!show} data-testid="back-to-top">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}

function StepScreen(props: {
  n: number;
  title: string;
  sub: string;
  text: string;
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
