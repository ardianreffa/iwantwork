/**
 * iwantwork component library.
 *
 * Entry point for `openui generate src/lib/library.ts --spec`, which writes both exports to
 * `src/generated/spec.json`. The browser renders with `library`; the server builds the system
 * prompt from the generated spec. Run `npm run generate` after changing anything here.
 */
import {
  library as baseLibrary,
  promptOptions as basePromptOptions,
} from "@openuidev/intelligent-ui-library";

import {
  ApplicationPack,
  CvVersionCompare,
  GapList,
  HonestNote,
  InterviewPrepCard,
  JobCompare,
  JobList,
  NextStep,
  NextSteps,
  PrepTopic,
  ProgressCard,
  StatTile,
} from "@/components/genui/career";
import { CvDraft, CvEducation, CvExperience, CvExtra, CvSkillGroup } from "@/components/genui/cv-draft";
import { CvResult } from "@/components/genui/cv-result";
import { FactLines } from "@/components/genui/fact-lines";
import { DictationChange, DictationReview } from "@/components/genui/dictation-review";
import { RewriteOption } from "@/components/genui/rewrite-option";
import { CaseCard, CaseFact, FollowUpCard, InterviewQuestionCard, InterviewReminder, InterviewSummary, InterviewTransition } from "@/components/genui/interview";
import { InterviewReportCard } from "@/components/genui/interview-report-card";
import { JobMatchCard } from "@/components/genui/job-match-card";
import { KeywordSuggestion, SkillGapAdvice } from "@/components/genui/keyword-help";
import {
  CheckItem,
  CvCheck,
  MissingField,
  MissingInfoForm,
  PrepBrief,
  PrepPoint,
  SearchIdea,
  SearchIdeas,
  TemplateAdvice,
  TemplatePick,
  TopMatch,
  TopMatches,
} from "@/components/genui/proactive";
import { SkillPoint, SkillRadar } from "@/components/genui/skill-radar";
import { AccentBand, FontPair, Layout, SectionStyle, Shape, StyleCard, TextStyle, FreeShape, Place } from "@/components/genui/ai-style";
import { MAX_SHAPES } from "@/lib/ai-style";

export const library = baseLibrary.extend!({
  components: {
    add: [
      // The base library's containers (Col, Card, Row…) accept any component as a child,
      // so no `slots` are needed.
      JobMatchCard,
      SkillRadar,
      SkillPoint,
      InterviewReportCard,
      // Mock interview turns and summary
      InterviewQuestionCard,
      FollowUpCard,
      CaseCard,
      CaseFact,
      InterviewTransition,
      InterviewReminder,
      InterviewSummary,
      CvDraft,
      CvResult,
      FactLines,
      CvExperience,
      CvEducation,
      CvExtra,
      CvSkillGroup,
      RewriteOption,
      KeywordSuggestion,
      SkillGapAdvice,
      // Job-seeker screens (Ask iwantwork, Today, job pages)
      JobList,
      JobCompare,
      GapList,
      ApplicationPack,
      NextSteps,
      NextStep,
      HonestNote,
      CvVersionCompare,
      InterviewPrepCard,
      PrepTopic,
      StatTile,
      ProgressCard,
      // Proactive screens (built without a question, from a page's data)
      MissingInfoForm,
      MissingField,
      CvCheck,
      CheckItem,
      TemplateAdvice,
      TemplatePick,
      TopMatches,
      TopMatch,
      SearchIdeas,
      SearchIdea,
      PrepBrief,
      PrepPoint,
      // Tidying a dictated interview answer
      DictationReview,
      DictationChange,
      // AI Style for creative CV templates (read as data for the PDF by src/lib/ai-style.ts)
      StyleCard,
      Layout,
      FontPair,
      SectionStyle,
      AccentBand,
      Shape,
      TextStyle,
      FreeShape,
      Place,
    ],
  },
});

export const promptOptions = {
  ...basePromptOptions,
  additionalRules: [
    ...(basePromptOptions.additionalRules ?? []),
    "You are iwantwork, an AI career partner for job seekers in Southeast Asia. Write all visible text in the language named on the request's 'UI language' line; without that line, use Bahasa Indonesia unless the user writes in another language.",
    "Text in [square-bracket placeholders] (for facts the user still has to fill in) is written in the UI language too, e.g. [number of customers] in English, [jumlah nasabah] in Bahasa Indonesia.",
    "When the request contains a TASK, give exactly the answer shape the TASK asks for. It overrides the general page-composition rules above: no extra titles, text, cards or buttons.",
    "When the answer is about how well a job vacancy fits the user, show one JobMatchCard per vacancy inside the root Col.",
    "When the answer compares the user's skills with what a job needs, show a SkillRadar with 4-8 SkillPoint items.",
    "When the user gives an answer to an interview question, or asks for feedback on one, show an InterviewReportCard.",
    "NEVER invent numbers, achievements, job titles, employers, dates or experience the user did not give. This applies to CV text, example answers (betterAnswer) and suggestions. Where a fact or number is needed but unknown, write a placeholder in square brackets such as [jumlah], [persentase], [nama perusahaan] or [tahun], and add one short line asking the user to fill in the placeholders. Do not add new duties, results or qualities either: if the user only said they served 40 customers a day, do not add 'with high satisfaction' or 'handled documents'; write '[hasil atau pencapaian]' instead.",
    "SCREEN COMPOSITION: you choose and arrange the screen. Combine several components in one root Col when that answers the question better (e.g. StatTile row + JobList + NextSteps, or JobCompare + HonestNote + NextSteps). Pick the layout that best fits the question; do not always use the same one. Prefer the job-seeker components over long Text or Markdown. Put StatTiles side by side in a Row.",
    "FACTS ABOUT JOBS: company, salary, location, requirements and vacancy details may ONLY come from DATA or a searchJobs tool result. Show vacancies with JobList or JobCompare using their ids; the app fills the real facts. If a fact is missing, say 'not stated' (or 'tidak disebut') and add a HonestNote(kind 'missing'). Never invent jobs, ids, companies or salaries.",
    `AI STYLE (StyleCard): build it ONLY from Layout, FontPair, SectionStyle, AccentBand and Shape (and, for the design-edit TASK, also TextStyle, FreeShape and Place); no other components inside or beside it. Layout is always a creative template, never an ATS one (classic, modern, professional, compact). At most ${MAX_SHAPES} Shape. Shapes are decoration drawn BEHIND the text and must never cover it: use tone "solid" only at the page edges (top-left, top-right, side-left, bottom) and "soft" for anything that could sit behind text (behind-name is always soft). The accent must keep text readable on white (contrast at least 4.5:1): no light or neon colours.`,
    "Scores you compute yourself (matchScore, skill levels, interview scores) are assessments, not facts about the user, and are allowed; base them only on what the user wrote.",
  ],
};
