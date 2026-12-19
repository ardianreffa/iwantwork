"use client";

/**
 * The one-click CV screen (home page → /result). The AI writes
 *   root = Col([result]); result = CvResult(draft, "<templateId>", "<reason>"); draft = CvDraft(...)
 * and this component draws the whole screen from it: the real PDF in the recommended template,
 * the identity the app found in the story (editable), numbers counted by code, skill chips,
 * the facts still missing, the AI's form for what the CV lacks, every sentence with the honesty
 * highlights, and the next steps. The CV is saved as the story page saves it, so Edit, Design,
 * Jobs and Interview work right away.
 */
import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import dynamic from "next/dynamic";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

import { hasFlags, HonestText, useHonestySources } from "@/components/honest-text";
import { LinksFields } from "@/components/links-fields";
import { MissingFacts, usedPart } from "@/components/missing-facts";
import { experienceYears, skillsNamedIn } from "@/lib/cv-stats";
import { buildCvFromDraft } from "@/lib/draft-cv";
import { type I18nKey, translate } from "@/lib/i18n";
import { suggestLinks } from "@/lib/links";
import { workRoles } from "@/lib/organisation";
import { pickTemplate } from "@/lib/template-pick";
import { redact } from "@/lib/pii";
import { addFact, type FactTarget, missingFacts } from "@/lib/story-facts";
import { draftSentences, type TemplateId, useApp, useDraft } from "@/lib/store";
import { useDocProps } from "@/lib/use-doc-props";

import { CvDraft, CvDraftView, useDraftData } from "./cv-draft";

const PdfPreview = dynamic(() => import("@/components/pdf/pdf-preview"), { ssr: false });

export const QUICK_TEMPLATE_IDS: TemplateId[] = ["classic", "modern", "professional", "compact", "highlight", "minimal", "swissclean", "accentgrid", "boldname", "sideprofile", "sidebar", "grid"];

/** What the /cv page gives the screen: the story (for the facts check) and the AI form panel. */
export type QuickScreen = { story: string; program: string; missingPanel?: React.ReactNode };
export const QuickContext = createContext<QuickScreen | null>(null);

export const CvResult = defineComponent({
  name: "CvResult",
  description:
    "The one-click CV screen: the CV draft and the CV template recommended for it. The app draws the whole screen (PDF preview, identity check, numbers, skills, next steps) from it. " +
    "template: one template id. reason: one short sentence (at most 14 words) why that template fits the user's field.",
  props: z.object({ draft: CvDraft.ref, template: z.string(), reason: z.string().optional() }),
  component: ({ props }) => <CvResultView raw={((props.draft as unknown as { props?: Record<string, unknown> })?.props ?? {}) as Record<string, unknown>} template={String(props.template ?? "")} reason={String(props.reason ?? "")} />,
});

