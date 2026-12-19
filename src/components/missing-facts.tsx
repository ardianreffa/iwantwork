"use client";

/**
 * "Facts from your story that are not in the CV yet": after the AI's draft, code (no AI) checks
 * every number, language and organisation role of the story against the draft. Each missing one
 * is shown with the user's own words and the section it belongs to; "Add" puts it there.
 */
import { useMemo, useState } from "react";

import { redact } from "@/lib/pii";
import { useApp, useDraft } from "@/lib/store";
import {
  addFact,
  type FactTarget,
  missingFacts,
  type StoryFact,
  targetOf,
} from "@/lib/story-facts";

const keyOf = (t: FactTarget) =>
  "index" in t ? `${t.kind}:${t.index}` : t.kind;

export function MissingFacts({ story }: { story: string }) {
  const lang = useApp((s) => s.lang);
  const cvLang = useApp((s) => s.cvLang ?? s.lang);
  const profile = useApp((s) => s.profile);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const data = useDraft((s) => s.data);
  const add = useDraft((s) => s.addFact);
  // the facts come from the story without personal data (a phone number is not a CV fact)
  const clean = useMemo(() => redact(story, profile), [story, profile]);
  const missing = useMemo(
    () => (data ? missingFacts(clean, data, cvLang) : []),
    [clean, data, cvLang],
  );
  const [choice, setChoice] = useState<Record<string, string>>({});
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
      label: L("Activities", "Kegiatan"),
      t: { kind: "activities" },
    },
    {
      key: "summary",
      label: L("Summary", "Ringkasan"),
      t: { kind: "summary" },
    },
  ];
  const doAdd = (f: StoryFact) => {
    const t =
      targets.find(
        (x) => x.key === (choice[f.id] ?? keyOf(targetOf(f, clean, data))),
      )?.t ?? targetOf(f, clean, data);
    add(f, t, addFact(data, f, t, cvLang).key);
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
                onClick={() => doAdd(f)}
                data-testid="fact-add"
              >
                {L("Add", "Tambahkan")}
              </button>
            </li>
          );
        })}
      </ul>
      {missing.length > 1 && (
        <button
          type="button"
          className="link-btn small"
          style={{ alignSelf: "flex-start" }}
          data-testid="facts-add-all"
          onClick={() => {
            let d = data;
            for (const f of missing) {
              const t =
                targets.find(
                  (x) =>
                    x.key === (choice[f.id] ?? keyOf(targetOf(f, clean, d))),
                )?.t ?? targetOf(f, clean, d);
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
