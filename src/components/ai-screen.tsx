"use client";

import { type ActionEvent, Renderer } from "@openuidev/react-lang";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { IwwTheme } from "@/components/genui/theme";
import { library } from "@/lib/library";
import { restore } from "@/lib/pii";
import { useApp } from "@/lib/store";
import { BROKEN_EVENT, LIMIT_ERROR, purgeCachedProgram, QUOTA_ERROR, type ScreenMeta } from "@/lib/use-ai-screen";

const NAMES = new Set(Object.keys(library.components));

/** Components a program uses, in order of first use (only names from our library). */
export function componentsIn(program: string): string[] {
  const out: string[] = [];
  for (const m of program.matchAll(/\b([A-Z][A-Za-z]+)\(/g)) if (NAMES.has(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/** How many component instances a program has (for "Built by AI for you · N components"). */
export function countComponents(program: string): number {
  let n = 0;
  for (const m of program.matchAll(/\b([A-Z][A-Za-z]+)\(/g)) if (NAMES.has(m[1])) n++;
  return n;
}

/** Program text without the Gateway's stored-message markers (for the code view). */
const codeOf = (program: string) =>
  program
    .replace(/^[\s\S]*?```openui-lang\n?/, "")
    .replace(/```[\s\S]*$/, "")
    .trim() || program;

/**
 * One AI-made screen: waiting animation, error, the rendered screen, and "How this screen was
 * built". Personal data is put back only for display; the code view keeps the tokens.
 */
export function AiScreenView(props: {
  program: string;
  streaming: boolean;
  error?: string | null;
  meta?: ScreenMeta | null;
  onAction?: (event: ActionEvent) => void;
  testid?: string;
}) {
  const profile = useApp((s) => s.profile);
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const [errors, setErrors] = useState<string[]>([]);
  const count = countComponents(codeOf(props.program));
  // A finished screen that shows nothing (an old saved copy that no longer fits the component
  // library, or an unreadable program): forget the copy and ask for the screen to be built again
  // (use-ai-screen does that once); if it is still empty, say so instead of leaving a blank panel.
  const rendered = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);
  const settledProgram = !props.streaming && !props.error ? props.program : "";
  useEffect(() => {
    if (!settledProgram) {
      const t = setTimeout(() => setEmpty(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      // nothing visible: no text and nothing drawn or clickable inside (an empty wrapper counts too)
      const el = rendered.current;
      const blank = !!el && !el.innerText.trim() && !el.querySelector("svg, img, canvas, input, button, select, textarea, a, iframe, video");
      setEmpty(blank);
      if (blank) {
        purgeCachedProgram(settledProgram);
        window.dispatchEvent(new CustomEvent(BROKEN_EVENT, { detail: { program: settledProgram } }));
      }
    }, 400);
    return () => clearTimeout(t);
  }, [settledProgram]);
  const showLabel = props.streaming || (!!props.program && !props.error);
  return (
    <div className="ai-screen stack gap-8" data-testid={props.testid} data-streaming={props.streaming ? "1" : "0"} data-components={componentsIn(props.program).join(",")} data-cache={props.meta?.fromCache ? "1" : "0"}>
      {showLabel && (
        <div className={`ai-label ${props.streaming ? "live" : ""}`} data-testid="ai-label">
          {/* a small badge; the number of components is in "How this screen was built" */}
          <span className="ai-badge" data-components-count={count}>
            <span aria-hidden>✦</span> {props.streaming ? L("Building your screen…", "Menyusun layarmu…") : L("Built by AI", "Disusun AI")}
          </span>
          {!props.streaming && props.meta?.fromCache && <span className="ai-label-cache">{L("saved copy, no AI call", "salinan tersimpan, tanpa panggilan AI")}</span>}
        </div>
      )}
      {props.error === QUOTA_ERROR ? (
        <AiResting />
      ) : props.error?.startsWith(LIMIT_ERROR) ? (
        <div className="notice" data-testid="ai-limit">
          {props.error.endsWith("minute")
            ? L("You're going fast! iwantwork limits AI screens per minute to keep the service free for everyone. Please wait a minute and try again.", "Kamu cepat sekali! iwantwork membatasi layar AI per menit supaya layanan tetap gratis untuk semua. Tunggu sekitar satu menit lalu coba lagi.")
            : L("You've used today's AI screens. Your data and saved screens are still here; please come back tomorrow.", "Jatah layar AI hari ini sudah terpakai. Data dan layar yang tersimpan tetap ada; silakan kembali besok.")}
        </div>
      ) : props.error ? <div className="notice notice-danger">{L("The AI could not build this screen. Please try again in a moment.", "AI belum bisa menyusun layar ini. Coba lagi sebentar lagi.")}</div> : null}
      {empty && !props.streaming && (
        <div className="notice small row gap-8" style={{ alignItems: "center" }} data-testid="ai-screen-empty">
          <span className="grow">{L("This screen could not be shown.", "Layar ini tidak bisa ditampilkan.")}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.dispatchEvent(new CustomEvent(BROKEN_EVENT, { detail: { program: props.program, force: true } }))} data-testid="ai-screen-rebuild">
            {L("Build it again", "Susun ulang")}
          </button>
        </div>
      )}
      {props.program && (
        <div ref={rendered} style={{ display: "contents" }}>
        <IwwTheme>
          <Renderer
            response={restore(props.program, profile, true)}
            library={library}
            isStreaming={props.streaming}
            onAction={props.onAction}
            onError={(list) => setErrors(list.filter((e) => e.severity !== "warning").map((e) => e.message))}
          />
        </IwwTheme>
        </div>
      )}
      {props.streaming && !props.error && <Skeleton filled={count} />}
      {(props.program || props.streaming || props.error) && <BuiltWith program={props.program} streaming={props.streaming} meta={props.meta ?? null} errors={props.streaming ? [] : errors} />}
    </div>
  );
}

/** A provider's JSON error → its message. */
const readable = (e: string) => {
  try {
    const p = JSON.parse(e) as { message?: string; type?: string; error?: { message?: string; type?: string } };
    const m = p.message ?? p.error?.message;
    const t = p.type ?? p.error?.type;
    return m ? `${m}${t ? ` (${t})` : ""}` : e;
  } catch {
    return e;
  }
};

/** A screen outline that fills in while the AI writes (instead of a single waiting animation). */
function Skeleton({ filled }: { filled: number }) {
  const left = Math.max(1, 3 - Math.floor(filled / 3));
  return (
    <div className="ai-skeleton" aria-hidden data-testid="ai-skeleton">
      {Array.from({ length: left }, (_, i) => (
        <div key={i} className="ai-skel-card">
          <div className="ai-skel-line w40" />
          <div className="ai-skel-line w90" />
          <div className="ai-skel-line w70" />
        </div>
      ))}
    </div>
  );
}

/** Every AI model has reached its free limit: a friendly card, not the raw error. */
export function AiResting() {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  return (
    <div className="ai-resting" data-testid="ai-resting">
      <div className="ai-resting-title">{L("The AI is resting.", "AI sedang istirahat.")}</div>
      <p>
        {L(
          "Free AI quota resets at 07:00 WIB (00:00 UTC). Everything else still works.",
          "Kuota AI gratis direset pukul 07:00 WIB (00:00 UTC). Semua bagian lain tetap bisa dipakai.",
        )}
      </p>
      <div className="row gap-8 wrap">
        <Link href="/edit" className="btn btn-ghost btn-sm">
          {L("Edit my CV", "Edit CV-ku")}
        </Link>
        <Link href="/design" className="btn btn-ghost btn-sm">
          {L("Design & download PDF", "Desain & unduh PDF")}
        </Link>
        <Link href="/jobs" className="btn btn-ghost btn-sm">
          {L("Search jobs", "Cari lowongan")}
        </Link>
      </div>
    </div>
  );
}

/** "How this screen was built": the OpenUI Lang the AI wrote (live while streaming), components, time, model, tools. */
export function BuiltWith({ program, streaming, meta, errors }: { program: string; streaming: boolean; meta: ScreenMeta | null; errors: string[] }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const [open, setOpen] = useState(false);
  const components = componentsIn(program);
  const lines = codeOf(program).split("\n").length;
  return (
    <div className="built-with" data-testid="built-with" data-parse-errors={errors.length}>
      <button type="button" className="built-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span aria-hidden>{"</>"}</span> {L("How this screen was built", "Cara layar ini dibuat")}
        {streaming && <span className="built-live">{L("live", "langsung")}</span>}
      </button>
      {open && (
        <div className="built-panel">
          <dl className="built-facts">
            <dt>{L("model", "model")}</dt>
            <dd data-built="model">{meta?.model ? `${meta.model}${meta.provider === "nebius" ? " · Nebius Token Factory" : meta.provider === "openui" ? " · OpenUI Gateway" : ""}` : (streaming ? "…" : L("not recorded (made earlier)", "tidak tercatat (dibuat sebelumnya)"))}</dd>
            <dt>{L("source", "sumber")}</dt>
            <dd data-built="source">
              {meta?.fromCache
                ? L(`saved copy from this browser (${meta.cachedAt ? new Date(meta.cachedAt).toLocaleString("en-GB") : ""}) — no AI call`, `salinan tersimpan di browser ini (${meta.cachedAt ? new Date(meta.cachedAt).toLocaleString("id-ID") : ""}) — tanpa panggilan AI`)
                : meta?.technical
                  ? L("not built (the AI refused, see below)", "tidak dibuat (AI menolak, lihat di bawah)")
                  : L("new, made by the AI just now", "baru, dibuat AI barusan")}
            </dd>
            {meta?.tried?.length ? (
              <>
                <dt>{L("refused", "ditolak")}</dt>
                <dd data-built="tried">
                  {meta.tried.map((t, i) => (
                    <div key={i}>
                      {t.model}: {readable(t.error).slice(0, 200)}
                    </div>
                  ))}
                </dd>
              </>
            ) : null}
            {meta?.technical ? (
              <>
                <dt>{L("error", "error")}</dt>
                <dd data-built="technical" style={{ wordBreak: "break-word" }}>
                  {meta.technical.replace("[[QUOTA]]", "").slice(0, 1200)}
                </dd>
              </>
            ) : null}
            <dt>{L("made at", "dibuat")}</dt>
            <dd>{meta?.startedAt ? new Date(meta.startedAt).toLocaleString(lang === "en" ? "en-GB" : "id-ID") : "—"}</dd>
            <dt>{L("time", "waktu")}</dt>
            <dd data-built="ms">{streaming ? L("streaming…", "sedang mengalir…") : meta?.ms ? `${(meta.ms / 1000).toFixed(1)} s` : "—"}</dd>
            <dt>{L("asked", "diminta")}</dt>
            <dd>{meta?.question || "—"}</dd>
            <dt>{L("components", "komponen")}</dt>
            <dd data-built="components">{components.length ? `${countComponents(codeOf(program))} · ${components.join(", ")}` : "—"}</dd>
            <dt>{L("tools", "alat")}</dt>
            <dd data-built="tools">
              {meta?.tools.length
                ? meta.tools.map((t, i) => (
                    <div key={i}>
                      {t.name}({JSON.stringify(t.input)}) → {t.error ? `error: ${t.error}` : L(`${t.results ?? 0} results`, `${t.results ?? 0} hasil`)}
                    </div>
                  ))
                : L("none", "tidak ada")}
            </dd>
            <dt>{L("parser", "parser")}</dt>
            <dd data-built="errors">{errors.length ? errors.join(" · ") : L("no errors", "tanpa error")}</dd>
          </dl>
          <div className="small muted" style={{ margin: "8px 0 4px" }}>
            {L(
              `OpenUI Lang written by the AI (${lines} lines). Personal data stays as tokens like [NAMA]; your browser fills it in.`,
              `OpenUI Lang yang ditulis AI (${lines} baris). Data pribadi tetap berupa token seperti [NAMA]; browsermu yang mengisinya.`,
            )}
          </div>
          <pre className="built-code" data-testid="built-code">
            {codeOf(program)}
          </pre>
        </div>
      )}
    </div>
  );
}
