"use client";

/**
 * "Change with AI" (design editor, stage 3). The user types a command ("move the QR to the bottom
 * right, add a green circle at the top left, headings in Noto Serif"). The AI receives the program
 * as it is plus the command and writes a NEW program from the same components. That program goes
 * through the same reader as every other edit (page margins, contrast 4.5:1, at most 8 shapes), a
 * summary of what would change is written by code, and nothing is applied until "Use". "Use" is one
 * Undo step.
 */
import { useState } from "react";

import { programFromStyle, styleFromProgram } from "@/lib/ai-style";
import { commit, type Editable, useDesignUi } from "@/lib/design-edit";
import { attachOrphanShapes, limitToCommand, summarizeEdit } from "@/lib/design-ai-edit";
import { type TemplateId, useApp } from "@/lib/store";
import { LIMIT_ERROR, QUOTA_ERROR, useAiScreen } from "@/lib/use-ai-screen";

type Pending = { basedOn: string; program: string; lines: string[]; next: Editable; adjusted: number; unattached: number; suggested: string[] };

export function AiEditBox({ shown }: { shown: Editable }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const template = useApp((s) => s.template) as TemplateId;
  const ai = useAiScreen("");
  const [command, setCommand] = useState("");
  const [proposal, setPending] = useState<Pending | null>(null);
  const [invalid, setInvalid] = useState(false);
  const program = programFromStyle(shown);

  // a hand edit (or Undo) while a proposal waits: it was made for another design, so it is not shown
  const pending = proposal && proposal.basedOn === program ? proposal : null;

  async function ask() {
    const text = command.trim();
    if (!text || ai.streaming) return;
    setPending(null);
    setInvalid(false);
    const sent = program;
    const res = await ai.run({ task: "style-edit", lang, command: text, program: sent, current: { template, accent: shown.accent } }, text);
    if (!res) return;
    // the same reader as every other edit: margins, contrast, at most 8 shapes
    const fixedUp = attachOrphanShapes(res.program);
    const checked = styleFromProgram(fixedUp.program, { layout: template, accent: shown.accent }, { layout: template });
    if (!checked) {
      setInvalid(true);
      return;
    }
    const { fixes, ...full } = checked;
    // ONLY what the command asks: everything else stays as it was (decided by code, not by the AI);
    // the rest of what the AI wrote is listed as a suggestion and never applied by itself
    const lim = limitToCommand(shown, full, text);
    const again = styleFromProgram(programFromStyle(lim.applied), { layout: template, accent: shown.accent }, { layout: template, own: true });
    const { fixes: fixes2, ...next } = again ?? { ...lim.applied, fixes: [] as string[] };
    // shapes / places the AI wrote but did not list in the card are not part of the design (seen with a real model)
    const dropped = fixes.some((f) => /free shape dropped|more than|place dropped/.test(f));
    const wrote = (fixedUp.program.match(/=\s*(FreeShape|Place)\(/g) ?? []).length;
    const kept = full.free.length + (full.places.qr ? 1 : 0);
    const unattached = dropped ? 0 : Math.max(0, wrote - kept);
    setPending({ basedOn: sent, program: programFromStyle(next), lines: summarizeEdit(shown, next, lang), next, adjusted: fixes2.length, unattached, suggested: summarizeEdit(next, full, lang) });
  }

  function use() {
    if (!pending) return;
    useDesignUi.getState().select(null);
    commit(pending.next);
    setPending(null);
    setCommand("");
  }

  const failed = ai.error ? (ai.error === QUOTA_ERROR ? "quota" : ai.error.startsWith(LIMIT_ERROR) ? "limit" : "error") : invalid ? "invalid" : null;
  return (
    <div className="card-soft stack gap-8" style={{ padding: 12 }} data-testid="ai-edit">
      <div className="small" style={{ fontWeight: 600 }}>
        <span aria-hidden>✦</span> {L("Change with AI", "Ubah dengan AI")}
      </div>
      <form
        className="row gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          className="input grow"
          value={command}
          maxLength={300}
          onChange={(e) => setCommand(e.target.value)}
          placeholder={L("e.g. move the QR to the bottom right, add a green circle at the top left, headings in Noto Serif", "mis. pindahkan QR ke kanan bawah, tambah lingkaran hijau di pojok kiri atas, judul pakai Noto Serif")}
          aria-label={L("Your design command", "Perintah desain")}
          data-testid="ai-edit-input"
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!command.trim() || ai.streaming} data-testid="ai-edit-go">
          {ai.streaming ? L("Working…", "Memproses…") : L("Change", "Ubah")}
        </button>
      </form>
      <p className="small muted" style={{ margin: 0 }}>
        {L("The AI only rewrites the design program below; the app checks it (margins, readable colours, at most 8 shapes) and nothing changes until you press Use.", "AI hanya menulis ulang program desain di bawah; aplikasi memeriksanya (margin, warna terbaca, maks 8 bentuk) dan tidak ada yang berubah sampai kamu menekan Pakai.")}
      </p>
      {failed && (
        <div className="notice notice-warn small" data-testid="ai-edit-error" data-kind={failed}>
          {failed === "quota"
            ? L("The AI's free allowance is used up for now. You can still edit by hand below.", "Jatah AI gratis sedang habis. Kamu tetap bisa mengedit manual di bawah.")
            : failed === "limit"
              ? L("Too many AI requests for now. Wait a minute and try again.", "Terlalu banyak permintaan AI. Tunggu sebentar lalu coba lagi.")
              : failed === "invalid"
                ? L("The AI's answer was not a design I can read. Nothing changed; try again or say it differently.", "Jawaban AI bukan desain yang bisa kubaca. Tidak ada yang berubah; coba lagi atau ubah kalimatnya.")
                : L("The AI could not answer. Nothing changed; try again in a moment.", "AI belum bisa menjawab. Tidak ada yang berubah; coba lagi sebentar lagi.")}
        </div>
      )}
      {pending && (
        <div className="stack gap-8" data-testid="ai-edit-pending">
          <strong className="small">{pending.lines.length ? L("This would change:", "Ini yang akan berubah:") : L("The AI changed nothing.", "AI tidak mengubah apa pun.")}</strong>
          {pending.lines.length > 0 && (
            <ul className="small" style={{ paddingLeft: 18, margin: 0 }} data-testid="ai-edit-summary">
              {pending.lines.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
          {pending.unattached > 0 && (
            <span className="notice notice-warn small" data-testid="ai-edit-unattached">
              {L(`The AI wrote ${pending.unattached} shape(s) or place(s) it did not attach to the design, so they are ignored. Check the list above, or try again.`, `AI menulis ${pending.unattached} bentuk/posisi yang tidak dipasang ke desain, jadi diabaikan. Periksa daftar di atas, atau coba lagi.`)}
            </span>
          )}
          {pending.adjusted > 0 && (
            <span className="small muted" data-testid="ai-edit-adjusted">
              {L(`The app adjusted ${pending.adjusted} detail(s) to keep the page rules (margins, readable colours, at most 8 shapes).`, `Aplikasi menyesuaikan ${pending.adjusted} detail agar aturan halaman terjaga (margin, warna terbaca, maks 8 bentuk).`)}
            </span>
          )}
          {pending.suggested.length > 0 && (
            <div className="small stack gap-4" data-testid="ai-edit-suggested">
              <span className="muted">{L("The AI also suggested these, which you did not ask for (not applied):", "AI juga menyarankan ini, yang tidak kamu minta (tidak diterapkan):")}</span>
              <ul style={{ paddingLeft: 18, margin: 0, color: "var(--faint, #6b7280)" }}>
                {pending.suggested.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <details open={pending.lines.length > 0}>
            <summary className="small" style={{ cursor: "pointer" }}>
              {L("The new program", "Program barunya")}
            </summary>
            <pre className="small" style={{ whiteSpace: "pre-wrap", margin: "6px 0 0", fontFamily: "var(--font-mono)", fontSize: 12 }} data-testid="ai-edit-code">
              {pending.program}
            </pre>
          </details>
          <div className="row gap-8">
            {pending.lines.length > 0 && (
              <button type="button" className="btn btn-accent btn-sm" onClick={use} data-testid="ai-edit-use">
                {L("Use", "Pakai")}
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPending(null)} data-testid="ai-edit-cancel">
              {pending.lines.length ? L("Cancel", "Batal") : L("Close", "Tutup")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
