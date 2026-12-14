"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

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
export function AppShell({ children, requireConsent = true }: { children: React.ReactNode; requireConsent?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const consentAt = useApp((s) => s.consentAt);
  const hasCv = useApp((s) => !!s.cv);

  const blocked = hydrated && requireConsent && !consentAt;
  useEffect(() => {
    if (blocked) router.replace("/");
  }, [blocked, router]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const steps = [
    { n: 1, href: "/buat", label: t("step.story"), enabled: !!consentAt },
    { n: 2, href: "/cv", label: t("step.edit"), enabled: !!consentAt && hasCv },
    { n: 3, href: "/desain", label: t("step.design"), enabled: !!consentAt && hasCv },
    { n: 4, href: "/lowongan", label: t("step.jobs"), enabled: !!consentAt && hasCv },
    { n: 5, href: "", label: t("step.interview"), enabled: false },
  ];
  const dark = pathname === "/";

  return (
    <>
      <header className={`shell-header ${dark ? "dark" : ""}`}>
        <div className="shell-header-inner">
          <Link href="/" className="brand">
            i<span>want</span>work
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
              <Link href="/#privasi" className="nav-link">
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
              {!dark && consentAt && (
                <Link href={hasCv ? "/desain" : "/buat"} className="btn btn-primary btn-sm">
                  {hasCv ? t("nav.download") : t("nav.create")}
                </Link>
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
    </>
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
