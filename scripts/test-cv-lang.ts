// The CV speaks one language (the CV language), whatever the story's language. Run: npm run test:cv-lang
import fs from "node:fs";
import { createParser } from "@openuidev/lang-core";
import { homeCityOff, normalizeDraft } from "@/components/genui/cv-draft";
import spec from "@/generated/spec.json";
import { detectLang, localizeDraft, localizeLanguageItem, localizePeriod } from "@/lib/cv-lang";
import { draftSentences, type DraftData } from "@/lib/store";
import { countedFacts } from "@/lib/cv-stats";
import { checkHonesty } from "@/lib/honesty";
import { SAMPLE_STORY } from "@/lib/sample-story";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
check(detectLang(SAMPLE_STORY.id) === "id" && detectLang(SAMPLE_STORY.en) === "en", "story language detected");
check(detectLang("Menurunkan CAC 30% lewat uji A/B.") === "id" && detectLang("Cut CAC by 30% through A/B tests.") === "en" && detectLang("GPA 3.75") === null, "sentence language detected (short = unknown)");
check(localizeLanguageItem("Bahasa Inggris (aktif, TOEFL ITP 560)", "en") === "English (fluent, TOEFL ITP 560)", "Bahasa Inggris (aktif…) → English (fluent…)");
check(localizeLanguageItem("Indonesian (native)", "id") === "Bahasa Indonesia (bahasa ibu)", "Indonesian (native) → Bahasa Indonesia (bahasa ibu)");
check(localizeLanguageItem("Inggris (aktif)", "en") === "English (fluent)" && localizeLanguageItem("English", "id") === "Bahasa Inggris", "bare names");
check(localizePeriod("Jan 2021 – Des 2022", "en") === "Jan 2021 – Dec 2022" && localizePeriod("Jan 2023 – sekarang", "en") === "Jan 2023 – present", "periods → English");
check(localizePeriod("Aug 2019 – present", "id") === "Agu 2019 – sekarang" && localizePeriod("May 2020 - Oct 2021", "id") === "Mei 2020 - Okt 2021", "periods → Indonesian");

const idTerms = /\b(Sertifikasi|Bahasa|Kegiatan|Organisasi|Proyek|Iklan digital|Analitik|Alat kerja|Konten|sekarang|Des|Agu|Okt|Mei|aktif|bahasa ibu)\b/;
const enTerms = /\b(Certifications|Languages|Activities|Organizations|Projects|Digital advertising|Analytics|Tools|Content|present|Dec|Aug|Oct|May|fluent|native)\b/;
const meta = (d: DraftData) => [...d.extras.flatMap((x) => [x.title, ...(/^(languages|bahasa)$/i.test(x.title) ? x.items : [])]), ...Object.values(d.skillCats ?? {}), ...d.experiences.map((e) => e.period)].join(" | ");
// a real AI answer: English story, Indonesian CV (the bug the tester found)
const prog = fs.readFileSync("scripts/fixtures/real-quick-story-en-cv-id.txt", "utf8");
const root = createParser(spec.schema as never, spec.root).parse(prog).root as unknown as { props: { children: { props: { draft: { props: Record<string, unknown> } } }[] } };
const raw = normalizeDraft(root.props.children[0].props.draft.props) as DraftData;
for (const lang of ["en", "id"] as const) {
  const d = localizeDraft(raw, lang);
  const m = meta(d);
  check(!(lang === "en" ? idTerms : enTerms).test(m), `[CV ${lang}] titles, categories, languages, periods: ${m}`);
}
// honesty across languages: a translation is not a new claim; a new number or name still is
const en = SAMPLE_STORY.en;
const idCv = localizeDraft(raw, "id");
const sents = draftSentences(idCv);
const flagged = sents.filter((s) => checkHonesty(s.text, [en, countedFacts(idCv)]).flagged.length);
check(flagged.length <= 2, `Indonesian CV from an English story: ${flagged.length}/${sents.length} sentences flagged (${flagged.map((s) => s.text.slice(0, 40)).join(" | ")})`);
check(checkHonesty("Menaikkan konversi 60% lewat uji A/B.", [en]).flagged.includes("60%") || checkHonesty("Menaikkan konversi 60% lewat uji A/B.", [en]).flagged.some((x) => /60/.test(x)), "translated sentence with an invented number: flagged");
check(checkHonesty("Mengelola kampanye untuk Tokopedia dan Shopee setiap bulan.", [en]).flagged.some((x) => /Tokopedia|Shopee/.test(x)), "translated sentence with an invented company: flagged");
check(checkHonesty("Led a team of 12 people at Gojek.", [SAMPLE_STORY.id]).flagged.some((x) => /Gojek/.test(x)) && !checkHonesty("Led a team of 12 people.", [SAMPLE_STORY.id]).flagged.length, "English CV from an Indonesian story: translation ok, invented name flagged");
// a second real answer: Indonesian story (Bima), English CV — every sentence kept, all English
{
  const p2 = fs.readFileSync("scripts/fixtures/real-quick-story-id-cv-en.txt", "utf8");
  const r2 = createParser(spec.schema as never, spec.root).parse(p2).root as unknown as typeof root;
  const d2 = localizeDraft(normalizeDraft(r2.props.children[0].props.draft.props) as DraftData, "en");
  const s2 = draftSentences(d2);
  const f2 = s2.filter((s) => checkHonesty(s.text, [SAMPLE_STORY.id, countedFacts(d2)]).flagged.length);
  check(!f2.length, `English CV from an Indonesian story (real): ${f2.length}/${s2.length} flagged ${f2.map((s) => s.text.slice(0, 40)).join(" | ")}`);
  check(!idTerms.test(meta(d2)), `English CV from an Indonesian story (real): ${meta(d2)}`);
  check(d2.summary.length >= 2 && d2.summary.length <= 3, `summary is a 2-3 sentence profile: ${d2.summary.length}`);
  const homeLess = homeCityOff(normalizeDraft({ ...r2.props.children[0].props.draft.props }) as DraftData, "[KOTA]");
  check(homeLess.experiences.every((e) => !e.location), "the home city as the place of every job is dropped (it is in the contact line)");
  check(homeCityOff({ ...d2, experiences: [{ ...d2.experiences[0], location: "Bandung" }, ...d2.experiences.slice(1)] }, "[KOTA]").experiences[0].location === "Bandung", "a job place the user named stays");
  check(d2.experiences[0].bullets.some((b) => /30%/.test(b)) && /30%/.test(d2.summary.join(" ")), "CAC 30% in the summary AND still a bullet of Senior Growth Marketer");
}
// short translated bullets of a real answer (Indonesian story, English CV) are not new claims
for (const t of ["Ran national branding campaigns.", "Prepared monthly customer retention analysis.", "Led a marketing team of 12 people."]) check(!checkHonesty(t, [SAMPLE_STORY.id]).flagged.length, `short translated bullet kept: ${t}`);
for (const t of ["Menjalankan kampanye branding nasional.", "Menyusun analisis retensi pelanggan bulanan."]) check(!checkHonesty(t, [SAMPLE_STORY.en]).flagged.length, `short translated bullet kept: ${t}`);
check(checkHonesty("Memimpin tim 15 orang.", [SAMPLE_STORY.id]).flagged.some((x) => /15/.test(x)), "same language: the word-level check is unchanged");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
