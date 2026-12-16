// Word forms count as the user's own words: "A/B testing" is fine when the story says "A/B tests".
// Run: npx esbuild scripts/test-honesty-forms.ts --bundle --platform=node --format=esm --alias:@=./src --outfile=.test-build/thf.mjs && node .test-build/thf.mjs
import { checkHonesty } from "@/lib/honesty";

const cases: [string, string, string[]][] = [
  ["Ran A/B testing on the sign-up page.", "I ran A/B tests on our sign-up page", []],
  ["Analyzed weekly sales data.", "I did analysis of sales every week", []],
  ["Analysed customer feedback.", "I analyze customer feedback", []],
  ["Managed onboarding for new hires.", "I manage the onboarding of new hires", []],
  ["Tested the payment flow.", "testing the payment flow", []],
  ["Studied user behaviour.", "I study user behaviour", []],
  ["Stopped duplicate orders.", "I stop duplicate orders", []],
  // still flags what the user never said
  ["Increased revenue by 30% with A/B testing.", "I ran A/B tests", ["Increased revenue", "30"]],
  ["Led a team of 12 engineers.", "I worked with engineers", ["12"]],
];
let fails = 0;
for (const [ai, user, expect] of cases) {
  const { flagged } = checkHonesty(ai, [user]);
  const ok = expect.every((e) => flagged.some((f) => e.includes(f) || f.includes(e))) && (expect.length > 0 || flagged.length === 0);
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} "${ai}" vs "${user}" → flagged ${JSON.stringify(flagged)}`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
