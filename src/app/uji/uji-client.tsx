"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useRef, useState } from "react";

import { PreparingIndicator } from "@/components/preparing-indicator";
import { library } from "@/lib/library";

const ERROR_MARKER = "[[UJI_ERROR]]";

const TESTS = [
  {
    label: "A. JobMatchCard",
    expect: "JobMatchCard",
    prompt:
      "CV saya: lulusan S1 Sistem Informasi, 2 tahun jadi admin data, bisa Excel dan sedikit SQL. " +
      "Seberapa cocok saya dengan lowongan 'Junior Data Analyst' di PT Maju Digital, Jakarta (Hybrid)? " +
      "Lowongan itu meminta SQL, Python, Tableau, statistik dasar, dan A/B testing; gaji dan syaratnya ditulis lengkap.",
  },
  {
    label: "B. SkillRadar",
    expect: "SkillRadar",
    prompt:
      "Bandingkan skill saya dengan yang diminta lowongan Digital Marketing Specialist. " +
      "Skill saya: SEO 70, copywriting 85, Google Ads 40, analitik data 50, desain grafis 60, social media 80. " +
      "Lowongan meminta: SEO 80, copywriting 70, Google Ads 85, analitik data 75, desain grafis 40, social media 70.",
  },
  {
    label: "C. InterviewReportCard",
    expect: "InterviewReportCard",
    prompt:
      "Pertanyaan wawancara: 'Ceritakan tentang diri Anda.' Jawaban saya: 'Halo, nama saya Rina. " +
      "Saya lulusan manajemen. Saya suka bekerja dalam tim. Dulu saya pernah magang di bank selama 3 bulan dan menangani 40 nasabah per hari. " +
      "Saya juga orangnya rajin dan mau belajar. Ya begitu saja sih.' Tolong nilai jawaban saya.",
  },
];

type Run = {
  label: string;
  expect: string;
  text: string;
  streaming: boolean;
  error: string | null;
  firstChunkMs: number | null;
  totalMs: number | null;
  renderErrors: OpenUIError[];
};

export default function UjiClient() {
  const [run, setRun] = useState<Run | null>(null);
  const [showCode, setShowCode] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function start(label: string, expect: string, prompt: string) {
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const t0 = performance.now();
    setRun({ label, expect, text: "", streaming: true, error: null, firstChunkMs: null, totalMs: null, renderErrors: [] });

    try {
      const res = await fetch("/api/uji", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
        signal: abort.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        const markerAt = text.indexOf(ERROR_MARKER);
        const shown = markerAt >= 0 ? text.slice(0, markerAt) : text;
        const error = markerAt >= 0 ? text.slice(markerAt + ERROR_MARKER.length) : null;
        setRun((r) =>
          r && {
            ...r,
            text: shown,
            error,
            firstChunkMs: r.firstChunkMs ?? Math.round(performance.now() - t0),
          },
        );
      }
      setRun((r) => r && { ...r, streaming: false, totalMs: Math.round(performance.now() - t0) });
    } catch (error) {
      if (abort.signal.aborted) return;
      setRun((r) => r && { ...r, streaming: false, error: (error as Error).message });
    }
  }

  const usedExpected = run ? new RegExp(`\\b${run.expect}\\(`).test(run.text) : false;

  return (
    <ThemeProvider mode="light">
      <main style={{ maxWidth: 980, margin: "0 auto", padding: "32px 24px 80px", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>iwantwork · Uji komponen OpenUI</h1>
        <p style={{ color: "#667085", marginTop: 6 }}>
          Klik salah satu tombol. AI akan menjawab dengan layar (OpenUI Lang), bukan teks chat. Data contoh dikarang.
        </p>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "18px 0 24px" }}>
          {TESTS.map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => start(t.label, t.expect, t.prompt)}
              disabled={run?.streaming}
              style={{
                padding: "10px 16px",
                borderRadius: 10,
                border: "1px solid #c7d2fe",
                background: run?.label === t.label ? "#4f46e5" : "#eef2ff",
                color: run?.label === t.label ? "#fff" : "#3730a3",
                fontWeight: 600,
                cursor: run?.streaming ? "wait" : "pointer",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {run && (
          <>
            <div
              data-testid="status"
              style={{ fontSize: 13, color: "#475467", marginBottom: 12, display: "flex", gap: 16, flexWrap: "wrap" }}
            >
              <span>{run.streaming ? "⏳ Sedang streaming…" : run.error ? "❌ Gagal" : "✅ Selesai"}</span>
              {run.firstChunkMs != null && <span>Potongan pertama: {run.firstChunkMs} ms</span>}
              {run.totalMs != null && <span>Total: {run.totalMs} ms</span>}
              {!run.streaming && !run.error && (
                <span data-testid="expect">
                  Komponen {run.expect}: {usedExpected ? "dipakai ✔" : "TIDAK dipakai ✘"}
                </span>
              )}
              {run.renderErrors.length > 0 && <span>Peringatan render: {run.renderErrors.length}</span>}
            </div>

            {run.error && (
              <pre style={{ whiteSpace: "pre-wrap", background: "#fde8e8", color: "#a12222", padding: 12, borderRadius: 8 }}>
                {run.error}
              </pre>
            )}

            <div style={{ border: "1px dashed #d0d5dd", borderRadius: 14, padding: 20, minHeight: 120 }}>
              {/* Until the AI has written the page's first line (root = …), nothing can be drawn. */}
              {run.streaming && !run.error && !/^\s*root\s*=/m.test(run.text) && <PreparingIndicator key={run.label} />}
              <Renderer
                response={run.text}
                library={library}
                isStreaming={run.streaming}
                onError={(errors) => setRun((r) => (r ? { ...r, renderErrors: errors } : r))}
                onAction={(event) => {
                  // Clicking a "missing keyword" chip sends a follow-up question.
                  const msg = event.humanFriendlyMessage || String(event.params?.message ?? "");
                  if (msg) void start("Lanjutan", "Col", msg);
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCode((s) => !s)}
              style={{ marginTop: 16, background: "none", border: "none", color: "#4f46e5", cursor: "pointer", padding: 0 }}
            >
              {showCode ? "Sembunyikan" : "Lihat"} kode OpenUI Lang dari AI
            </button>
            {showCode && (
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "#f8f9fb", padding: 12, borderRadius: 8 }}>
                {run.text}
              </pre>
            )}
            {run.renderErrors.length > 0 && (
              <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "#fff7e6", padding: 12, borderRadius: 8 }}>
                {JSON.stringify(run.renderErrors, null, 2)}
              </pre>
            )}
          </>
        )}
      </main>
    </ThemeProvider>
  );
}
