"use client";

import { useMemo } from "react";

import { checkHonesty } from "@/lib/honesty";
import { translate } from "@/lib/i18n";
import { useTailor } from "@/lib/job-store";
import { useApp } from "@/lib/store";

/** The user's own words: what AI text is checked against. */
export function useHonestySources() {
  const userTexts = useApp((s) => s.userTexts);
  const storyDraft = useApp((s) => s.storyDraft);
  const extra = useTailor((s) => s.extra);
  return useMemo(() => [...userTexts, ...(storyDraft ? [storyDraft] : []), ...extra], [userTexts, storyDraft, extra]);
}

/** Shows AI text with words not found in the user's data highlighted yellow. */
export function HonestText({ text, sources }: { text: string; sources: string[] }) {
  const lang = useApp((s) => s.lang);
  const { spans } = checkHonesty(text, sources);
  const flagTitle = translate(lang, "honesty.flag");
  return (
    <>
      {spans.map((s, i) =>
        s.flagged ? (
          <mark key={i} className="honesty" title={flagTitle}>
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

export function hasFlags(text: string, sources: string[]) {
  return checkHonesty(text, sources).flagged.length > 0;
}
