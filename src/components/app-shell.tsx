"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore } from "react";

import dynamic from "next/dynamic";

import { useAsk } from "@/lib/ask-store";
import { useDownloadSlot } from "@/lib/design-download";

import { useT } from "@/lib/i18n";
import { useApp } from "@/lib/store";

const noop = () => () => {};

/** True once we are in the browser and the saved data has loaded. */
export function useHydrated() {
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const hydrated = useSyncExternalStore(
    (cb) => useApp.persist.onFinishHydration(cb),
    () => useApp.persist.hasHydrated(),
    () => false,
  );
  return mounted && hydrated;
}

/**
 * Fixed frame of every page: header, navigation, language switch.
 * `requireConsent` sends the user back to the privacy page until they agreed.
 */
// Loaded only when opened: it pulls in the whole OpenUI library.
const AskPanel = dynamic(() => import("@/components/ask-panel"), { ssr: false });

export function AppShell({ children, requireConsent = true }: { children: React.ReactNode; requireConsent?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const consentAt = useApp((s) => s.consentAt);
  const hasCv = useApp((s) => !!s.cv);
  const download = useDownloadSlot((s) => s.run);
  const showAsk = useAsk((s) => s.show);
  const askOpen = useAsk((s) => s.open);
  const home = pathname === "/";
  async function saveCv() {
    // loaded on demand: the PDF code is not part of every page
    const { downloadSavedCv } = await import("@/lib/download-cv");
    const r = await downloadSavedCv();
    if (r === "noname") router.push("/design"); // the design page says what is missing
    if (r === "none") router.push("/");
  }
  const askOn = hydrated && !home && !!consentAt;
  // Cmd+K / Ctrl+K opens and closes "Ask iwantwork", Esc closes it.
  useEffect(() => {
    if (!askOn) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        useAsk.getState().toggle();
      } else if (e.key === "Escape") useAsk.getState().hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [askOn]);

  const blocked = hydrated && requireConsent && !consentAt;
  useEffect(() => {
    if (blocked) router.replace("/");
  }, [blocked, router]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const steps = [
    { n: 1, href: "/story", label: t("step.story"), enabled: !!consentAt },
    { n: 2, href: "/edit", label: t("step.edit"), enabled: !!consentAt && hasCv },
    { n: 3, href: "/design", label: t("step.design"), enabled: !!consentAt && hasCv },
    { n: 4, href: "/jobs", label: t("step.jobs"), enabled: !!consentAt && hasCv },
    { n: 5, href: "/interview", label: t("step.interview"), enabled: !!consentAt && hasCv },
  ];

  return (
    <>
      <header className="shell-header">
        <div className="shell-header-inner">
          <Link href="/" className="brand" aria-label="iwantwork">
            <Logo />
          </Link>
          {hydrated && (
            <nav className="stepper" aria-label="Langkah / Steps">
              {steps.map((s) =>
                s.href ? (
                  <Link
                    key={s.n}
                    href={s.href}
                    className={[pathname.startsWith(s.href) ? "active" : "", s.enabled ? "" : "disabled"].join(" ")}
                    aria-disabled={!s.enabled}
                    aria-current={pathname.startsWith(s.href) ? "step" : undefined}
                  >
                    <b>{s.n}</b>
                    {s.label}
                  </Link>
                ) : (
                  <span key={s.n} className="disabled" title={t("step.soon")}>
                    <b>{s.n}</b>
                    {s.label}
                  </span>
                ),
              )}
            </nav>
          )}
          <div className="shell-spacer" />
          {hydrated && (
            <>
              {!home && consentAt && (
                <>
                  <Link href="/today" className={`nav-link ${pathname.startsWith("/today") ? "nav-on" : ""}`} data-testid="nav-today">
                    {t("nav.today")}
                  </Link>
                  <button type="button" className="ask-open" onClick={() => showAsk()} data-testid="ask-open">
                    {t("nav.ask")} <kbd>⌘K</kbd>
                  </button>
                </>
              )}
              <Link href="/privacy" className="nav-link">
                {t("nav.privacy")}
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setLang(lang === "id" ? "en" : "id")}
                aria-label="Ganti bahasa / Switch language"
              >
                {lang === "id" ? "EN" : "ID"}
              </button>
              {!home && consentAt && (
                download && hasCv && pathname.startsWith("/design") ? (
                  // on the design page a link to itself did nothing: download from here
                  <button type="button" className="btn btn-primary btn-sm" onClick={download} data-testid="header-download">
                    {t("nav.download")}
                  </button>
                ) : hasCv ? (
                  // every other page: download the saved CV (template, style, shapes, QR) right here
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveCv()} data-testid="header-download">
                    {t("nav.download")}
                  </button>
                ) : (
                  // no CV yet: to the front page, where one is made
                  <Link href="/" className="btn btn-primary btn-sm" data-testid="header-download-link">
                    {t("nav.create")}
                  </Link>
                )
              )}
            </>
          )}
        </div>
      </header>
      {!hydrated || blocked ? (
        <main className="page">
          <p className="muted">{t("common.loading")}</p>
        </main>
      ) : (
        children
      )}
      {hydrated && <SiteFooter compact={!home} />}
      {askOn && askOpen && (
        <Suspense>
          <AskPanel />
        </Suspense>
      )}
    </>
  );
}

/** The logo: "iwant" in the text colour, "work" in blue. */
export function Logo() {
  return (
    <>
      iwant<span>work</span>
    </>
  );
}

function SiteFooter({ compact }: { compact: boolean }) {
  const t = useT();
  const year = new Date().getFullYear();
  const links = (
    <nav className="row gap-24 wrap footer-links">
      <Link href="/privacy">{t("nav.privacy")}</Link>
      <Link href="/story">{t("footer.start")}</Link>
      <Link href="/jobs">{t("footer.jobs")}</Link>
      <LangSwitch />
    </nav>
  );
  if (compact) {
    // Work pages: one small line, no logo, nothing that looks like the header.
    return (
      <footer className="mini-footer">
        <Link href="/privacy">{t("nav.privacy")}</Link>
        <span aria-hidden>·</span>
        <LangSwitch />
        <span aria-hidden>·</span>
        <span>{t("footer.built")}</span>
        <span aria-hidden>·</span>
        <span>© {year}</span>
      </footer>
    );
  }
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-logo">
          <Logo />
        </div>
        <p className="footer-tagline">{t("footer.tagline")}</p>
        <p className="browser-note" data-testid="browser-note">
          {t("footer.browser")}
        </p>
        <div className="row gap-24 wrap" style={{ justifyContent: "space-between", marginTop: 48 }}>
          {links}
          <span className="footer-note">
            {t("footer.built")} · © {year}
          </span>
        </div>
      </div>
    </footer>
  );
}

/** "EN / ID": both choices visible, the active one bold and blue. */
function LangSwitch() {
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  return (
    <span className="lang-switch" role="group" aria-label="Language / Bahasa">
      {(["en", "id"] as const).map((l, i) => (
        <span key={l}>
          {i > 0 && <span aria-hidden> / </span>}
          <button type="button" className={lang === l ? "on" : ""} aria-pressed={lang === l} onClick={() => setLang(l)} data-lang={l}>
            {l.toUpperCase()}
          </button>
        </span>
      ))}
    </span>
  );
}

export function Toast({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div className="toast" role="status">
      {text}
    </div>
  );
}
