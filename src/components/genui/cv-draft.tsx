"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useEffect } from "react";
import { z } from "zod";

import { hasFlags, HonestText, useHonestySources } from "@/components/honest-text";
import { SpellLine, UseButton } from "@/components/use-button";
import { splitSentences } from "@/lib/cv";
import { type I18nKey, translate } from "@/lib/i18n";
import { fillSlots } from "@/lib/slots";
import { localizeDraft } from "@/lib/cv-lang";
import { orgToExtras } from "@/lib/organisation";
import { shapeSummary } from "@/lib/summary";
import { addFact } from "@/lib/story-facts";
import { type DraftData, draftSentences, useApp, useDraft } from "@/lib/store";

/* ---------------- definitions the AI writes ---------------- */

export const CvExperience = defineComponent({
  name: "CvExperience",
  description:
    "One job, internship or organisation role inside CvDraft. period like '2021 - 2023' or [periode] if unknown. bullets: 1-5 duty/result sentences.",
  props: z.object({
    role: z.string(),
    organization: z.string(),
    period: z.string(),
    bullets: z.array(z.string()),
    location: z.string().optional(),
  }),
  component: () => null, // drawn by CvDraft
});

export const CvEducation = defineComponent({
  name: "CvEducation",
  description: "One education entry inside CvDraft. details: optional short lines (GPA, thesis, honours) only if the user gave them.",
  props: z.object({
    degree: z.string(),
    school: z.string(),
    period: z.string(),
    details: z.array(z.string()).optional(),
  }),
  component: () => null,
});

export const CvExtra = defineComponent({
  name: "CvExtra",
  description: "Another CV list section inside CvDraft, e.g. title 'Sertifikasi' / 'Certifications', 'Proyek', 'Bahasa', 'Organisasi'.",
  props: z.object({ title: z.string(), items: z.array(z.string()) }),
  component: () => null,
});

export const CvSkillGroup = defineComponent({
  name: "CvSkillGroup",
  description: "A category of skills inside CvDraft.skillGroups, e.g. name 'Iklan digital' / 'Digital ads', skills ['Meta Ads', 'Google Ads']. Use the same skill names as in skills.",
  props: z.object({ name: z.string(), skills: z.array(z.string()) }),
  component: () => null,
});

export const CvDraft = defineComponent({
  name: "CvDraft",
  description:
    "A CV draft for the user to review. The app shows each sentence with a 'Use' button and the skills as unticked checkboxes. " +
    "headline: short target role. summary: 2-3 sentences. skills: short skill names. missingInfo: what the user's text lacks. " +
    "Never put personal data or tokens like [NAMA] in it.",
  props: z.object({
    headline: z.string(),
    summary: z.string(),
    experiences: z.array(CvExperience.ref),
    education: z.array(CvEducation.ref),
    skills: z.array(z.string()),
    missingInfo: z.array(z.string()),
    extras: z.array(CvExtra.ref).optional(),
    skillGroups: z.array(CvSkillGroup.ref).optional(),
  }),
  component: ({ props }) => <CvDraftView raw={props as unknown as Record<string, unknown>} />,
});

/* ---------------- normalising what the model streamed ---------------- */

type Obj = Record<string, unknown>;
const propsOf = (node: unknown): Obj => {
  const n = node as Obj | null;
  return ((n?.props as Obj) ?? n ?? {}) as Obj;
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const list = (v: unknown) => (Array.isArray(v) ? v : []);

/** CvSkillGroup list → skill → category name. */
function catsOf(v: unknown): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const g of list(v).map(propsOf)) for (const s of strs(g.skills)) if (str(g.name)) out[s] = str(g.name);
  return Object.keys(out).length ? out : undefined;
}

