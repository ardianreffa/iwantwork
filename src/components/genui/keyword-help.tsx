"use client";

import { defineComponent, useIsStreaming } from "@openuidev/react-lang";
import { useState } from "react";
import { z } from "zod";

import { HonestText, useHonestySources } from "@/components/honest-text";
import { SpellLine, UseButton } from "@/components/use-button";
import { translate } from "@/lib/i18n";
import { useTailor } from "@/lib/job-store";
import { useApp } from "@/lib/store";

export const KeywordSuggestion = defineComponent({
  name: "KeywordSuggestion",
  description:
    "One suggested CV addition that uses a job keyword, based ONLY on facts in the user's CV. " +
    "kind: 'bullet' (evidence is a job: add to the experience number experienceIndex, 0-based), 'activity' (evidence is an organisation, committee, event, volunteering or project: add to the Organisational Experience section), 'summary' (add to the summary) or 'skill' (add the keyword to the skills list; text = the keyword). " +
    "text: the full sentence (or the keyword for 'skill'). evidence: the few words of the CV it rests on.",
  props: z.object({
    keyword: z.string(),
    kind: z.enum(["bullet", "activity", "summary", "skill"]),
    text: z.string(),
    evidence: z.string().optional(),
    experienceIndex: z.number().optional(),
  }),
  component: ({ props }) => <SuggestionView {...props} text={String(props.text ?? "")} />,
});

export const SkillGapAdvice = defineComponent({
  name: "SkillGapAdvice",
  description:
    "Honest advice when the user's CV shows NO evidence of a keyword: says it is not in the CV yet and how to learn or practise it. Never claims the skill.",
  props: z.object({
    keyword: z.string(),
    advice: z.string(),
    steps: z.array(z.string()).optional(),
  }),
  component: ({ props }) => (
    <div className="card stack gap-8" style={{ padding: 16 }} data-testid="skill-gap">
      <span className="badge badge-gray" style={{ width: "fit-content" }}>
        {props.keyword}
      </span>
      <p style={{ fontSize: 15, lineHeight: 1.55 }}>{props.advice}</p>
      {Array.isArray(props.steps) && props.steps.length > 0 && (
        <ul className="privacy-list" style={{ margin: 0 }}>
          {props.steps.map((s, i) => (
            <li key={i} className="small">
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  ),
});

function SuggestionView(props: { keyword: string; kind: "bullet" | "activity" | "summary" | "skill"; text: string; evidence?: string; experienceIndex?: number }) {
  const lang = useApp((s) => s.lang);
  const sources = useHonestySources();
  const streaming = useIsStreaming();
  const add = useTailor((s) => s.add);
  const cv = useTailor((s) => s.cv);
  const [used, setUsed] = useState(false);
  const exp = props.kind === "bullet" ? cv?.experiences[props.experienceIndex ?? 0] : undefined;
  const where =
    props.kind === "skill"
      ? translate(lang, "section.skills")
      : props.kind === "summary"
        ? translate(lang, "section.summary")
        : props.kind === "activity"
          ? translate(lang, "section.activities")
        : exp
          ? `${translate(lang, "section.experience")}: ${exp.role}`
          : translate(lang, "section.experience");

  return (
    <div className="card stack gap-8" style={{ padding: 16 }} data-testid="keyword-suggestion">
      <div className="row gap-8" style={{ justifyContent: "space-between" }}>
        <span className="mono small muted">→ {where}</span>
        <UseButton
          text={props.text}
          on={used}
          disabled={streaming || !props.text.trim() || used}
          onUse={() => {
            add(props.kind, props.text.trim(), props.experienceIndex, translate(lang, "section.activities"));
            setUsed(true);
          }}
        />
      </div>
      <div style={{ fontSize: 15, lineHeight: 1.55 }}>
        <HonestText text={props.text} sources={sources} />
        <SpellLine text={props.text} />
      </div>
      {props.evidence && (
        <div className="small muted">
          {translate(lang, "jobs.evidence")}: “{props.evidence}”
        </div>
      )}
    </div>
  );
}