function CvResultView({ raw, template, reason }: { raw: Record<string, unknown>; template: string; reason: string }) {
  const lang = useApp((s) => s.lang);
  const L = (en: string, id: string) => (lang === "en" ? en : id);
  const t = (k: I18nKey) => translate(lang, k);
  const quick = useContext(QuickContext);
  const streaming = useIsStreaming();
  const sources = useHonestySources();
  const data = useDraftData(raw);
  const used = useDraft((s) => s.used);
  const ticked = useDraft((s) => s.skills);
  const toggleSkill = useDraft((s) => s.toggleSkill);
  const presetFor = useDraft((s) => s.presetFor);
  const preset = useDraft((s) => s.preset);
  const profile = useApp((s) => s.profile);
  const setProfile = useApp((s) => s.setProfile);
  const setCv = useApp((s) => s.setCv);
  const setTemplate = useApp((s) => s.setTemplate);
  const addUserText = useApp((s) => s.addUserText);
  const chosen = useApp((s) => s.template);
  const cvLang = useApp((s) => s.cvLang ?? s.lang);
  const story = quick?.story ?? "";
  const program = quick?.program ?? "";
  const aiPick = (QUICK_TEMPLATE_IDS as string[]).includes(template) ? (template as TemplateId) : null;
  // a creative role with a portfolio link gets a creative template, with the ATS alternative in the reason
  const picked = pickTemplate({
    ai: aiPick,
    roleText: [data.headline, ...workRoles(data.experiences).map((e) => e.role)].join(" "),
    links: profile.links,
    name: (id) => translate(lang, `design.${id}` as I18nKey),
    L,
  });
  const rec = picked.id;
  const why = picked.reason ?? reason;

  // Once per AI answer: every sentence without an honesty flag is used, the skills the story
  // names are ticked, the recommended template is picked. The user can change all of it.
  useEffect(() => {
    if (streaming || !program || presetFor === program || !data.headline) return;
    const clean = draftSentences(data).filter((s) => !hasFlags(s.text, sources)).map((s) => s.key);
    preset(program, clean, skillsNamedIn(story, data.skills));
    // A language the story names but the AI left out (a native language, say) is added by code,
    // in the user's own words and the CV language. Other missing facts stay a choice (MissingFacts).
    if (story.trim()) {
      let cur = data;
      const part = usedPart(data, Object.fromEntries(clean.map((k) => [k, true])));
      for (const f of missingFacts(redact(story, profile), part, cvLang).filter((x) => x.kind === "language")) {
        const to: FactTarget = { kind: "languages" };
        const r = addFact(cur, f, to, cvLang);
        useDraft.getState().addFact(f, to, r.key);
        cur = r.data;
      }
    }
    if (rec) setTemplate(rec);
    if (story.trim()) addUserText(story);
  }, [streaming, program, presetFor, data, sources, story, rec, preset, setTemplate, addUserText, cvLang, profile]);

  // The CV is saved as it is now (like "Save to CV" on the story page), on every change.
  const cv = useMemo(() => (presetFor === program && program ? buildCvFromDraft(data, used, ticked, profile) : null), [presetFor, program, data, used, ticked, profile]);
  const cvSig = cv ? JSON.stringify({ ...cv, experiences: cv.experiences.map((e) => ({ ...e, id: "" })), education: cv.education.map((e) => ({ ...e, id: "" })), extras: cv.extras.map((x) => ({ ...x, id: "" })) }) : "";
  // Coming back to this screen later must not undo what the user changed in Edit: only changes
  // made here (ticks, added facts, the form) are saved, not the draft as it was.
  const lastSig = useRef<string | null>(useDraft.getState().presetFor === program && program ? null : "");
  useEffect(() => {
    if (!cv) return;
    if (lastSig.current === null) {
      lastSig.current = cvSig;
      return;
    }
    if (cvSig === lastSig.current) return;
    lastSig.current = cvSig;
    setCv(cv);
  }, [cv, cvSig, setCv]);

  const ready = !!cv && !streaming;
  const years = experienceYears(data);
  const flagged = draftSentences(data).filter((s) => hasFlags(s.text, sources)).length;
  const suggested = useMemo(() => suggestLinks(`${data.headline} ${data.skills.join(" ")} ${data.experiences.map((e) => e.role).join(" ")}`), [data]);
  const tplName = rec ? translate(lang, `design.${rec}` as I18nKey) : "";

  return (
    <div className="cv-result" data-testid="cv-result" data-template={rec ?? ""} data-ready={ready ? "1" : "0"}>
      <div className="cv-result-head">
        <div>
          <div className="mono-label">{L("Your CV", "CV-mu")}</div>
          <h2 className="h1" style={{ fontSize: 34, margin: "10px 0 6px" }}>
            {data.headline ? <HonestText text={data.headline} sources={sources} /> : L("Building your CV…", "Menyusun CV-mu…")}
          </h2>
          {rec && (
            <p className="small muted" data-testid="cv-result-template">
              {L("Template", "Template")}: <strong>{tplName}</strong>
              {why ? ` — ${why}` : ""}
              {chosen !== rec && ready ? ` (${L("you picked", "kamu memilih")} ${translate(lang, `design.${chosen}` as I18nKey)})` : ""}
            </p>
          )}
        </div>
      </div>

      <div className="cv-result-grid">
        <div className="stack gap-16 cv-result-side">
          <IdentityCard profile={profile} setProfile={setProfile} suggested={suggested} L={L} />

          <div className="cv-result-stats" data-testid="cv-result-stats">
            <Stat value={years.years} label={L("years of experience", "tahun pengalaman")} hint={years.since ? L(`since ${years.since}`, `sejak ${years.since}`) : undefined} testid="stat-years" />
            <Stat value={data.experiences.length} label={L("roles", "peran")} testid="stat-roles" />
            <Stat value={data.skills.filter((s) => ticked[s]).length} label={L("skills ticked", "keahlian dicentang")} hint={L(`of ${data.skills.length}`, `dari ${data.skills.length}`)} testid="stat-skills" />
          </div>

          {data.skills.length > 0 && (
            <section className="card stack gap-8" data-testid="cv-result-skills">
              <div className="h3">{t("draft.skills")}</div>
              <p className="small muted">{L("Ticked: named in your story. Untick what you do not want on the CV.", "Tercentang: disebut di ceritamu. Lepas centang yang tidak mau ditaruh di CV.")}</p>
              <div className="row gap-8 wrap">
                {data.skills.map((s) => (
                  <label key={s} className={`chip ${ticked[s] ? "on" : ""}`}>
                    <input type="checkbox" checked={!!ticked[s]} disabled={streaming} onChange={() => toggleSkill(s)} />
                    <HonestText text={s} sources={sources} />
                  </label>
                ))}
              </div>
            </section>
          )}

          {ready && <MissingFacts story={story} usedOnly />}
          {ready && quick?.missingPanel}

          {ready && (
            <details className="card" data-testid="cv-result-sentences" open={flagged > 0}>
              <summary className="h3" style={{ cursor: "pointer" }}>
                {L("Every sentence of your CV", "Semua kalimat CV-mu")}
                {flagged > 0 && (
                  <span className="badge" style={{ marginLeft: 10, background: "var(--warn-soft, #fff4dd)", color: "var(--warn-ink)" }} data-testid="flagged-count">
                    {L(`${flagged} to check`, `${flagged} perlu dicek`)}
                  </span>
                )}
              </summary>
              <div style={{ marginTop: 16 }}>
                <CvDraftView
                  raw={raw}
                  hideSkills
                  title={L("Check the sentences", "Cek kalimatnya")}
                  hint={L(
                    "All sentences without a highlight are already in your CV. A highlighted word is not in your story: confirm it or leave the sentence out.",
                    "Semua kalimat tanpa sorotan sudah masuk CV-mu. Kata yang disorot tidak ada di ceritamu: pastikan benar, atau jangan pakai kalimatnya.",
                  )}
                />
              </div>
            </details>
          )}
        </div>

        <div className="cv-result-preview">
          <ResultPreview ready={ready} L={L} />
          <Actions ready={ready} L={L} />
        </div>
      </div>
    </div>
  );
}

