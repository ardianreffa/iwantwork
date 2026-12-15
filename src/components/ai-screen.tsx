"use client";

import { type ActionEvent, Renderer } from "@openuidev/react-lang";
import { useState } from "react";

import { IwwTheme } from "@/components/genui/theme";
import { PreparingIndicator } from "@/components/preparing-indicator";
import { library } from "@/lib/library";
import { restore } from "@/lib/pii";
import { useApp } from "@/lib/store";
import { hasRoot, readableError, type ScreenMeta } from "@/lib/use-ai-screen";

const NAMES = new Set(Object.keys(library.components));

/** Components a program uses, in order of first use (only names from our library). */
export function componentsIn(program: string): string[] {
  const out: string[] = [];
  for (const m of program.matchAll(/\b([A-Z][A-Za-z]+)\(/g)) if (NAMES.has(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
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
  const [errors, setErrors] = useState<string[]>([]);
  return (
    <div className="ai-screen stack gap-8" data-testid={props.testid} data-streaming={props.streaming ? "1" : "0"} data-components={componentsIn(props.program).join(",")}>
      {props.error && <div className="notice notice-danger">{readableError(props.error)}</div>}
      {props.streaming && !props.error && !hasRoot(codeOf(props.program)) && <PreparingIndicator />}
      {props.program && (
        <IwwTheme>
          <Renderer
            response={restore(props.program, profile, true)}
            library={library}
            isStreaming={props.streaming}
            onAction={props.onAction}
            onError={(list) => setErrors(list.filter((e) => e.severity !== "warning").map((e) => e.message))}
          />
        </IwwTheme>
      )}
      {(props.program || props.streaming) && <BuiltWith program={props.program} streaming={props.streaming} meta={props.meta ?? null} errors={props.streaming ? [] : errors} />}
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
            <dd data-built="model">{meta?.model || L("not recorded (made earlier)", "tidak tercatat (dibuat sebelumnya)")}</dd>
            <dt>{L("made at", "dibuat")}</dt>
            <dd>{meta?.startedAt ? new Date(meta.startedAt).toLocaleString(lang === "en" ? "en-GB" : "id-ID") : "—"}</dd>
            <dt>{L("time", "waktu")}</dt>
            <dd data-built="ms">{streaming ? L("streaming…", "sedang mengalir…") : meta?.ms ? `${(meta.ms / 1000).toFixed(1)} s` : "—"}</dd>
            <dt>{L("asked", "diminta")}</dt>
            <dd>{meta?.question || "—"}</dd>
            <dt>{L("components", "komponen")}</dt>
            <dd data-built="components">{components.join(", ") || "—"}</dd>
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
