"use client";

/**
 * "Facts from your story that are not in the CV yet": after the AI's draft, code (no AI) checks
 * every number, language and organisation role of the story against the draft. Each missing one
 * is shown with the user's own words and the section it belongs to; "Add" puts it there.
 */
import { useMemo, useState } from "react";

import { factLinesOf } from "@/components/genui/fact-lines";
import { detectLang } from "@/lib/cv-lang";
import { redact } from "@/lib/pii";
import { type DraftData, useApp, useDraft } from "@/lib/store";
import {
  addFact,
  type FactTarget,
  missingFacts,
  type StoryFact,
  targetOf,
} from "@/lib/story-facts";
import { useAiScreen } from "@/lib/use-ai-screen";

const keyOf = (t: FactTarget) =>
  "index" in t ? `${t.kind}:${t.index}` : t.kind;

/** Only the sentences in use (one-click CV: the CV is what is used, a sentence waiting for its
 *  honesty check is not in it yet). */
export function usedPart(d: DraftData, used: Record<string, boolean>): DraftData {
  return {
    ...d,
    headline: used.headline ? d.headline : "",
    summary: d.summary.filter((_, i) => used[`sum.${i}`]),
    experiences: d.experiences.map((e, i) => ({ ...e, bullets: e.bullets.filter((_, j) => used[`exp.${i}.b.${j}`]) })),
    education: d.education.map((e, i) => ({ ...e, details: e.details.filter((_, j) => used[`edu.${i}.d.${j}`]) })),
    extras: d.extras.map((x, i) => ({ ...x, items: x.items.filter((_, k) => used[`ext.${i}.${k}`]) })),
  };
}

