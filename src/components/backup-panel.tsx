"use client";

import { useRef, useState } from "react";

import { downloadBackup, restoreBackup } from "@/lib/backup";
import { useT } from "@/lib/i18n";

/** "Unduh cadangan data" / "Pulihkan dari cadangan", with a plain explanation. */
export function BackupPanel() {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="stack gap-12" data-testid="backup-panel">
      <div className="mono-label">{t("backup.title")}</div>
      <p className="small muted" style={{ maxWidth: 560 }}>
        {t("backup.note")}
      </p>
      <div className="row gap-8 wrap">
        <button type="button" className="btn btn-ghost btn-sm" onClick={downloadBackup}>
          {t("backup.download")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
          {t("backup.restore")}
        </button>
      </div>
      {msg && <div className={`notice small ${msg.ok ? "notice-ok" : "notice-danger"}`}>{msg.text}</div>}
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="backup-input"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!window.confirm(t("backup.restoreConfirm"))) return;
          if (await restoreBackup(file)) {
            setMsg({ ok: true, text: t("backup.restored") });
            setTimeout(() => window.location.reload(), 800);
          } else {
            setMsg({ ok: false, text: t("backup.invalid") });
          }
        }}
      />
    </div>
  );
}
