// Languages are not skills: detection and the move to a Languages list. Run: npm run test:languages
import { normalizeDraft } from "@/components/genui/cv-draft";
import { type Cv, isLanguageName, normalizeCv, skillGroups, splitLanguages } from "@/lib/cv";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const yes = ["Bahasa Indonesia", "Bahasa Inggris (aktif)", "English", "English (fluent)", "English – B2", "Japanese (JLPT N3)", "Mandarin dasar", "Bahasa Jawa", "English (TOEFL 550)", "Korean - conversational", "Bahasa Inggris lisan & tulisan"];
const no = ["Java", "JavaScript", "English Teaching", "Microsoft Excel", "Customer Service", "Komunikasi", "Public Speaking", "Indonesian Tax Law", "Python", "Go"];
for (const s of yes) check(isLanguageName(s), `language: "${s}"`);
for (const s of no) check(!isLanguageName(s), `not a language: "${s}"`);

const base: Cv = { headline: "Admin", summary: "Lulusan S1 dengan pengalaman admin.", experiences: [], education: [], skills: ["Microsoft Excel", "Bahasa Inggris (aktif)", "Komunikasi", "Bahasa Indonesia"], extras: [], order: [] } as unknown as Cv;
const a = splitLanguages(base);
check(a.skills.join(",") === "Microsoft Excel,Komunikasi", `skills keep only skills: ${a.skills}`);
check(a.extras.length === 1 && a.extras[0].title === "Bahasa" && a.extras[0].items.join(",") === "Bahasa Inggris (aktif),Bahasa Indonesia", `new list 'Bahasa': ${JSON.stringify(a.extras)}`);
const withList = { ...base, extras: [{ id: "x", title: "Languages", items: ["English"], kind: "other" as const }] };
const b = splitLanguages({ ...withList, skills: ["SQL", "English", "Japanese (N4)"] });
check(b.extras.length === 1 && b.extras[0].items.join(",") === "English,Japanese (N4)", `added to the existing list, no duplicate: ${b.extras[0].items}`);
const en = splitLanguages({ ...base, summary: "Graduate with admin experience.", skills: ["SQL", "English (fluent)"] });
check(en.extras[0]?.title === "Languages", `English CV → 'Languages': ${en.extras[0]?.title}`);
check(splitLanguages({ ...base, skills: ["SQL"] }) === undefined || splitLanguages({ ...base, skills: ["SQL"] }).extras.length === 0, "no languages → unchanged");
const n = normalizeCv({ ...base, order: ["summary", "skills"] } as Cv);
check(!n.skills.some(isLanguageName) && n.extras.some((x) => x.title === "Bahasa"), "normalizeCv (saved CVs, new drafts) moves them");
const d = splitLanguages({ ...withList, extras: [{ id: "x", title: "Bahasa", items: ["Bahasa Inggris"], kind: "other" as const }], skills: ["SQL", "Bahasa Inggris (aktif)", "Bahasa Indonesia"] });
check(d.extras[0].items.join(",") === "Bahasa Inggris (aktif),Bahasa Indonesia", `one entry per language, the one with the level kept: ${d.extras[0].items}`);
const many = ["Customer Service", "Microsoft Excel", "Komunikasi", "Administrasi", "Negosiasi", "Data Entry", "SAP", "Public Speaking", "Java", "Thai Cooking", "English Literature", "Korean Drama", "Bahasa Inggris (aktif)"];
const m = splitLanguages({ ...base, skills: many });
check(m.skills.length === many.length - 1, `many skills: only the language leaves Skills (${m.skills.length}/${many.length})`);
// skill categories: from the AI draft (OpenUI child refs) and grouped for the PDF
const dr = normalizeDraft({ skills: ["Meta Ads", "SEO"], skillGroups: [{ props: { name: "Iklan digital", skills: ["Meta Ads"] } }, { props: { name: "Analitik", skills: ["SEO"] } }] });
check(dr.skillCats?.["Meta Ads"] === "Iklan digital" && dr.skillCats?.SEO === "Analitik", `draft categories read: ${JSON.stringify(dr.skillCats)}`);
const nine = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "X"];
const g = skillGroups({ ...base, skills: nine, skillCats: { A1: "A", A2: "A", A3: "A", B1: "B", B2: "B", B3: "B", C1: "C", C2: "C" } } as Cv, "Lainnya");
check(g?.map((x) => `${x.name}:${x.items.length}`).join(",") === "A:3,B:3,C:2,Lainnya:1", `9 skills grouped, uncategorised last: ${g?.map((x) => x.name)}`);
check(skillGroups({ ...base, skills: nine.slice(0, 8), skillCats: { A1: "A" } } as Cv, "Lainnya") === null, "8 skills or fewer: not grouped");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
