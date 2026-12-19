"use client";

/** The PDF's props from the saved choices (design page, one-click CV screen): what is seen = what is downloaded. */
import { useMemo } from "react";

import type { CvDocumentProps, CvLabels } from "@/components/pdf/cv-document";
import { applyAiStyle, styleFromProgram } from "./ai-style";
import { paperFor } from "./cv-style";
import { useT } from "./i18n";
import { useApp } from "./store";

/** Everything the PDF needs, from the saved choices. */
export function useDocProps(versionId: string | null): CvDocumentProps | null {
  const baseCv = useApp((s) => s.cv);
  const version = useApp((s) => (versionId ? s.tailored.find((x) => x.id === versionId) : undefined));
  const cv = version?.cv ?? baseCv;
  const profile = useApp((s) => s.profile);
  const template = useApp((s) => s.template);
  const format = useApp((s) => s.format);
  const accent = useApp((s) => s.accent);
  const showPhoto = useApp((s) => s.showPhoto);
  const custom = useApp((s) => s.customs[s.template]);
  const paper = useApp((s) => paperFor(s.paper, s.format));
  const labels = useCvLabels();
  // AI Style: the saved OpenUI Lang program is read again here, so the PDF always follows the
  // reader's rules (also for a program restored from a backup)
  const aiProgram = useApp((s) => s.aiStyle?.program ?? "");
  const aiCustoms = useApp((s) => s.customs);
  const style = useMemo(() => (aiProgram ? styleFromProgram(aiProgram, { layout: template, accent }, { layout: template }) : null), [aiProgram, template, accent]);
  if (!cv) return null;
  const base: CvDocumentProps = { cv, profile, template, format, labels, accent, showPhoto: showPhoto ?? format === "id", custom, paper };
  // the style's layout keeps that layout's own Customize choices (size, spacing, side)
  return style ? applyAiStyle({ ...base, custom: aiCustoms[style.layout] }, style) : base;
}

export function useCvLabels(): CvLabels {
  const t = useT();
  return {
    summary: t("section.summary"),
    experience: t("section.experience"),
    education: t("section.education"),
    skills: t("section.skills"),
    extras: t("section.extras"),
    projects: t("section.projects"),
    activities: t("section.activities"),
    contact: t("section.contact"),
    birthDate: t("section.birthDate"),
    phone: t("section.phone"),
    email: t("section.email"),
    address: t("section.address"),
    page: t("section.page"),
  };
}
