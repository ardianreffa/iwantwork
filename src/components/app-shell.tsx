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

  const links = [
    { href: "/buat", label: t("nav.create"), enabled: !!consentAt },
    { href: "/cv", label: t("nav.edit"), enabled: !!consentAt && hasCv },
    { href: "/desain", label: t("nav.design"), enabled: !!consentAt && hasCv },
  ];

  return (
    <>
      <header className="shell-header">
        <div className="shell-header-inner">
          <Link href="/" className="brand">
            i<span>want</span>work
          </Link>
          {hydrated && (
            <nav className="nav">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={[pathname === l.href ? "active" : "", l.enabled ? "" : "disabled"].join(" ")}
                  aria-disabled={!l.enabled}
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="shell-spacer" />
          {hydrated && (
            <>
              <Link href="/" className="small muted">
                {t("nav.privacy")}
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setLang(lang === "id" ? "en" : "id")}
                aria-label="Ganti bahasa / Switch language"
              >
                {lang === "id" ? "EN" : "ID"} · {t("lang.switch")}
              </button>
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
