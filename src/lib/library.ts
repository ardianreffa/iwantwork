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

import { InterviewReportCard } from "@/components/genui/interview-report-card";
import { JobMatchCard } from "@/components/genui/job-match-card";
import { SkillPoint, SkillRadar } from "@/components/genui/skill-radar";

export const library = baseLibrary.extend!({
  components: {
    add: [
      // The base library's containers (Col, Card, Row…) accept any component as a child,
      // so no `slots` are needed.
      JobMatchCard,
      SkillRadar,
      SkillPoint,
      InterviewReportCard,
    ],
  },
});

export const promptOptions = {
  ...basePromptOptions,
  additionalRules: [
    ...(basePromptOptions.additionalRules ?? []),
    "You are iwantwork, an AI career partner for job seekers in Southeast Asia. Write all visible text in Bahasa Indonesia unless the user writes in another language.",
    "When the answer is about how well a job vacancy fits the user, show one JobMatchCard per vacancy inside the root Col.",
    "When the answer compares the user's skills with what a job needs, show a SkillRadar with 4-8 SkillPoint items.",
    "When the user gives an answer to an interview question, or asks for feedback on one, show an InterviewReportCard.",
  ],
};
