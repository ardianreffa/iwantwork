"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { ChainView, useChainRunner } from "@/components/screen-chain";
import type { AskPage } from "@/lib/ai-tasks";
import { useAsk } from "@/lib/ask-store";
import { useChains } from "@/lib/screen-chain";
import { type Lang, useApp } from "@/lib/store";

export function pageOf(pathname: string): AskPage {
  if (pathname.startsWith("/jobs/detail")) return "job-detail";
  if (pathname.startsWith("/jobs")) return "jobs";
  if (pathname.startsWith("/edit")) return "edit";
  if (pathname.startsWith("/design")) return "design";
  if (pathname.startsWith("/story")) return "story";
  if (pathname.startsWith("/interview")) return "interview";
  return "today";
}

/** Example questions per page (EN / ID). */
export const CHIPS: Record<AskPage, Record<Lang, string[]>> = {
  story: {
    en: ["What should I write about in my story?", "Show my progress"],
    id: ["Apa yang sebaiknya kutulis di ceritaku?", "Tunjukkan kemajuanku"],
  },
  edit: {
    en: ["What is still missing in my CV?", "Show my progress", "Find admin jobs in Jakarta for my CV"],
    id: ["Apa yang masih kurang di CV-ku?", "Tunjukkan kemajuanku", "Carikan lowongan admin di Jakarta untuk CV-ku"],
  },
  design: {
    en: ["Compare my CV versions", "Which of my saved jobs fits me best?"],
    id: ["Bandingkan versi CV-ku", "Lowongan tersimpan mana yang paling cocok?"],
  },
  jobs: {
    en: ["Compare my saved jobs", "Find admin jobs in Jakarta for my CV", "Which of my saved jobs fits me best?"],
    id: ["Bandingkan lowongan tersimpanku", "Carikan lowongan admin di Jakarta untuk CV-ku", "Lowongan tersimpan mana yang paling cocok?"],
  },
  "job-detail": {
    en: ["Why is my match score low?", "What should I prepare for this interview?", "Write a WhatsApp message to apply"],
    id: ["Kenapa skor kecocokanku rendah?", "Apa yang perlu kusiapkan untuk wawancara ini?", "Tuliskan pesan WhatsApp untuk melamar"],
  },
  interview: {
    en: ["How did my last practice go?", "What should I practise next?", "Compare my saved jobs"],
    id: ["Bagaimana latihan terakhirku?", "Apa yang perlu kulatih berikutnya?", "Bandingkan lowongan tersimpanku"],
  },
  today: {
    en: ["What should I do today?", "Compare my saved jobs", "Find admin jobs in Jakarta for my CV"],
    id: ["Apa yang sebaiknya kulakukan hari ini?", "Bandingkan lowongan tersimpanku", "Carikan lowongan admin di Jakarta untuk CV-ku"],
  },
};

/** "Ask iwantwork": answers are always AI-composed screens, aware of the page you are on. Loaded lazily. */
export default function AskPanel() {
  const hide = useAsk((s) => s.hide);
  const pathname = usePathname();
  const jobId = useSearchParams().get("id");
  const page = pageOf(pathname);
  return <AskDrawer page={page} jobId={page === "job-detail" ? jobId : null} onClose={hide} />;
}

function AskDrawer({ page, jobId, onClose }: { page: AskPage; jobId: string | null; onClose: () => void }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const runner = useChainRunner("ask", page, jobId);
  const pinned = useChains((s) => s.pinned);
  const unpin = useChains((s) => s.unpin);
  const [q, setQ] = useState("");
  const [showPinned, setShowPinned] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = runner.ai.streaming;

  function send(text: string) {
    const v = text.trim();
    if (!v || busy) return;
    setShowPinned(null);
    setQ("");
    void runner.ask(v);
  }

  // A question handed over by another part of the app (e.g. a chip on the Today page).
  useEffect(() => {
    inputRef.current?.focus();
    const t = setTimeout(() => {
      const pending = useAsk.getState().take();
      if (pending) send(pending);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once when opened
  }, []);

  const pin = pinned.find((p) => p.id === showPinned);
  return (
    <>
      <div className="ask-scrim" onClick={onClose} aria-hidden />
      <aside className="ask-drawer" role="dialog" aria-label="Ask iwantwork" data-testid="ask-panel" data-page={page}>
        <div className="ask-head">
          <div>
            <div className="ask-title">
              Ask <span>iwantwork</span>
            </div>
            <div className="ask-sub">{L("Answers are screens built by the AI for this page.", "Jawaban berupa layar yang disusun AI untuk halaman ini.")}</div>
          </div>
          <button type="button" className="ask-close" onClick={onClose} aria-label={L("Close", "Tutup")}>
            ×
          </button>
        </div>
        <form
          className="ask-form"
          onSubmit={(e) => {
            e.preventDefault();
            send(q);
          }}
        >
          <textarea
            ref={inputRef}
            value={q}
            rows={2}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(q);
              }
            }}
            placeholder={L("Ask about your CV, jobs or interviews…", "Tanya soal CV, lowongan, atau wawancaramu…")}
            data-testid="ask-input"
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !q.trim()} data-testid="ask-send">
            {L("Ask", "Tanya")}
          </button>
        </form>
        <div className="ask-chips">
          {CHIPS[page][lang].map((c) => (
            <button key={c} type="button" className="ask-chip" disabled={busy} onClick={() => send(c)} data-chip={c}>
              {c}
            </button>
          ))}
        </div>
        {pinned.length > 0 && (
          <div className="ask-pins">
            <span>{L("Pinned", "Disematkan")}:</span>
            {pinned.map((p) => (
              <span key={p.id} className={`ask-pin ${showPinned === p.id ? "on" : ""}`}>
                <button type="button" onClick={() => setShowPinned(showPinned === p.id ? null : p.id)}>
                  {p.meta.question.slice(0, 38)}
                  {p.meta.question.length > 38 ? "…" : ""}
                </button>
                <button type="button" aria-label={L("Unpin", "Lepas sematan")} onClick={() => unpin(p.id)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="ask-body">
          {pin ? (
            <AiScreenView program={pin.program} streaming={false} meta={pin.meta} onAction={runner.onAction} testid="pinned-screen" />
          ) : (
            <ChainView
              runner={runner}
              empty={<p className="ask-empty">{L("Pick an example above or type a question. The AI chooses which screen to build.", "Pilih contoh di atas atau ketik pertanyaan. AI yang memilih layar apa yang dibuat.")}</p>}
            />
          )}
        </div>
      </aside>
    </>
  );
}