export function normalizeDraft(p: Obj): DraftData {
  return {
    headline: str(p.headline),
    summary: splitSentences(str(p.summary)),
    experiences: list(p.experiences)
      .map(propsOf)
      .map((e) => ({
        role: str(e.role),
        organization: str(e.organization),
        period: str(e.period),
        location: str(e.location),
        bullets: strs(e.bullets),
      }))
      .filter((e) => e.role || e.organization),
    education: list(p.education)
      .map(propsOf)
      .map((e) => ({ degree: str(e.degree), school: str(e.school), period: str(e.period), details: strs(e.details) }))
      .filter((e) => e.degree || e.school),
    skills: [...new Set(strs(p.skills))],
    skillCats: catsOf(p.skillGroups),
    missing: strs(p.missingInfo),
    extras: list(p.extras)
      .map(propsOf)
      .map((x) => ({ title: str(x.title), items: strs(x.items) }))
      .filter((x) => x.title && x.items.length),
  };
}

/* ---------------- the review screen ---------------- */

/** The draft the user sees: the AI's draft, its [blanks] filled from the form, plus the facts
 *  the user added from their story. Kept in the draft store (Save, Edit, the one-click CV). */
/** The home city put as the place of every job (the AI fills it in when the story does not say
 *  where a job was) adds nothing: the city is in the contact line already. */
export function homeCityOff(d: DraftData, city: string): DraftData {
  const c = city.trim().toLowerCase();
  if (!c || !d.experiences.length || !d.experiences.every((e) => e.location.trim().toLowerCase() === c)) return d;
  return { ...d, experiences: d.experiences.map((e) => ({ ...e, location: "" })) };
}

export function useDraftData(raw: Obj): DraftData {
  const setData = useDraft((s) => s.setData);
  const fills = useDraft((s) => s.fills);
  const adds = useDraft((s) => s.adds);
  const lang0 = useApp((s) => s.cvLang ?? s.lang);
  const home = useApp((s) => s.profile.city);
  const sources = useHonestySources();
  const base = homeCityOff(normalizeDraft(raw), home);
  // facts from the story the user added (see MissingFacts), in the order they were added
  // and everything in the CV language (titles, skill categories, languages, months: lib/cv-lang)
  const data = localizeDraft(adds.reduce((d, a) => addFact(d, a.fact, a.to, lang0).data, shapeSummary(orgToExtras(fillSlots(base, fills).result, lang0), lang0, (s) => !hasFlags(s, sources))), lang0);
  const signature = JSON.stringify(data);
  const baseSignature = JSON.stringify(base);
  useEffect(() => {
    setData(JSON.parse(signature), JSON.parse(baseSignature));
  }, [signature, baseSignature, setData]);
  return data;
}

