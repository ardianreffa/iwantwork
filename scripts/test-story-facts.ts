// Facts of the story that must reach the CV (code only). Run: npm run test:story-facts
import { normalizeDraft } from "@/components/genui/cv-draft";
import { createParser } from "@openuidev/lang-core";
import { mockFor } from "@/lib/ai-mock";
import spec from "@/generated/spec.json";
import { dedupeLanguages, isLanguageName, splitLanguages, type Cv } from "@/lib/cv";
import { EMPTY_PROFILE } from "@/lib/cv";
import { redact } from "@/lib/pii";
import { SAMPLE_STORY } from "@/lib/sample-story";
import type { DraftData } from "@/lib/store";
import { addFact, draftText, missingFacts, numbersIn, storyFacts, targetOf } from "@/lib/story-facts";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const keys = (s: string) => numbersIn(s).map((n) => n.key).join(" ");

// numbers: one value, many spellings
check(keys("Rp150 juta") === keys("IDR 150 million") && keys("Rp 150.000.000") === keys("Rp150 juta"), `money: ${keys("Rp150 juta")} = ${keys("IDR 150 million")} = ${keys("Rp 150.000.000")}`);
check(keys("IPK 3,75") === keys("GPA 3.75") && keys("IELTS 7.0") === keys("IELTS 7"), `decimals: ${keys("IPK 3,75")} ${keys("IELTS 7.0")}`);
check(keys("naik 30 persen") === keys("up 30%"), "30 persen = 30%");
check(keys("2015 – 2019, Jan 2023") === "", "years are not facts");
check(keys("Google Analytics 4") === "", "small plain numbers are not facts");

const prof = { ...EMPTY_PROFILE, fullName: "Bima Aditya Pratama", email: "bima.pratama@example.com", phone: "0812-0000-0001" };
const want = ["25%", "150", "30%", "45%", "12", "3[.,]75", "3[.,]89", "560", "7[.,]0"];
for (const lang of ["id", "en"] as const) {
  const story = redact(SAMPLE_STORY[lang], prof);
  const facts = storyFacts(story, lang);
  const labels = facts.map((f) => f.label).join(" | ");
  for (const w of want) check(new RegExp(w).test(labels), `[${lang}] fact found: ${w}`);
  check(!/\b28\b/.test(labels), `[${lang}] the age is not a CV fact`);
  check(facts.some((f) => f.kind === "language" && f.item === (lang === "en" ? "Indonesian (native)" : "Bahasa Indonesia (bahasa ibu)")), `[${lang}] mother tongue: ${facts.filter((f) => f.kind === "language").map((f) => f.item)}`);
  check(facts.some((f) => f.kind === "activity" && /^(Kepala Divisi Humas|Head of Public Relations)/.test(f.item ?? "")), `[${lang}] student role: ${facts.find((f) => f.kind === "activity")?.item}`);

  // the mock draft drops 45%, the mother tongue and the student role on purpose
  process.env.AI_MOCK = "ok";
  const plan = mockFor({ task: "cv-draft", lang, text: story })({} as never) as { program: string };
  const root = createParser(spec.schema as never, spec.root).parse(plan.program).root as unknown as { props: { children: { props: Record<string, unknown> }[] } };
  const d0 = normalizeDraft(root.props.children[0].props) as DraftData;
  const miss = missingFacts(story, d0, lang);
  check(miss.length === 3, `[${lang}] mock draft misses 3 facts: ${miss.map((f) => f.label).join(" | ")}`);
  const t45 = miss.find((f) => /45/.test(f.label));
  check(!!t45 && JSON.stringify(targetOf(t45, story, d0)) === '{"kind":"experience","index":0}', `[${lang}] 45% goes to Senior Growth Marketer`);
  check(!!t45 && t45.label === "45%" && !/30%/.test(t45.clause), `[${lang}] only the lost part is offered: "${t45?.clause}"`);
  let d = d0;
  for (const f of miss) d = addFact(d, f, targetOf(f, story, d), lang).data;
  check(missingFacts(story, d, lang).length === 0, `[${lang}] after "Add all" nothing is missing`);
  const text = draftText(d);
  for (const w of want) check(new RegExp(w).test(text), `[${lang}] in the CV: ${w}`);
  const langs = d.extras.find((x) => /^(Languages|Bahasa)$/.test(x.title))!.items;
  check(langs.length === 2 && langs.every(isLanguageName), `[${lang}] languages: ${langs.join(" ; ")}`);

  // a draft that lost everything the tester saw
  const bad: DraftData = { ...d0, experiences: d0.experiences.map((e, i) => ({ ...e, bullets: i === 0 ? [e.bullets[0].replace(/30%/, "")] : i === 1 ? ["[result of retention analysis]"] : [] })), education: d0.education.map((e) => ({ ...e, details: [] })), extras: [{ title: "Languages", items: ["English"] }] };
  const mb = missingFacts(story, bad, lang);
  const placed = mb.map((f) => `${f.label}→${JSON.stringify(targetOf(f, story, bad))}`);
  check(mb.length === 8, `[${lang}] tester's draft: ${mb.length} missing: ${placed.join(" | ")}`);
  check(placed.some((p) => /25%.*"index":2/.test(p)) && placed.some((p) => /12→.*"index":1/.test(p)) && placed.some((p) => /3[.,]89.*"education","index":1/.test(p)), `[${lang}] each fact goes to the right job or study`);
  let db = bad;
  for (const f of mb) db = addFact(db, f, targetOf(f, story, db), lang).data;
  check(missingFacts(story, db, lang).length === 0, `[${lang}] tester's draft fixed by "Add all"`);
}

// languages: Bahasa Indonesia is never lost when an English CV is made
for (const s of ["Bahasa Indonesia (bahasa ibu)", "Bahasa Indonesia (penutur asli)", "English (TOEFL ITP 560)", "Indonesian (native)"]) check(isLanguageName(s), `language: "${s}"`);
check(dedupeLanguages(["Indonesian (native)", "Bahasa Indonesia"]).length === 1, "Indonesian = Bahasa Indonesia (one entry)");
const cv = { headline: "", summary: "Marketer.", experiences: [], education: [], skills: ["SEO", "Indonesian (native)"], extras: [{ id: "l", title: "Languages", items: ["English (fluent)"], kind: "other" }], order: [] } as unknown as Cv;
const sp = splitLanguages(cv);
check(sp.extras[0].items.join(",") === "English (fluent),Indonesian (native)", `split keeps Indonesian: ${sp.extras[0].items}`);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