export function MissingFacts({ story, usedOnly }: { story: string; usedOnly?: boolean }) {
  const lang = useApp((s) => s.lang);
  const cvLang = useApp((s) => s.cvLang ?? s.lang);
  const profile = useApp((s) => s.profile);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const data = useDraft((s) => s.data);
  const add = useDraft((s) => s.addFact);
  // the facts come from the story without personal data (a phone number is not a CV fact)
  const clean = useMemo(() => redact(story, profile), [story, profile]);
  const used = useDraft((s) => s.used);
  const missing = useMemo(() => (data ? missingFacts(clean, usedOnly ? usedPart(data, used) : data, cvLang) : []), [clean, data, cvLang, usedOnly, used]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  // a story in another language than the CV: the user's words are translated first (numbers
  // and names kept, checked by the honesty check), so the CV stays in one language
  const storyLang = useMemo(() => detectLang(clean), [clean]);
  const ai = useAiScreen();
  const [busy, setBusy] = useState(false);
  const [trFailed, setTrFailed] = useState(false);
  const needsTr = (f: StoryFact) => !!storyLang && storyLang !== cvLang && (f.kind === "activity" || (f.kind === "number" && !f.item));
  const inCvLang = async (fs: StoryFact[]): Promise<StoryFact[]> => {
    const todo = fs.filter(needsTr);
    if (!todo.length) return fs;
    setBusy(true);
    const r = await ai.run({ task: "fact-translate", lang: cvLang, lines: todo.map((f) => f.item ?? f.clause) }, L("Translate facts", "Terjemahkan fakta"));
    setBusy(false);
    const lines = r ? factLinesOf(r.program) : null;
    if (!lines || lines.length !== todo.length) {
      setTrFailed(true);
      return fs;
    }
    setTrFailed(false);
    return fs.map((f) => {
      const i = todo.indexOf(f);
      return i < 0 ? f : { ...f, clause: lines[i], item: f.item ? lines[i].replace(/\.$/, "") : undefined };
    });
  };
  if (!data || !missing.length) return null;

  const targets: { key: string; label: string; t: FactTarget }[] = [
    ...data.experiences.map((e, i) => ({
      key: `experience:${i}`,
      label: [e.role, e.organization].filter(Boolean).join(" · "),
      t: { kind: "experience" as const, index: i },
    })),
    ...data.education.map((e, i) => ({
      key: `education:${i}`,
      label: [e.degree, e.school].filter(Boolean).join(" · "),
      t: { kind: "education" as const, index: i },
    })),
    {
      key: "languages",
      label: L("Languages", "Bahasa"),
      t: { kind: "languages" },
    },
    {
      key: "activities",
      label: L("Organisational Experience", "Pengalaman Organisasi"),
      t: { kind: "activities" },
    },
    {
      key: "summary",
      label: L("Summary", "Ringkasan"),
      t: { kind: "summary" },
    },
  ];
  const doAdd = async (f0: StoryFact) => {
    const t =
      targets.find(
        (x) => x.key === (choice[f0.id] ?? keyOf(targetOf(f0, clean, data))),
      )?.t ?? targetOf(f0, clean, data);
    const [f] = await inCvLang([f0]);
    add(f, t, addFact(useDraft.getState().data ?? data, f, t, cvLang).key);
  };

  return (
    <section
      className="card stack gap-12"
      data-testid="missing-facts"
      data-count={missing.length}
      style={{ borderColor: "var(--warn-line, #f1d3a6)" }}
    >
      <div>
        <div className="h3">
          {L(
            "Facts from your story that are not in the CV yet",
            "Fakta dari ceritamu yang belum masuk CV",
          )}
        </div>
        <p className="small muted">
          {L(
            "The app compared your story with the draft (no AI). Add each one where it belongs; it is added in your own words, and you can edit it later.",
            "Aplikasi membandingkan ceritamu dengan draf (tanpa AI). Tambahkan masing-masing ke bagian yang tepat; teksnya memakai kata-katamu sendiri dan bisa diubah nanti.",
          )}
        </p>
      </div>
      <ul className="stack gap-8" style={{ listStyle: "none" }}>
        {missing.map((f) => {
          const def = keyOf(targetOf(f, clean, data));
          return (
            <li
              key={f.id}
              className="card-soft row gap-12 wrap"
              style={{ padding: 12, alignItems: "center" }}
              data-fact={f.id}
            >
              <div className="grow stack gap-4" style={{ minWidth: 220 }}>
                <span
                  className="small"
                  style={{ fontWeight: 600 }}
                  data-fact-label
                >
                  {f.kind === "language" ? f.item : f.label}
                </span>
                {f.kind !== "language" && (
                  <span className="small muted" style={{ lineHeight: 1.4 }}>
                    “{f.clause.replace(/[.\s]+$/, "")}”
                  </span>
                )}
              </div>
              <select
                className="input"
                style={{ width: "auto", maxWidth: 260 }}
                value={choice[f.id] ?? def}
                onChange={(e) =>
                  setChoice((c) => ({ ...c, [f.id]: e.target.value }))
                }
                aria-label={L("Add to", "Tambahkan ke")}
                data-testid="fact-target"
              >
                {targets.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={() => void doAdd(f)}
                disabled={busy}
                data-testid="fact-add"
              >
                {L("Add", "Tambahkan")}
              </button>
            </li>
          );
        })}
      </ul>
      {busy && (
        <p className="small muted" data-testid="facts-translating">
          {L(`Translating into ${cvLang === "en" ? "English" : "Indonesian"} so the CV stays in one language…`, `Menerjemahkan ke ${cvLang === "en" ? "bahasa Inggris" : "bahasa Indonesia"} supaya CV tetap satu bahasa…`)}
        </p>
      )}
      {trFailed && !busy && (
        <p className="small" style={{ color: "var(--warn-ink, #8a5a00)" }} data-testid="facts-translate-failed">
          {L("The translation did not work, so the fact was added in your own words. You can rewrite it in the editor.", "Terjemahan gagal, jadi fakta ditambahkan dengan kata-katamu sendiri. Kamu bisa menulis ulang di editor.")}
        </p>
      )}
      {missing.length > 1 && (
        <button
          type="button"
          className="link-btn small"
          style={{ alignSelf: "flex-start" }}
          data-testid="facts-add-all"
          disabled={busy}
          onClick={async () => {
            const tr = await inCvLang(missing);
            let d = useDraft.getState().data ?? data;
            for (const [n, f0] of missing.entries()) {
              const f = tr[n];
              const t =
                targets.find(
                  (x) =>
                    x.key === (choice[f0.id] ?? keyOf(targetOf(f0, clean, d))),
                )?.t ?? targetOf(f0, clean, d);
              const r = addFact(d, f, t, cvLang);
              add(f, t, r.key);
              d = r.data;
            }
          }}
        >
          {L(
            `Add all ${missing.length} where suggested`,
            `Tambahkan semua (${missing.length}) sesuai saran`,
          )}
        </button>
      )}
    </section>
  );
}
