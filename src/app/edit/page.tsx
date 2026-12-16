"use client";

import "@openuidev/react-ui/styles/index.css";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell, Toast } from "@/components/app-shell";
import { SpellLine } from "@/components/use-button";
import { useHonestySources } from "@/components/honest-text";
import { LinksFields } from "@/components/links-fields";
import { ProactivePanel } from "@/components/proactive-panel";
import { findNumberConflicts } from "@/lib/consistency";
import { type CheckKind, checkCv } from "@/lib/cv-check";
import { fillSlots, slotsOf } from "@/lib/slots";
import {
  type Cv,
  cvToPlainText,
  findPlaceholders,
  getSentence,
  newId,
  parseRefKey,
  PLACEHOLDER_RE,
  refKey,
  type ExtraKind,
  type SectionKey,
  type SentenceRef,
  splitSentences,
} from "@/lib/cv";
import { type I18nKey, useT } from "@/lib/i18n";
import { type Links, suggestLinks } from "@/lib/links";
import { redact } from "@/lib/pii";
import { useApp, useEditor } from "@/lib/store";
import { useAiScreen } from "@/lib/use-ai-screen";

const SECTION_LABEL: Record<SectionKey, I18nKey> = {
  summary: "section.summary",
  experience: "section.experience",
  education: "section.education",
  skills: "section.skills",
  projects: "section.projects",
  activities: "section.activities",
  extras: "section.extras",
};

export default function EditPage() {
  return (
    <AppShell>
      <Editor />
    </AppShell>
  );
}

