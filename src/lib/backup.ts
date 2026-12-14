/**
 * Backup = every "iwantwork…" key in this browser's localStorage, saved as a JSON file on the
 * user's laptop. Restoring writes them back. Nothing goes to a server.
 */
const PREFIX = "iwantwork";

export type BackupFile = { app: "iwantwork"; version: 1; exportedAt: string; data: Record<string, unknown> };

export function makeBackup(): BackupFile {
  const data: Record<string, unknown> = {};
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(PREFIX)) continue;
    const raw = localStorage.getItem(key);
    try {
      data[key] = JSON.parse(raw ?? "null");
    } catch {
      data[key] = raw;
    }
  }
  return { app: "iwantwork", version: 1, exportedAt: new Date().toISOString(), data };
}

export function downloadBackup() {
  const blob = new Blob([JSON.stringify(makeBackup(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `iwantwork-cadangan-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Validates and restores a backup file. Returns false when the file is not an iwantwork backup. */
export async function restoreBackup(file: File): Promise<boolean> {
  if (file.size > 20 * 1024 * 1024) return false;
  let parsed: BackupFile;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return false;
  }
  if (parsed?.app !== "iwantwork" || typeof parsed.data !== "object" || !parsed.data) return false;
  const entries = Object.entries(parsed.data).filter(([k]) => k.startsWith(PREFIX));
  if (!entries.length) return false;
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  for (const [k, v] of entries) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  return true;
}