export function CvDraftView({ raw, hideSkills, title, hint }: { raw: Obj; hideSkills?: boolean; title?: string; hint?: string }) {
  const lang = useApp((s) => s.lang);
  const t = (k: I18nKey) => translate(lang, k);
  const sources = useHonestySources();
  const streaming = useIsStreaming();
  const used = useDraft((s) => s.used);
  const ticked = useDraft((s) => s.skills);
  const toggleUsed = useDraft((s) => s.toggleUsed);
  const markUsed = useDraft((s) => s.markUsed);
  const toggleSkill = useDraft((s) => s.toggleSkill);

  // The user's answers in the "missing info" form fill the [blanks] (code only, see lib/slots).
  const data = useDraftData(raw);

  const clean = draftSentences(data).filter((s) => !hasFlags(s.text, sources));

  const sentence = (k: string, text: string) => (
    <DraftSentence
      key={k}
      text={text}
      on={!!used[k]}
      onToggle={() => toggleUsed(k)}
      sources={sources}
      disabled={streaming}
    />
  );

  return (
    <div className="stack gap-24" data-testid="cv-draft">
      <div className="row gap-12" style={{ justifyContent: "space-between" }}>
        <div>
          <div className="h2" style={{ marginBottom: 2 }}>
            {title ?? t("draft.title")}
          </div>
          <div className="small muted">{hint ?? t("draft.pickHint")}</div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={streaming || clean.length === 0}
          onClick={() => markUsed(clean.map((s) => s.key))}
        >
          {t("draft.useAllClean")} ({clean.length})
        </button>
      </div>

      {draftSentences(data).some((x) => hasFlags(x.text, sources)) && (
        <div className="notice notice-warn small">
          <mark className="honesty">{t("honesty.flag")}</mark> {t("honesty.note")}
        </div>
      )}

      {data.headline && (
        <Block title={t("draft.headline")}>
          {sentence("headline", data.headline)}
        </Block>
      )}

      {data.summary.length > 0 && (
        <Block title={t("draft.summary")}>
          {data.summary.map((s, i) => 
            sentence(`sum.${i}`, s),
          )}
        </Block>
      )}

      {data.experiences.length > 0 && (
        <Block title={t("draft.experience")}>
          {data.experiences.map((e, i) => (
            <div key={i} className="stack gap-4" style={{ marginBottom: 12 }}>
              <div className="h3" style={{ padding: "0 12px" }}>
                <HonestText text={[e.role, e.organization].filter(Boolean).join(" · ")} sources={sources} />
                <span className="muted small" style={{ fontWeight: 400 }}>
                  {"  "}
                  <HonestText text={[e.period, e.location].filter(Boolean).join(" · ")} sources={sources} />
                </span>
              </div>
              {e.bullets.map((b, j) => 
                sentence(`exp.${i}.b.${j}`, b),
              )}
            </div>
          ))}
        </Block>
      )}

      {data.education.length > 0 && (
        <Block title={t("draft.education")}>
          {data.education.map((e, i) => (
            <div key={i} className="stack gap-4" style={{ marginBottom: 12 }}>
              <div className="h3" style={{ padding: "0 12px" }}>
                <HonestText text={[e.degree, e.school].filter(Boolean).join(" · ")} sources={sources} />
                <span className="muted small" style={{ fontWeight: 400 }}>
                  {"  "}
                  <HonestText text={e.period} sources={sources} />
                </span>
              </div>
              {e.details.map((d, j) => 
                sentence(`edu.${i}.d.${j}`, d),
              )}
            </div>
          ))}
        </Block>
      )}

      {data.extras.map((x, i) => (
        <Block key={i} title={x.title}>
          {x.items.map((it, k) => 
            sentence(`ext.${i}.${k}`, it),
          )}
        </Block>
      ))}

      {data.skills.length > 0 && !hideSkills && (
        <Block title={t("draft.skills")}>
          {!streaming && !data.skills.some((s) => ticked[s]) && (
            <div className="notice notice-warn small" style={{ margin: "0 12px" }} data-testid="skills-none">
              {t("skills.noneTicked")}
            </div>
          )}
          <div className="row gap-8 wrap" style={{ padding: "0 12px" }} id="draft-skills">
            {data.skills.map((s) => (
              <label key={s} className={`chip ${ticked[s] ? "on" : ""}`}>
                <input type="checkbox" checked={!!ticked[s]} disabled={streaming} onChange={() => toggleSkill(s)} />
                <HonestText text={s} sources={sources} />
              </label>
            ))}
          </div>
        </Block>
      )}

      {/* What is still missing is asked in the AI's MissingInfoForm below the draft (story page). */}
    </div>
  );
}

function DraftSentence(props: {
  text: string;
  on: boolean;
  onToggle: () => void;
  sources: string[];
  disabled: boolean;
}) {
  const { text, on, onToggle, sources, disabled } = props;
  return (
    <div className={`sentence ${on ? "used" : ""}`}>
      <div className="sentence-text">
        <HonestText text={text} sources={sources} />
        <SpellLine text={text} />
      </div>
      <UseButton text={text} on={on} disabled={disabled} onUse={onToggle} onUnuse={onToggle} />
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="stack gap-4">
      <div className="small mono" style={{ textTransform: "lowercase", color: "var(--faint)", padding: "0 12px" }}>
        {title}
      </div>
      {children}
    </section>
  );
}