function Stat({ value, label, hint, testid }: { value: number; label: string; hint?: string; testid: string }) {
  // drawn like the StatTile component (big number, label, hint)
  return (
    <div className="stat-tile" data-component="StatTile" data-testid={testid} data-value={value}>
      <div className="stat-tile-num">{value}</div>
      <div className="stat-tile-label">{label}</div>
      {hint && <div className="stat-tile-hint">{hint}</div>}
    </div>
  );
}

function IdentityCard(props: {
  profile: ReturnType<typeof useApp.getState>["profile"];
  setProfile: (p: Partial<ReturnType<typeof useApp.getState>["profile"]>) => void;
  suggested: ReturnType<typeof suggestLinks>;
  L: (en: string, id: string) => string;
}) {
  const { profile, setProfile, L } = props;
  const [open, setOpen] = useState(false);
  const field = (k: "fullName" | "email" | "phone" | "city", label: string, type = "text") => (
    <div className="field" key={k}>
      <label htmlFor={`qid-${k}`}>{label}</label>
      <input id={`qid-${k}`} className="input" type={type} value={profile[k]} onChange={(e) => setProfile({ [k]: e.target.value })} data-testid={`identity-${k}`} />
    </div>
  );
  const links = Object.entries(profile.links ?? {}).filter(([, v]) => (v ?? "").trim());
  return (
    <section className="card stack gap-12" data-testid="identity-card">
      <div>
        <div className="h3">{L("We filled this in from your story, please check", "Kami mengisi ini dari ceritamu, cek ya")}</div>
        <p className="small muted">{L("Found in your browser, never sent to the AI.", "Ditemukan di browser-mu, tidak pernah dikirim ke AI.")}</p>
      </div>
      <div className="entry-fields" style={{ gap: 12 }}>
        {field("fullName", L("Full name", "Nama lengkap"))}
        {field("email", "Email", "email")}
        {field("phone", L("Phone / WhatsApp", "No. HP / WhatsApp"), "tel")}
        {field("city", L("City", "Kota"))}
      </div>
      {!open && (
        <div className="row gap-8 wrap small" style={{ alignItems: "center" }} data-testid="identity-links">
          <span className="muted">{L("Links", "Tautan")}:</span>
          {links.length ? links.map(([k, v]) => <span key={k} className="chip on" style={{ minHeight: 26 }}>{v}</span>) : <span className="muted">{L("none found", "tidak ada")}</span>}
          <button type="button" className="link-btn" onClick={() => setOpen(true)}>
            {L("Change", "Ubah")}
          </button>
        </div>
      )}
      {open && <LinksFields suggested={props.suggested} profile={profile} setProfile={setProfile} />}
    </section>
  );
}