function Editor() {
  const t = useT();
  const cv = useApp((s) => s.cv);
  const profile = useApp((s) => s.profile);
  const target = useEditor((s) => s.target);
  const setTarget = useEditor((s) => s.setTarget);
  const appliedAt = useEditor((s) => s.appliedAt);
  const [toast, setToast] = useState<string | null>(null);
  const lang = useApp((s) => s.lang);
  const setCv = useApp((s) => s.setCv);
  const setProfile = useApp((s) => s.setProfile);
  const addUserText = useApp((s) => s.addUserText);
  const sources = useHonestySources();
  const [showFill, setShowFill] = useState(false);

  // Link from the PDF page: /cv?focus=<sentence key>
  useEffect(() => {
    const focus = parseRefKey(new URLSearchParams(window.location.search).get("focus"));
    setTarget(focus);
    if (focus) setTimeout(() => document.querySelector(".sentence.selected")?.scrollIntoView({ block: "center" }), 100);
    return () => setTarget(null);
  }, [setTarget]);

  useEffect(() => {
    if (!appliedAt) return;
    const show = setTimeout(() => setToast(t("edit.replaced")), 0);
    const hide = setTimeout(() => setToast(null), 2200);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a rewrite is applied
  }, [appliedAt]);

  if (!cv) {
    return (
      <main className="page page-narrow stack gap-16">
        <h1 className="h2">{t("edit.title")}</h1>
        <p className="muted">{t("edit.empty")}</p>
        <Link href="/story" className="btn btn-accent" style={{ alignSelf: "flex-start" }}>
          {t("edit.toCreate")}
        </Link>
      </main>
    );
  }

  // A2: CV check. Counts by code; the AI orders them and writes advice (built when the page opens).
  const facts = checkCv(cv, sources);
  const anon = (list: string[]) => list.map((x) => redact(x, profile).slice(0, 200));
  const checkBody = {
    task: "cv-check",
    lang,
    data: { counts: facts.counts, emptySections: facts.emptySections, examples: Object.fromEntries(Object.entries(facts.examples).map(([k, v]) => [k, anon(v)])) },
  };
  const cvSlots = slotsOf(cv);
  const suggestedLinks = suggestLinks(`${cv.headline} ${cv.skills.join(" ")} ${cv.experiences.map((e) => e.role).join(" ")}`);
  const emptyLinks = suggestedLinks.filter((k) => !(profile.links?.[k] ?? "").trim());
  const fillBody = cvSlots.length || emptyLinks.length ? { task: "missing-form", lang, data: { slots: cvSlots.slice(0, 20).map((x) => ({ id: x.id, placeholder: x.placeholder, sentence: redact(x.text, profile).slice(0, 240) })), missing: [], links: emptyLinks } } : null;
  function openFix(kind: CheckKind) {
    if (kind === "placeholders") {
      setShowFill(true);
      setTimeout(() => document.querySelector('[data-testid="proactive-edit-fill"]')?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
      return;
    }
    const ref = facts.firstRef[kind];
    if (ref) {
      setTarget(ref);
      setTimeout(() => document.querySelector(".sentence.selected")?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
    } else document.querySelector(".cv-paper, [data-section]")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  const placeholders = findPlaceholders(cv, {
    headline: t("section.headline"),
    summary: t("section.summary"),
    experience: t("section.experience"),
    education: t("section.education"),
    skills: t("section.skills"),
  });

  return (
    <main className="page has-bottom-bar">
      <div className="cv-stage">
        <div style={{ marginBottom: 28 }}>
          <div className="mono-label">{t("step.edit").toLowerCase()}</div>
          <h1 className="h1" style={{ fontSize: 40, margin: "14px 0 8px" }}>
            {t("edit.title")}
          </h1>
          <p className="lead" style={{ fontSize: 16 }}>
            {t("edit.lead")}
          </p>
        </div>
        <div className="stack gap-16">
          <ProactivePanel
            id="edit-check"
            body={checkBody}
            title={["CV check", "Cek CV"]}
            question={t("edit.checkQuestion")}
            actions={{ check: { counts: facts.counts, health: facts.health, open: openFix } }}
          />
          {showFill && fillBody && (
            <ProactivePanel
              id="edit-fill"
              fixed
              body={fillBody}
              title={["Fill the blanks", "Isi bagian kosong"]}
              question={t("create.missingQuestion")}
              actions={{
                fill: {
                  slots: cvSlots,
                  apply: (values) => {
                    const own = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
                    Object.values(own).forEach((v) => addUserText(v));
                    const { result, filled } = fillSlots(cv, own);
                    setCv(result);
                    return filled;
                  },
                },
                links: { kinds: emptyLinks, apply: (v: Links) => (setProfile({ links: { ...(profile.links ?? {}), ...v } }), Object.keys(v).length) },
              }}
            />
          )}
          {findNumberConflicts(cv).map((c, i) => (
            <div key={i} className="notice notice-warn small" data-testid="number-conflict">
              {t("consistency.warn", { a: c.summary, b: c.body })}
            </div>
          ))}
          {cv.skills.length === 0 && (
            <div className="notice notice-warn row gap-12" style={{ alignItems: "center" }} data-testid="edit-skills-none">
              <span className="grow">{t("skills.noneEdit")}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const el = document.querySelector('[data-section="skills"]');
                  el?.scrollIntoView({ block: "center", behavior: "smooth" });
                  (el?.querySelector("input") as HTMLInputElement | null)?.focus({ preventScroll: true });
                }}
              >
                {t("skills.goTo")}
              </button>
            </div>
          )}
          {placeholders.length > 0 && (
            <div className="notice notice-warn" data-testid="placeholder-count">
              {t("edit.placeholdersLeft", { n: placeholders.length })}
            </div>
          )}
          <CvDocument cv={cv} name={profile.fullName} target={target} onSelect={setTarget} />
          <section className="card" style={{ padding: 24 }} data-testid="edit-links">
            <LinksFields suggested={suggestedLinks} profile={profile} setProfile={setProfile} />
          </section>
        </div>
      </div>

      {/* Side drawer: only there while a sentence is selected. */}
      <aside className={`drawer ${target ? "open" : ""}`} aria-hidden={!target} data-testid="side-drawer">
        {target && (
          <>
            <button type="button" className="icon-btn drawer-close" aria-label={t("common.close")} onClick={() => setTarget(null)}>
              ×
            </button>
            <SidePanel cv={cv} target={target} onDone={() => setTarget(null)} />
          </>
        )}
      </aside>

      <Link href="/design" className="btn btn-primary btn-lg floating-cta" data-testid="to-design">
        {t("edit.toDesign")} →
      </Link>
      <Toast text={toast} />
    </main>
  );
}

/* ------------------------------ left: the CV ------------------------------ */

function CvDocument(props: {
  cv: Cv;
  name: string;
  target: SentenceRef | null;
  onSelect: (r: SentenceRef) => void;
}) {
  const { cv, target, onSelect } = props;
  const t = useT();
  const updateCv = useApp((s) => s.updateCv);
  const selectedKey = target ? refKey(target) : null;

  const move = (key: SectionKey, dir: -1 | 1) =>
    updateCv((c) => {
      const order = [...c.order];
      const i = order.indexOf(key);
      const j = i + dir;
      if (j < 0 || j >= order.length) return c;
      [order[i], order[j]] = [order[j], order[i]];
      return { ...c, order };
    });

  const row = (ref: SentenceRef, text: string) => (
    <SentenceRow key={refKey(ref)} text={text} selected={selectedKey === refKey(ref)} onClick={() => onSelect(ref)} />
  );

  const addAndSelect = (fn: (c: Cv) => Cv, ref: SentenceRef) => {
    updateCv(fn);
    onSelect(ref);
  };

  const sections: Record<SectionKey, React.ReactNode> = {
    summary: (
      <>
        {splitSentences(cv.summary).map((s, i) => row({ kind: "summary", i }, s))}
        <button
          type="button"
          className="link-btn"
          style={{ margin: "4px 12px" }}
          onClick={() =>
            addAndSelect((c) => ({ ...c, summary: [c.summary.trim(), `${t("edit.newSentence")}.`].filter(Boolean).join(" ") }), {
              kind: "summary",
              i: splitSentences(cv.summary).length,
            })
          }
        >
          {t("edit.addBullet")}
        </button>
      </>
    ),
    experience: (
      <>
        {cv.experiences.map((e) => (
          <div key={e.id} className="entry">
            <div className="entry-fields">
              <EntryInput label={t("edit.role")} value={e.role} onChange={(v) => updateCv((c) => patchExp(c, e.id, { role: v }))} />
              <EntryInput
                label={t("edit.organization")}
                value={e.organization}
                onChange={(v) => updateCv((c) => patchExp(c, e.id, { organization: v }))}
              />
              <EntryInput label={t("edit.period")} value={e.period} onChange={(v) => updateCv((c) => patchExp(c, e.id, { period: v }))} />
              <EntryInput
                label={t("edit.location")}
                value={e.location}
                onChange={(v) => updateCv((c) => patchExp(c, e.id, { location: v }))}
              />
            </div>
            {e.bullets.map((b, i) => row({ kind: "bullet", id: e.id, i }, b))}
            <div className="row gap-16" style={{ margin: "4px 12px" }}>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  addAndSelect((c) => patchExp(c, e.id, { bullets: [...e.bullets, t("edit.newSentence")] }), {
                    kind: "bullet",
                    id: e.id,
                    i: e.bullets.length,
                  })
                }
              >
                {t("edit.addBullet")}
              </button>
              <button
                type="button"
                className="link-btn"
                style={{ color: "var(--danger)" }}
                onClick={() => updateCv((c) => ({ ...c, experiences: c.experiences.filter((x) => x.id !== e.id) }))}
              >
                {t("edit.removeEntry")}
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ marginTop: 12 }}
          onClick={() =>
            updateCv((c) => ({
              ...c,
              experiences: [...c.experiences, { id: newId(), role: "", organization: "", period: "", location: "", bullets: [] }],
            }))
          }
        >
          {t("edit.addExperience")}
        </button>
      </>
    ),
    education: (
      <>
        {cv.education.map((e) => (
          <div key={e.id} className="entry">
            <div className="entry-fields">
              <EntryInput label={t("edit.degree")} value={e.degree} onChange={(v) => updateCv((c) => patchEdu(c, e.id, { degree: v }))} />
              <EntryInput label={t("edit.school")} value={e.school} onChange={(v) => updateCv((c) => patchEdu(c, e.id, { school: v }))} />
              <EntryInput label={t("edit.period")} value={e.period} onChange={(v) => updateCv((c) => patchEdu(c, e.id, { period: v }))} />
            </div>
            {e.details.map((d, i) => row({ kind: "edu", id: e.id, i }, d))}
            <div className="row gap-16" style={{ margin: "4px 12px" }}>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  addAndSelect((c) => patchEdu(c, e.id, { details: [...e.details, t("edit.newSentence")] }), {
                    kind: "edu",
                    id: e.id,
                    i: e.details.length,
                  })
                }
              >
                {t("edit.addBullet")}
              </button>
              <button
                type="button"
                className="link-btn"
                style={{ color: "var(--danger)" }}
                onClick={() => updateCv((c) => ({ ...c, education: c.education.filter((x) => x.id !== e.id) }))}
              >
                {t("edit.removeEntry")}
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ marginTop: 12 }}
          onClick={() =>
            updateCv((c) => ({ ...c, education: [...c.education, { id: newId(), degree: "", school: "", period: "", details: [] }] }))
          }
        >
          {t("edit.addEducation")}
        </button>
      </>
    ),
    skills: <SkillsEditor skills={cv.skills} cats={cv.skillCats ?? {}} onChange={(skills, skillCats) => updateCv((c) => ({ ...c, skills, skillCats }))} />,
    projects: <ExtraLists cv={cv} kind="projects" row={row} onAdd={addAndSelect} />,
    activities: <ExtraLists cv={cv} kind="activities" row={row} onAdd={addAndSelect} />,
    extras: <ExtraLists cv={cv} kind="other" row={row} onAdd={addAndSelect} />,
  };

  return (
    <div className="card" style={{ padding: 32 }}>
      <div style={{ marginBottom: 24, padding: "0 12px" }}>
        <div className="h2" style={{ marginBottom: 0 }}>
          {props.name || "—"}
        </div>
      </div>
      <div className="small mono" style={{ color: "var(--faint)", padding: "0 12px", textTransform: "lowercase" }}>
        {t("section.headline")}
      </div>
      {row({ kind: "headline" }, cv.headline)}

      {cv.order.map((key, idx) => (
        <section key={key} style={{ marginTop: 28 }} data-section={key}>
          <div className="section-head" style={{ padding: "0 0 0 12px" }}>
            <h2 className="h3" style={{ textTransform: "uppercase", letterSpacing: "0.04em", fontSize: 13 }}>
              {t(SECTION_LABEL[key])}
            </h2>
            <div className="row gap-4">
              <button type="button" className="icon-btn" aria-label={t("edit.moveUp")} title={t("edit.moveUp")} disabled={idx === 0} onClick={() => move(key, -1)}>
                ↑
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={t("edit.moveDown")}
                title={t("edit.moveDown")}
                disabled={idx === cv.order.length - 1}
                onClick={() => move(key, 1)}
              >
                ↓
              </button>
            </div>
          </div>
          {sections[key]}
        </section>
      ))}
    </div>
  );
}

/** Lists of one kind (projects, activities, other): editable title and items. */
function ExtraLists(props: {
  cv: Cv;
  kind: ExtraKind;
  row: (ref: SentenceRef, text: string) => React.ReactNode;
  onAdd: (fn: (c: Cv) => Cv, ref: SentenceRef) => void;
}) {
  const { cv, kind, row, onAdd } = props;
  const t = useT();
  const updateCv = useApp((s) => s.updateCv);
  const lists = cv.extras.filter((x) => (x.kind ?? "other") === kind);
  const defaultTitle = kind === "projects" ? t("section.projects") : kind === "activities" ? t("section.activities") : t("section.extras");

  const addItem = (listId: string | null) => {
    if (listId) {
      const list = cv.extras.find((x) => x.id === listId)!;
      onAdd(
        (c) => ({ ...c, extras: c.extras.map((x) => (x.id === listId ? { ...x, items: [...x.items, t("edit.newSentence")] } : x)) }),
        { kind: "extra", id: listId, i: list.items.length },
      );
    } else {
      const id = newId();
      onAdd((c) => ({ ...c, extras: [...c.extras, { id, title: defaultTitle, kind, items: [t("edit.newSentence")] }] }), {
        kind: "extra",
        id,
        i: 0,
      });
    }
  };

  return (
    <>
      {lists.map((x) => (
        <div key={x.id} className="entry">
          {(lists.length > 1 || kind === "other") && (
            <div className="entry-fields" style={{ gridTemplateColumns: "1fr" }}>
              <EntryInput
                label={defaultTitle}
                value={x.title}
                onChange={(v) => updateCv((c) => ({ ...c, extras: c.extras.map((y) => (y.id === x.id ? { ...y, title: v } : y)) }))}
              />
            </div>
          )}
          {x.items.map((it, i) => row({ kind: "extra", id: x.id, i }, it))}
          <button type="button" className="link-btn" style={{ margin: "4px 12px" }} onClick={() => addItem(x.id)}>
            {t("edit.addItem")}
          </button>
        </div>
      ))}
      {lists.length === 0 && (
        <button type="button" className="link-btn" style={{ margin: "4px 12px" }} onClick={() => addItem(null)}>
          {t("edit.addItem")}
        </button>
      )}
    </>
  );
}

const patchExp = (c: Cv, id: string, patch: Partial<Cv["experiences"][number]>): Cv => ({
  ...c,
  experiences: c.experiences.map((e) => (e.id === id ? { ...e, ...patch } : e)),
});
const patchEdu = (c: Cv, id: string, patch: Partial<Cv["education"][number]>): Cv => ({
  ...c,
  education: c.education.map((e) => (e.id === id ? { ...e, ...patch } : e)),
});

/** A sentence; [placeholders] are marked so they are easy to spot. */
function SentenceRow({ text, selected, onClick }: { text: string; selected: boolean; onClick: () => void }) {
  const parts = (text || "").split(/(\[[^\]\n]{1,60}\])/);
  return (
    <div
      role="button"
      tabIndex={0}
      className={`sentence clickable ${selected ? "selected" : ""}`}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onClick())}
    >
      <span className="sentence-text">
        {text ? (
          parts.map((p, i) =>
            /^\[.*\]$/.test(p) ? (
              <mark key={i} className="honesty">
                {p}
              </mark>
            ) : (
              <span key={i}>{p}</span>
            ),
          )
        ) : (
          <span className="muted">—</span>
        )}
      </span>
    </div>
  );
}

function EntryInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <input className="input" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />;
}

function SkillsEditor({ skills, cats, onChange }: { skills: string[]; cats: Record<string, string>; onChange: (s: string[], c: Record<string, string>) => void }) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [cat, setCat] = useState("");
  const none = t("edit.skillCatNone");
  // categories in the order they first appear; skills without one last
  const names = [...new Set(skills.map((s) => cats[s]?.trim()).filter(Boolean))] as string[];
  const grouped = names.length > 0;
  const groups = grouped ? [...names.map((n) => ({ name: n, items: skills.filter((s) => cats[s]?.trim() === n) })), { name: "", items: skills.filter((s) => !cats[s]?.trim()) }].filter((g) => g.items.length) : [{ name: "", items: skills }];
  const without = (c: Record<string, string>, s: string) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== s));
  const add = () => {
    const v = draft.trim();
    if (v && !skills.includes(v)) onChange([...skills, v], cat.trim() ? { ...cats, [v]: cat.trim() } : cats);
    setDraft("");
  };
  const rename = (from: string, to: string) => onChange(skills, Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v === from ? to : v])));
  const move = (s: string, to: string) => onChange(skills, to ? { ...cats, [s]: to } : without(cats, s));
  return (
    <div className="stack gap-12" style={{ padding: "0 12px" }} data-testid="skills-editor">
      {skills.length > 8 && <p className="small muted">{t("edit.skillCatHint")}</p>}
      {groups.map((g) => (
        <div key={g.name || "_none"} className="stack gap-8" data-skill-group={g.name}>
          {grouped &&
            (g.name ? (
              <input
                className="input"
                style={{ maxWidth: 260, fontWeight: 600 }}
                defaultValue={g.name}
                aria-label={t("edit.skillCat")}
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== g.name && rename(g.name, e.target.value.trim())}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                data-testid="skill-cat-name"
              />
            ) : (
              <span className="small muted">{none}</span>
            ))}
          <div className="row gap-8 wrap">
            {g.items.map((s) => (
              <span key={s} className="chip on" data-skill={s}>
                {s}
                {grouped && (
                  <select
                    aria-label={`${t("edit.skillCat")}: ${s}`}
                    value={cats[s]?.trim() ?? ""}
                    onChange={(e) => move(s, e.target.value)}
                    style={{ border: 0, background: "transparent", fontSize: 12, maxWidth: 110 }}
                  >
                    {names.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                    <option value="">{none}</option>
                  </select>
                )}
                <button
                  type="button"
                  aria-label={`${t("common.delete")} ${s}`}
                  onClick={() => onChange(skills.filter((x) => x !== s), without(cats, s))}
                  style={{ border: 0, background: "none", cursor: "pointer" }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
      <div className="row gap-8 wrap">
        <input className="input" style={{ maxWidth: 220 }} value={draft} placeholder={t("edit.addSkill")} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <input
          className="input"
          style={{ maxWidth: 200 }}
          value={cat}
          list="skill-cats"
          placeholder={t("edit.skillCatPlaceholder")}
          onChange={(e) => setCat(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          data-testid="skill-cat-new"
        />
        <datalist id="skill-cats">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={!draft.trim()}>
          {t("common.add")}
        </button>
      </div>
    </div>
  );
}

/* ----------------------- right: edit one sentence ----------------------- */

function SidePanel({ cv, target, onDone }: { cv: Cv; target: SentenceRef | null; onDone: () => void }) {
  const t = useT();
  if (!target) {
    return (
      <div className="card-soft">
        <p className="muted">{t("edit.selectHint")}</p>
      </div>
    );
  }
  const sentence = getSentence(cv, target);
  if (sentence === undefined) {
    return (
      <div className="card-soft">
        <p className="muted">{t("edit.selectHint")}</p>
      </div>
    );
  }
  // Re-mount per sentence so the text box and AI options start fresh.
  return <SentenceEditor key={refKey(target)} cv={cv} target={target} sentence={sentence} onDone={onDone} />;
}

function SentenceEditor({ cv, target, sentence, onDone }: { cv: Cv; target: SentenceRef; sentence: string; onDone: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const profile = useApp((s) => s.profile);
  const replaceSentence = useApp((s) => s.replaceSentence);
  const addUserText = useApp((s) => s.addUserText);
  const [text, setText] = useState(sentence);
  const ai = useAiScreen();
  const hasPlaceholder = new RegExp(PLACEHOLDER_RE.source).test(text);

  function save() {
    if (text.trim() === sentence) return;
    // Text the user typed is their own data: it becomes a source for the honesty check.
    addUserText(text.trim());
    replaceSentence(target, text.trim());
  }

  return (
    <div className="stack gap-16" data-testid="sentence-editor">
      <div className="card stack gap-12">
        <div className="small mono" style={{ color: "var(--faint)", textTransform: "lowercase" }}>
          {t("edit.manual")}
        </div>
        <textarea className="textarea" style={{ minHeight: 110 }} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("edit.selected")} />
        {hasPlaceholder && <div className="small flag-note">{t("honesty.placeholder")}</div>}
        <SpellLine text={text} onFix={(fixed) => setText(fixed)} />
        <div className="row gap-8">
          <button type="button" className="btn btn-sm" disabled={!text.trim() || text.trim() === sentence} onClick={save}>
            {t("common.save")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => {
              replaceSentence(target, null);
              onDone();
            }}
          >
            {t("edit.removeSentence")}
          </button>
        </div>
      </div>

      <div className="card stack gap-12">
        <div className="row gap-8" style={{ justifyContent: "space-between" }}>
          <div className="small mono" style={{ color: "var(--faint)", textTransform: "lowercase" }}>
            {t("edit.askAi")}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-accent"
            disabled={ai.streaming || !sentence.trim()}
            onClick={() =>
              ai.run(
                {
                  task: "cv-rewrite",
                  lang,
                  sentence: redact(sentence, profile),
                  context: redact(cvToPlainText(cv), profile),
                },
                t("edit.aiQuestion"),
              )
            }
          >
            {t("edit.askAi")}
          </button>
        </div>
        <p className="small muted">{t("edit.aiHint")}</p>
        <AiScreenView program={ai.program} streaming={ai.streaming} error={ai.error} meta={ai.meta} />
      </div>
    </div>
  );
}
