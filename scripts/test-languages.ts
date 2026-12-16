// Languages are not skills: detection and the move to a Languages list. Run: npm run test:languages
import { type Cv, isLanguageName, normalizeCv, splitLanguages } from "@/lib/cv";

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
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
