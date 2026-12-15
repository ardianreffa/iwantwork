// Quick check: next steps that need a CV are dropped when there is none (npx esbuild … see package.json "thumbs" for the pattern).
import { stepsForUser } from "@/lib/next-steps";
const L = (en: string) => en;
const steps = [
  { label: "Finish the blanks in my CV", href: "/edit" },
  { label: "Tailor my CV to a job", prompt: "Tailor my CV for the best saved job" },
  { label: "Practice an interview", href: "/interview" },
  { label: "Prepare application for top match", prompt: "Write an application pack for the best job" },
  { label: "Compare my saved jobs", prompt: "Compare my saved jobs" },
  { label: "Look at vacancies", href: "/jobs" },
  { label: "Tips for a first job hunt", prompt: "What should I know before my first job hunt?" },
];
const none = stepsForUser(steps, false, L).map((s) => s.label);
const has = stepsForUser(steps, true, L).map((s) => s.label);
console.log("no CV :", none);
console.log("has CV:", has.length);
const ok = none[0] === "Write my CV from my story" && none.length === 3 && has.length === 7;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
