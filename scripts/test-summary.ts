// Summary rules and number honesty, in code (no AI): years of experience counted from the dates,
// number words (one–twenty, satu–dua puluh) checked like digits, the summary one 2–3 sentence
// profile paragraph. Run: npm run test:summary
import { experienceYears } from "@/lib/cv-stats";
import { checkHonesty } from "@/lib/honesty";
import { EXAMPLES } from "@/lib/sample-story";
import type { DraftData } from "@/lib/store";
import { fixExperienceYears, numberWordValue, shapeSummary } from "@/lib/summary";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const draft = (over: Partial<DraftData>): DraftData => ({
  headline: "Senior Product Designer",
  summary: [],
  experiences: [
    { role: "Senior Product Designer", organization: "Kedai Pay", period: "Jun 2022 - present", location: "", bullets: [] },
    { role: "UI/UX Designer", organization: "Rimba Studio", period: "Jul 2020 - May 2022", location: "", bullets: [] },
  ],
  education: [{ degree: "Bachelor of Design", school: "Multimedia University", period: "2016 - 2020", details: [] }],
  skills: [],
  missing: [],
  extras: [],
  ...over,
});
const aisyah = draft({});
const Y = experienceYears(aisyah).years;
check(Y >= 6, `Aisyah: ${Y} years counted from Jul 2020 (the StatTile number)`);

// number words
for (const [w, n] of [["one", 1], ["four", 4], ["Twelve", 12], ["twenty", 20], ["satu", 1], ["empat", 4], ["dua belas", 12], ["sembilan belas", 19], ["dua puluh", 20], ["sepuluh", 10], ["sebelas", 11]] as const) check(numberWordValue(w) === n, `"${w}" = ${n}`);
check(numberWordValue("table") === null && numberWordValue("belas") === null, "other words are not numbers");

// years of experience: replaced by the counted number
const cases: [string, string][] = [
  ["UX/UI designer with more than four years of experience in product design.", `UX/UI designer with ${Y} years of experience in product design.`],
  ["Designer with 5+ years of hands-on experience.", `Designer with ${Y} years of hands-on experience.`],
  ["Over five years' experience in design.", `${Y} years' experience in design.`],
  ["A designer with nearly 4 years of professional experience.", `A designer with ${Y} years of professional experience.`],
  ["Desainer dengan lebih dari empat tahun pengalaman di desain produk.", `Desainer dengan ${Y} tahun pengalaman di desain produk.`],
  ["Backend Engineer with N years of experience building services.", `Backend Engineer with ${Y} years of experience building services.`],
  ["Desainer dengan N tahun pengalaman.", `Desainer dengan ${Y} tahun pengalaman.`],
  ["Desainer berpengalaman selama lima tahun.", `Desainer berpengalaman ${Y} tahun.`],
  ["Strong portfolio, experience of over 4 years.", `Strong portfolio, experience of ${Y} years.`],
  ["Raised completed payments by 18% in two years.", "Raised completed payments by 18% in two years."],
  ["Cut hand-off time from five days to two.", "Cut hand-off time from five days to two."],
];
for (const [a, b] of cases) check(fixExperienceYears(a, Y) === b, `years: "${a.slice(0, 50)}…" → "${fixExperienceYears(a, Y).slice(0, 60)}"`);
check(fixExperienceYears("Designer with four years of experience.", 0).includes("four"), "no dates → nothing is invented");

// honesty: number words are numbers
const story = EXAMPLES.find((e) => e.id === "aisyah")!.story;
const flags = (text: string, sources = [story]) => checkHonesty(text, sources).flagged;
check(flags("Cut the design hand-off time from five days to two.").length === 0, "five/two in the story (as words) are fine");
check(flags("Cut the design hand-off time from 5 days to 2.").length === 0, "5/2 match 'five'/'two' in the story");
check(flags("Ran 30 user interviews.").length === 0, "30 is in the story as digits");
check(flags("Designed seven mobile apps for clients.").includes("seven"), "'seven' is not in the story → flagged");
check(flags("Built a design system used by four product teams.").length === 0, "'four' is in the story → fine");
check(!flags("Designer with more than four years of experience.").includes("four"), "four is in the story (the summary rule then makes it the counted number)");
check(flags("Desainer dengan lebih dari delapan tahun pengalaman.", [story]).includes("delapan"), "Indonesian number word not in the story → flagged");
check(flags("Mengelola dua belas klien.", ["I managed 12 clients."]).length === 0, "'dua belas' = 12 in the story");
check(flags("Mengelola dua belas klien.", ["I managed 14 clients."]).length > 0, "'dua belas' ≠ 14 → flagged");
check(flags("One of the teams grew fast.", ["one of the teams grew fast"]).length === 0 && !flags("One of the teams grew fast.", ["one of the teams grew fast"]).includes("One"), "'One of' is not a count");
check(flags("Worked for one year at the company.", ["I worked there."]).includes("one"), "'one year' is a count → flagged when not in the text");
check(checkHonesty("Over 9 years of experience", [story, "1 years 2 years 3 years 4 years 5 years 6 years"]).flagged.includes("9"), "a number above the counted years is flagged");
check(checkHonesty("Over six years of experience", [story, "1 years 2 years 3 years 4 years 5 years 6 years"]).flagged.length === 0, "'six' ≤ counted years (6) is fine");

