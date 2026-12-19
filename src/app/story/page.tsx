"use client";

import "@openuidev/react-ui/styles/index.css";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { AiScreenView } from "@/components/ai-screen";
import { AppShell } from "@/components/app-shell";
import { LinksFields } from "@/components/links-fields";
import { MissingFacts } from "@/components/missing-facts";
import { ProactivePanel } from "@/components/proactive-panel";
import { classifyExtra, type Cv, emptyCv, newId, type Profile } from "@/lib/cv";
import { useT } from "@/lib/i18n";
import { type Links, suggestLinks } from "@/lib/links";
import { redact, restore } from "@/lib/pii";
import { type DraftData, useApp, useDraft } from "@/lib/store";
import { slotsOf } from "@/lib/slots";
import { useAiScreen } from "@/lib/use-ai-screen";

export default function CreatePage() {
  return (
    <AppShell>
      <Create />
    </AppShell>
  );
}

function Create() {
  const t = useT();
  const router = useRouter();
  // the CV language chosen on the home page, else the app language
  const lang = useApp((s) => s.cvLang ?? s.lang);
  const profile = useApp((s) => s.profile);
  const setProfile = useApp((s) => s.setProfile);
  const story = useApp((s) => s.storyDraft);
  const setStory = useApp((s) => s.setStoryDraft);
  const savedProgram = useApp((s) => s.draftProgram);
  const setDraftProgram = useApp((s) => s.setDraftProgram);
  const hasCv = useApp((s) => !!s.cv);
  const ai = useAiScreen(savedProgram);
  const [showSent, setShowSent] = useState(false);
  // The "Save to CV" bar floats at the bottom only while the draft is on screen, so it never
  // covers "Draft again" / "See what is sent" near the top of the page.
  const areaRef = useRef<HTMLElement>(null);
  const [areaOnScreen, setAreaOnScreen] = useState(false);
  const hasArea = !!(ai.program || ai.streaming || ai.error);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAreaOnScreen(e.isIntersecting), { rootMargin: "0px 0px -35% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasArea]);

  // A1: after the draft, the AI builds a form for what the CV still lacks.
  const base = useDraft((s) => s.base);
  const setFills = useDraft((s) => s.setFills);
  const addUserText = useApp((s) => s.addUserText);
  const draftDone = !!ai.program && !ai.streaming && !ai.error && !!base;
  const slots = useMemo(() => (base ? slotsOf({ ...base, missing: [] }) : []), [base]);
  const savedCv = useApp((s) => s.cv);
  // Links that fit the job (code rule from the draft's or saved CV's title and skills).
  const suggestedLinks = useMemo(() => {
    const src = base ?? savedCv;
    return src ? suggestLinks(`${src.headline} ${src.skills.join(" ")} ${src.experiences.map((e) => e.role).join(" ")}`) : (["linkedin"] as const).slice();
  }, [base, savedCv]);
  const missingBody = useMemo(() => {
    if (!draftDone || !base) return null;
    // only the KINDS of links still empty when the draft was made (never their values)
    const own = useApp.getState().profile.links ?? {};
    const links = suggestedLinks.filter((k) => !(own[k] ?? "").trim());
    if (!slots.length && !base.missing.length && !links.length) return null;
    return { task: "missing-form", lang, data: { slots: slots.map((x) => ({ id: x.id, placeholder: x.placeholder, sentence: x.text })), missing: base.missing, links } };
  }, [draftDone, base, slots, lang, suggestedLinks]);

  const sentText = useMemo(() => redact(story, profile), [story, profile]);
  const canGenerate = profile.fullName.trim().length >= 2 && story.trim().length >= 40 && !ai.streaming;

  async function generate() {
    useDraft.getState().reset();
    const res = await ai.run({ task: "cv-draft", lang, text: sentText }, t("create.aiQuestion"));
    if (res) setDraftProgram(res.program);
  }


  return (
    <main className="page page-narrow has-bottom-bar story-page">
      <h1 className="h1" style={{ fontSize: 36 }}>
        {t("create.title")}
      </h1>
      <p className="lead">{t("create.lead")}</p>

      <section className="card stack gap-16" style={{ marginTop: 32 }}>
        <div>
          <h2 className="h3">{t("create.profile")}</h2>
          <p className="small muted">{t("create.profileNote")}</p>
        </div>
        <div className="entry-fields" style={{ gap: 12 }}>
          <ProfileField k="fullName" label={t("create.fullName")} value={profile.fullName} onChange={setProfile} />
          <ProfileField k="email" label={t("create.email")} value={profile.email} onChange={setProfile} type="email" />
          <ProfileField k="phone" label={t("create.phone")} value={profile.phone} onChange={setProfile} type="tel" />
          <ProfileField k="city" label={t("create.city")} value={profile.city} onChange={setProfile} />
          <ProfileField
            k="address"
            label={t("create.address")}
            optional={t("create.optional")}
            value={profile.address}
            onChange={setProfile}
          />
          <ProfileField
            k="birthDate"
            label={t("create.birthDate")}
            optional={t("create.optional")}
            value={profile.birthDate}
            onChange={setProfile}
          />
        </div>
        <LinksFields suggested={suggestedLinks} profile={profile} setProfile={setProfile} />
      </section>

      <section className="card stack gap-12" style={{ marginTop: 16 }}>
        <div className="field">
          <label htmlFor="story">{t("create.story")}</label>
          <p className="small muted">{t("create.storyHint")}</p>
          <textarea
            id="story"
            className="textarea"
            style={{ minHeight: 220 }}
            value={story}
            placeholder={t("create.storyPlaceholder")}
            onChange={(e) => setStory(e.target.value)}
          />
        </div>
        {!profile.fullName.trim() && <p className="small muted">{t("create.needName")}</p>}
        {profile.fullName.trim() && story.trim().length < 40 && <p className="small muted">{t("create.needStory")}</p>}
        <div className="row gap-16">
          <button type="button" className="btn btn-accent" disabled={!canGenerate} onClick={generate} data-testid="generate">
            {ai.program ? t("create.regenerate") : t("create.generate")}
          </button>
          <button type="button" className="link-btn" onClick={() => setShowSent((v) => !v)} disabled={!story.trim()}>
            {t("create.sentPreview")}
          </button>
        </div>
        {showSent && (
          <pre
            data-testid="sent-preview"
            className="card-soft small"
            style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", padding: 16 }}
          >
            {sentText}
          </pre>
        )}
      </section>

      {hasArea && (
        <section className="ai-area" style={{ marginTop: 24 }} ref={areaRef}>
          <AiScreenView program={ai.program} streaming={ai.streaming} error={ai.error} meta={ai.meta} />
        </section>
      )}

      {draftDone && (
        <div style={{ marginTop: 16 }}>
          <MissingFacts story={story} />
        </div>
      )}

      {missingBody && (
        <div style={{ marginTop: 16 }}>
          <ProactivePanel
            id="story-missing"
            body={missingBody}
            title={["What your CV still needs", "Info yang masih kurang"]}
            question={t("create.missingQuestion")}
            actions={{
              fill: {
                slots,
                apply: (values) => {
                  const own = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
                  Object.values(own).forEach((v) => addUserText(v));
                  setFills(own);
                  return Object.keys(own).length;
                },
              },
              links: { kinds: suggestedLinks, apply: (v: Links) => (setProfile({ links: { ...(useApp.getState().profile.links ?? {}), ...v } }), Object.keys(v).length) },
            }}
          />
        </div>
      )}

      {ai.program && !ai.streaming && !ai.error && (
        <ConfirmBar
          visible={areaOnScreen}
          hasCv={hasCv}
          onSaved={() => router.push("/edit")}
          story={story}
          profile={profile}
          labels={{
            title: t("create.confirmTitle"),
            confirm: t("create.confirm"),
            none: t("create.confirmNone"),
            replace: t("create.replaceWarn"),
            noSkills: t("skills.noneTicked"),
            goSkills: t("skills.goTo"),
          }}
          summary={(s, k) => t("create.confirmSummary", { s, k })}
        />
      )}
    </main>
  );
}

function ProfileField(props: {
  k: keyof Profile;
  label: string;
  value: string;
  onChange: (patch: Partial<Profile>) => void;
  optional?: string;
  type?: string;
}) {
  const id = `profile-${props.k}`;
  return (
    <div className="field">
      <label htmlFor={id}>
        {props.label} {props.optional && <span className="opt">({props.optional})</span>}
      </label>
      <input
        id={id}
        className="input"
        type={props.type ?? "text"}
        value={props.value}
        onChange={(e) => props.onChange({ [props.k]: e.target.value })}
      />
    </div>
  );
}

/** Turns the reviewed draft into the structured CV: only used sentences and ticked skills. */
function buildCvFromDraft(
  data: DraftData,
  used: Record<string, boolean>,
  skills: Record<string, boolean>,
  profile: Profile,
): Cv {
  const r = (s: string) => restore(s, profile);
  const cv = emptyCv();
  cv.headline = used.headline ? r(data.headline) : "";
  cv.summary = data.summary
    .filter((_, i) => used[`sum.${i}`])
    .map(r)
    .join(" ");
  cv.experiences = data.experiences.map((e, i) => ({
    id: newId(),
    role: r(e.role),
    organization: r(e.organization),
    period: r(e.period),
    location: r(e.location),
    bullets: e.bullets.filter((_, j) => used[`exp.${i}.b.${j}`]).map(r),
  }));
  cv.education = data.education.map((e, i) => ({
    id: newId(),
    degree: r(e.degree),
    school: r(e.school),
    period: r(e.period),
    details: e.details.filter((_, j) => used[`edu.${i}.d.${j}`]).map(r),
  }));
  cv.skills = data.skills.filter((s) => skills[s]).map(r);
  if (data.skillCats) cv.skillCats = Object.fromEntries(data.skills.filter((s) => skills[s] && data.skillCats![s]).map((s) => [r(s), data.skillCats![s]]));
  cv.extras = data.extras
    .map((x, i) => ({
      id: newId(),
      title: r(x.title),
      kind: classifyExtra(x.title),
      items: x.items.filter((_, k) => used[`ext.${i}.${k}`]).map(r),
    }))
    .filter((x) => x.items.length);
  return cv;
}

function ConfirmBar(props: {
  hasCv: boolean;
  visible: boolean;
  story: string;
  profile: Profile;
  onSaved: () => void;
  labels: { title: string; confirm: string; none: string; replace: string; noSkills: string; goSkills: string };
  summary: (s: number, k: number) => string;
}) {
  const data = useDraft((s) => s.data);
  const used = useDraft((s) => s.used);
  const skills = useDraft((s) => s.skills);
  const setCv = useApp((s) => s.setCv);
  const addUserText = useApp((s) => s.addUserText);
  const sentencesUsed = Object.values(used).filter(Boolean).length;
  const skillsTicked = Object.values(skills).filter(Boolean).length;
  const nothing = sentencesUsed + skillsTicked === 0;

  function save() {
    if (!data || nothing) return;
    // The story is the user's own words: keep it as a source for the honesty check.
    addUserText(props.story);
    setCv(buildCvFromDraft(data, used, skills, props.profile));
    props.onSaved();
  }

  return (
    <div className={`bottom-bar row gap-16 ${props.visible ? "" : "bar-hidden"}`} data-testid="confirm-bar" aria-hidden={!props.visible}>
      <div className="grow">
        <div className="h3">{props.labels.title}</div>
        <div className="small muted" data-testid="confirm-summary">
          {nothing ? props.labels.none : props.summary(sentencesUsed, skillsTicked)}
        </div>
        {props.hasCv && <div className="small" style={{ color: "var(--warn-ink)" }}>{props.labels.replace}</div>}
        {data && data.skills.length > 0 && skillsTicked === 0 && (
          <div className="row gap-8 small" style={{ color: "var(--warn-ink)", alignItems: "center" }} data-testid="bar-skills-none">
            {props.labels.noSkills}
            <button
              type="button"
              className="link-btn"
              onClick={() => document.getElementById("draft-skills")?.scrollIntoView({ block: "center", behavior: "smooth" })}
            >
              {props.labels.goSkills}
            </button>
          </div>
        )}
      </div>
      <button type="button" className="btn btn-accent" disabled={nothing || !data} onClick={save} data-testid="confirm-save">
        {props.labels.confirm}
      </button>
    </div>
  );
}
