"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useState } from "react";
import { z } from "zod";

import { hasFlags, HonestText, useHonestySources } from "@/components/honest-text";
import { PLACEHOLDER_RE } from "@/lib/cv";
import { translate } from "@/lib/i18n";
import { useApp, useEditor } from "@/lib/store";

const KIND_LABEL = { stronger: "rewrite.stronger", shorter: "rewrite.shorter", numbers: "rewrite.numbers" } as const;

export const RewriteOption = defineComponent({
  name: "RewriteOption",
  description:
    "One rewrite choice for a CV sentence. kind: 'stronger' (clearer impact, same facts), 'shorter' (max ~15 words), " +
    "'numbers' (adds measurable detail only as [placeholders]). text: the full new sentence. note: one short line on what changed.",
  props: z.object({
    kind: z.enum(["stronger", "shorter", "numbers"]),
    text: z.string(),
    note: z.string().optional(),
  }),
  component: ({ props }) => <RewriteOptionView kind={props.kind} text={String(props.text ?? "")} note={props.note} />,
});

function RewriteOptionView({ kind, text, note }: { kind: keyof typeof KIND_LABEL; text: string; note?: string }) {
  const lang = useApp((s) => s.lang);
  const sources = useHonestySources();
  const streaming = useIsStreaming();
  const apply = useEditor((s) => s.applyRewrite);
  const [used, setUsed] = useState(false);
  const flagged = hasFlags(text, sources);
  const placeholders = new RegExp(PLACEHOLDER_RE.source).test(text);

  return (
    <div className="card stack gap-8" style={{ padding: 16 }} data-testid="rewrite-option">
      <div className="row gap-8" style={{ justifyContent: "space-between" }}>
        <span className="badge">{translate(lang, KIND_LABEL[kind] ?? "rewrite.stronger")}</span>
        <button
          type="button"
          className={`btn btn-sm ${used ? "btn-accent" : ""}`}
          disabled={streaming || !text.trim()}
          onClick={() => {
            apply(text);
            setUsed(true);
          }}
        >
          {used ? translate(lang, "common.used") : translate(lang, "common.use")}
        </button>
      </div>
      <div style={{ fontSize: 15, lineHeight: 1.55 }}>
        <HonestText text={text} sources={sources} />
      </div>
      {note && <div className="small muted">{note}</div>}
      {flagged && <div className="small" style={{ color: "var(--warn-ink)" }}>{translate(lang, "honesty.note")}</div>}
      {placeholders && <div className="small muted">{translate(lang, "honesty.placeholder")}</div>}
    </div>
  );
}