// the summary: one paragraph, 2-3 sentences, a profile first, years counted by code
const sum = (summary: string[], d = aisyah) => shapeSummary({ ...d, summary }, "en").summary;
let s = sum(["Built REST APIs serving 2 million requests per day.\n- Cut response time by 40% with Redis caching."]);
check(s.length >= 2 && s.length <= 3 && /experience/.test(s[0]) && s[0].includes(`${Y} years`), `two achievement points → a profile sentence + them (${s.length}): ${s[0]}`);
check(s.slice(1).every((x) => !/^[-•*]/.test(x)), "bullet markers removed");
s = sum(["• Redesigned checkout and raised payments by 18%", "• Built a design system with 120 components", "• Ran 30 user interviews", "• Designed 12 mobile apps"]);
check(s.length === 3 && /experience/.test(s[0]), `four points → at most 3 sentences with a profile first (${s.length})`);
s = sum(["UX/UI designer with more than four years of experience. Raised payments by 18%. Built a 120-component design system."]);
check(s.length === 3 && s[0] === `UX/UI designer with ${Y} years of experience.`, `a real profile stays, years corrected: ${s[0]}`);
s = shapeSummary(draft({ summary: ["Desainer berpengalaman lebih dari empat tahun. Menaikkan pembayaran 18%."] }), "id").summary;
check(s[0] === `Desainer berpengalaman ${Y} tahun.`, `Indonesian: ${s[0]}`);
const fresh = draft({ experiences: [{ role: "Audit Intern", organization: "KAP", period: "Feb 2024 - May 2024", location: "", bullets: [] }], headline: "Accounting Graduate", education: [{ degree: "Bachelor of Accounting", school: "Universitas Gadjah Mada", period: "2020 - 2024", details: [] }] });
s = shapeSummary({ ...fresh, summary: ["Helped audit 6 clients. Prepared 12 working papers."] }, "en").summary;
check(s[0] === "Accounting Graduate with a Bachelor of Accounting from Universitas Gadjah Mada." && s.length === 3, `fresh graduate: a profile from the degree (${s[0]})`);
// the AI's profile sentence is flagged (so not in the CV until confirmed): the code-made one goes first, its twin is dropped
s = shapeSummary({ ...aisyah, summary: [`Product designer with 4 years of experience building flows nobody wrote.`, "Skilled in Figma and research.", "Raised payments by 18%."] }, "en", (x) => !/nobody/.test(x)).summary;
check(s.length === 3 && s[0] === `Senior Product Designer with ${Y} years of experience.` && !s.some((x) => /nobody/.test(x)), `flagged profile sentence replaced by the code-made one: ${s.join(" | ")}`);
check(JSON.stringify(shapeSummary(aisyah, "en")) === JSON.stringify(aisyah), "no summary → unchanged");

// ---- round: a one-sentence summary is completed from facts of the story (at least 2 clean sentences)
{
  const bima = draft({ headline: "Senior Growth Marketer", skills: ["Google Ads", "SEO", "A/B testing", "Looker Studio", "Excel"], education: [{ degree: "Master of Management", school: "Universitas Indonesia", period: "", details: [] }] });
  let t = shapeSummary({ ...bima, summary: ["Senior Growth Marketer with 7 years of experience."] }, "en").summary;
  check(t.length === 2 && t[1] === "Key skills: Google Ads, SEO, A/B testing, Looker Studio." , `one AI sentence → completed with the main skills: ${t.join(" | ")}`);
  t = shapeSummary({ ...bima, summary: ["Senior Growth Marketer dengan pengalaman 7 tahun."] }, "id").summary;
  check(t.length === 2 && /^Keahlian utama: Google Ads/.test(t[1]), `Indonesian: ${t.join(" | ")}`);
  // the AI's other sentences are flagged by the honesty check: they are kept for review, the facts complete the CV part
  const flagged = (x: string) => !/\b(synergy|visionary)\b/.test(x);
  t = shapeSummary({ ...bima, summary: ["Senior Growth Marketer with 7 years of experience.", "A visionary of synergy.", "Also visionary."] }, "en", flagged).summary;
  check(t.length === 3 && t.filter(flagged).length === 2 && t[0].includes("Senior Growth Marketer") && t[1] === "Key skills: Google Ads, SEO, A/B testing, Looker Studio.", `flagged sentences do not leave a 1-sentence CV: ${t.join(" | ")}`);
  // no skills: the degree
  t = shapeSummary({ ...bima, skills: ["Excel"], summary: ["Senior Growth Marketer with 7 years of experience."] }, "en").summary;
  check(t.length === 2 && t[1] === "Holds a Master of Management from Universitas Indonesia.", `no skills → the degree: ${t[1]}`);
  // two clean sentences already: untouched
  const two = [`Senior Growth Marketer with ${Y} years of experience.`, "Cut CAC by 30%."];
  check(JSON.stringify(shapeSummary({ ...bima, summary: two }, "en").summary) === JSON.stringify(two), "two clean sentences are left as they are");
  // harmless words are not flags: "Holds", "pertumbuhan" / "growth"
  const src = ["Saya Senior Growth Marketer, lulusan Master of Management. GPA 3,89."];
  check(checkHonesty("Holds a Master of Management with a GPA of 3.89.", src).flagged.length === 0, "'Holds a Master of Management…' is not flagged");
  check(checkHonesty("Berpengalaman di pertumbuhan.", ["Growth Marketer di PT Kilat"]).flagged.length === 0, "'pertumbuhan' is the story's 'growth'");
  check(checkHonesty("Holds a PhD in physics.", src).flagged.length > 0, "…but a degree the story does not have is still flagged");
}

console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
