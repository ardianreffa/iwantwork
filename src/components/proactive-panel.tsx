"use client";

/**
 * A proactive AI screen on a page: built once from the page's data, kept in this browser's
 * cache (same data → no new AI call), rebuilt only when the data changed. It can be closed and
 * opened again; the closed state is remembered per panel.
 */
import { useEffect, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { type ProactiveActions, ProactiveContext } from "@/components/genui/proactive";
import { useApp } from "@/lib/store";
import { cacheKeyOf, useAiScreen } from "@/lib/use-ai-screen";

const CLOSED_KEY = "iwantwork-proactive-closed";

function readClosed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(CLOSED_KEY) || "{}");
  } catch {
    return {};
  }
}

export function ProactivePanel(props: {
  id: string;
  /** The AI request. null → nothing to build yet. */
  body: Record<string, unknown> | null;
  title: [string, string];
  question: string;
  actions?: ProactiveActions;
  /** Build again when body changes while the page is open (jobs search). Default: only when opened. */
  followData?: boolean;
  /** Not closable (e.g. a form the user opened on purpose). */
  fixed?: boolean;
}) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const ai = useAiScreen();
  const [closed, setClosed] = useState(false);
  const [ready, setReady] = useState(false);
  const key = props.body ? cacheKeyOf(props.body) : "";
  const builtFor = useRef("");

  useEffect(() => {
    const t = setTimeout(() => {
      setClosed(!props.fixed && !!readClosed()[props.id]);
      setReady(true);
    }, 0);
    return () => clearTimeout(t);
  }, [props.id, props.fixed]);

  useEffect(() => {
    if (!ready || closed || !key) return;
    if (builtFor.current && (!props.followData || builtFor.current === key)) return;
    builtFor.current = key;
    void ai.run(props.body!, props.question);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the data key changes
  }, [ready, closed, key]);

  function setClosedSaved(v: boolean) {
    const all = readClosed();
    if (v) all[props.id] = true;
    else delete all[props.id];
    localStorage.setItem(CLOSED_KEY, JSON.stringify(all));
    setClosed(v);
  }

  if (!props.body || !ready) return null;
  if (closed) {
    return (
      <button type="button" className="proactive-reopen" onClick={() => setClosedSaved(false)} data-testid={`reopen-${props.id}`}>
        <span aria-hidden>✦</span> {L(`Show: ${props.title[0]}`, `Tampilkan: ${props.title[1]}`)}
      </button>
    );
  }
  return (
    <section className="proactive" data-testid={`proactive-${props.id}`}>
      <div className="proactive-head">
        <span className="mono-label">
          <span aria-hidden>✦</span> {L(...props.title)}
        </span>
        <div className="row gap-8">
          <button type="button" className="link-btn small" disabled={ai.streaming} onClick={() => void ai.run(props.body!, props.question, { fresh: true })} data-testid={`rebuild-${props.id}`}>
            {L("Build again", "Susun ulang")}
          </button>
          {!props.fixed && (
            <button type="button" className="icon-btn" aria-label={L("Close", "Tutup")} onClick={() => setClosedSaved(true)} data-testid={`close-${props.id}`}>
              ×
            </button>
          )}
        </div>
      </div>
      <ProactiveContext.Provider value={props.actions ?? {}}>
        <AiScreenView program={ai.program} streaming={ai.streaming} error={ai.error} meta={ai.meta} testid={`screen-${props.id}`} />
      </ProactiveContext.Provider>
    </section>
  );
}