function ResultPreview({ ready, L }: { ready: boolean; L: (en: string, id: string) => string }) {
  const doc = useDocProps(null);
  if (!ready || !doc) {
    return (
      <div className="pdf-frame row" style={{ justifyContent: "center" }} data-testid="cv-result-wait">
        <span className="muted">{L("Your CV appears here as soon as the AI is done…", "CV-mu muncul di sini begitu AI selesai…")}</span>
      </div>
    );
  }
  return <PdfPreview doc={doc} loadingLabel={L("Making the PDF…", "Membuat PDF…")} />;
}

function Actions({ ready, L }: { ready: boolean; L: (en: string, id: string) => string }) {
  const doc = useDocProps(null);
  const [busy, setBusy] = useState(false);
  async function download() {
    if (!doc) return;
    setBusy(true);
    try {
      const { makeCvPdf } = await import("@/components/pdf/pdf-preview");
      const url = URL.createObjectURL(await makeCvPdf(doc));
      const a = document.createElement("a");
      a.href = url;
      a.download = `CV-${doc.profile.fullName.trim().replace(/[^\p{L}\p{N}]+/gu, "-") || "iwantwork"}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      setBusy(false);
    }
  }
  const link = (href: string, label: string, testid: string, primary = false) => (
    <Link href={href} className={`btn ${primary ? "btn-primary" : "btn-ghost"} btn-sm`} aria-disabled={!ready} style={ready ? undefined : { pointerEvents: "none", opacity: 0.5 }} data-testid={testid}>
      {label}
    </Link>
  );
  return (
    <div className="cv-result-actions" data-testid="cv-result-actions">
      <button type="button" className="btn btn-accent btn-sm" disabled={!ready || busy || !doc} onClick={download} data-testid="action-download">
        {L("Download PDF", "Unduh PDF")}
      </button>
      {link("/edit", L("Edit", "Edit"), "action-edit")}
      {link("/design", L("Choose a design", "Pilih desain"), "action-design")}
      {link("/design#ai-style", L("AI Style", "Gaya AI"), "action-ai-style")}
      {link("/jobs", L("Find matching jobs", "Cari lowongan yang cocok"), "action-jobs", true)}
      {link("/interview", L("Practise an interview", "Latihan wawancara"), "action-interview")}
    </div>
  );
}
