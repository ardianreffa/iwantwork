"use client";

import type { ActionEvent } from "@openuidev/react-lang";

import { AiScreenView, componentsIn } from "@/components/ai-screen";
import type { AskPage } from "@/lib/ai-tasks";
import { newId } from "@/lib/cv";
import { useJobs } from "@/lib/job-store";
import { redact } from "@/lib/pii";
import { buildAskData, type Screen, useChains } from "@/lib/screen-chain";
import { useApp } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";

/** Every string `value` in a form state (the answer the user typed in an AI form). */
function textsIn(state: unknown, out: string[] = []): string[] {
  if (!state || typeof state !== "object") return out;
  for (const [k, v] of Object.entries(state as Record<string, unknown>)) {
    if (k === "value" && typeof v === "string" && v.trim()) out.push(v.trim());
    else if (typeof v === "string" && k.startsWith("$") && v.trim()) out.push(v.trim());
    else if (v && typeof v === "object") textsIn(v, out);
  }
  return out;
}

/**
 * Runs AI screens for one chain (`scope`): free questions (task "ask", with this page's data)
 * or fixed tasks. Buttons inside a screen call `onAction`, which asks for the next screen.
 */
export function useChainRunner(scope: string, page: AskPage, jobId?: string | null) {
  const ai = useAiScreen("", null, (jobs) => useJobs.getState().remember(jobs));
  const chain = useChains((s) => s.chains[scope]);
  const push = useChains((s) => s.push);
  const lang = useApp((s) => s.lang);

  async function run(body: Record<string, unknown>, question: string, opts?: { fresh?: boolean }) {
    const res = await ai.run(body, question, opts);
    if (res) push(scope, { id: newId(), program: res.program, meta: res.meta, components: componentsIn(res.program) });
    return res;
  }

  function ask(question: string, opts?: { fresh?: boolean }) {
    // Personal data never leaves the browser, also not inside a typed question or answer.
    const q = redact(question.trim(), useApp.getState().profile).slice(0, 1500);
    const shown = chain ? chain.list.slice(0, chain.at + 1) : [];
    const history = shown.slice(-3).map((s) => ({ q: s.meta.question.slice(0, 300), components: s.components }));
    return run({ task: "ask", lang, page, question: q, data: buildAskData(page, jobId), history }, q, opts);
  }

  function onAction(e: ActionEvent) {
    if (e.type === "open_url") {
      const url = String(e.params?.url ?? "");
      if (/^https?:\/\//.test(url)) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (e.type !== "continue_conversation") return;
    const base = String((e.params as { context?: string })?.context || e.humanFriendlyMessage || "").trim();
    const answers = textsIn(e.formState);
    if (!base && !answers.length) return;
    void ask(answers.length ? `${base}\n${lang === "en" ? "My answer" : "Jawabanku"}: ${answers.join("\n")}` : base);
  }

  return { scope, ai, chain, ask, run, onAction };
}

export type ChainRunner = ReturnType<typeof useChainRunner>;

/** The current screen of a chain with Back / Forward (from this browser, no new AI call) and Pin. */
export function ChainView({ runner, empty, onClose }: { runner: ChainRunner; empty?: React.ReactNode; onClose?: () => void }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const go = useChains((s) => s.go);
  const pin = useChains((s) => s.pin);
  const pinned = useChains((s) => s.pinned);
  const { ai, chain } = runner;
  const live = ai.streaming || !!ai.error;
  const shown: Screen | undefined = chain?.list[chain.at];
  const program = live ? ai.program : (shown?.program ?? "");
  const meta = live ? ai.meta : (shown?.meta ?? null);
  const count = chain?.list.length ?? 0;
  const at = chain?.at ?? -1;
  if (!live && !shown) return <>{empty ?? null}</>;
  const isPinned = !!shown && pinned.some((p) => p.id === shown.id);
  return (
    <div className="chain stack gap-12" data-testid={`chain-${runner.scope.split(":")[0]}`} data-position={`${at + 1}/${count}`}>
      <div className="chain-bar">
        <button type="button" className="chain-btn" disabled={live || at <= 0} onClick={() => go(runner.scope, at - 1)} data-testid="chain-back">
          ← {L("Back", "Kembali")}
        </button>
        <button type="button" className="chain-btn" disabled={live || at >= count - 1} onClick={() => go(runner.scope, at + 1)} data-testid="chain-forward">
          {L("Forward", "Maju")} →
        </button>
        <span className="chain-pos">{live ? L("new screen…", "layar baru…") : `${at + 1} / ${count}`}</span>
        <span className="grow" />
        {shown && !live && (
          <button type="button" className="chain-btn" onClick={() => pin(shown)} disabled={isPinned} data-testid="chain-pin">
            {isPinned ? L("Pinned ✓", "Disematkan ✓") : L("Pin", "Sematkan")}
          </button>
        )}
        {onClose && (
          <button type="button" className="chain-btn" onClick={onClose} aria-label={L("Close", "Tutup")}>
            ×
          </button>
        )}
      </div>
      {meta?.question && <div className="chain-question">{meta.question}</div>}
      <AiScreenView program={program} streaming={ai.streaming && live} error={live ? ai.error : null} meta={meta} onAction={runner.onAction} testid="chain-screen" />
    </div>
  );
}
