// Campus organisations are Organisational Experience (not work, not job keywords); creative roles
// with a portfolio link get a creative template whose reason names the ATS alternative.
// Run: npm run test:organisation
import { emptyCv } from "@/lib/cv";
import { suggestKeywords } from "@/lib/jobs";
import { isOrgRole, orgToExtras, workRoles } from "@/lib/organisation";
import type { DraftData } from "@/lib/store";
import { pickTemplate } from "@/lib/template-pick";
import { localizeDraft } from "@/lib/cv-lang";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const sari: DraftData = {
  headline: "Accounting Graduate",
  summary: [],
  experiences: [
    { role: "Audit Intern", organization: "KAP Hadi Wijaya & Rekan", period: "Feb 2024 - Mei 2024", location: "", bullets: ["Membantu audit 6 klien."] },
    { role: "Bendahara", organization: "Himpunan Mahasiswa Akuntansi", period: "2022 - 2023", location: "", bullets: ["Mengelola dana kegiatan Rp45 juta untuk 8 acara."] },
  ],
  education: [],
  skills: [],
  missing: [],
  extras: [{ title: "Sertifikasi", items: ["Brevet A dan B"] }],
};
check(isOrgRole("Bendahara", "Himpunan Mahasiswa Akuntansi") && isOrgRole("Treasurer", "Accounting Student Association") && isOrgRole("Ketua Divisi Acara", "BEM Fakultas"), "organisation roles recognised");
check(!isOrgRole("Audit Intern", "KAP Hadi Wijaya & Rekan") && !isOrgRole("Marketing Manager", "PT Sinar Ritel") && !isOrgRole("Student Assistant", "Library") && !isOrgRole("Head of Sales", "PT Maju Jaya"), "jobs are not organisation roles");
for (const lang of ["id", "en"] as const) {
  const d = localizeDraft(orgToExtras(sari, lang), lang);
  const org = d.extras.find((x) => /organi/i.test(x.title));
  check(d.experiences.length === 1 && d.experiences[0].role === "Audit Intern", `[${lang}] only the internship stays under work experience`);
  check(org?.title === (lang === "en" ? "Organisational Experience" : "Pengalaman Organisasi") && org.items.length === 1 && /Bendahara/.test(org.items[0]) && /2022 - 2023/.test(org.items[0]) && /Rp45 juta/.test(org.items[0]), `[${lang}] the treasurer role is in "${org?.title}": ${org?.items[0]}`);
}
// an existing "Kegiatan"/"Activities" list receives it and is named Organisational Experience
const withAct = { ...sari, extras: [{ title: "Activities", items: ["Volunteer teacher"] }] };
const merged = localizeDraft(orgToExtras(withAct, "en"), "en");
check(merged.extras.length === 1 && merged.extras[0].title === "Organisational Experience" && merged.extras[0].items.length === 2, "joins the activities list, titled Organisational Experience");
check(localizeDraft({ ...sari, extras: [{ title: "Kegiatan", items: ["x"] }] }, "id").extras[0].title === "Pengalaman Organisasi", "Kegiatan → Pengalaman Organisasi");

// job keywords never come from an organisation role
const cv = emptyCv();
cv.headline = "Accounting Graduate";
cv.experiences = sari.experiences.map((e, i) => ({ id: String(i), ...e }));
const kw = suggestKeywords(cv).join(" | ");
check(/Audit Intern|Audit/i.test(kw) && !/Bendahara|Treasurer/i.test(kw), `keywords: ${kw}`);
check(workRoles(sari.experiences).length === 1, "workRoles drops the organisation");

// template recommendation
const L = (en: string, id: string) => en;
const name = (id: string) => id === "modern" ? "Modern" : id === "accentgrid" ? "Accent Grid" : id;
const aisyahLinks = { behance: "behance.net/aisyah-example", dribbble: "dribbble.com/aisyah-example" };
let p = pickTemplate({ ai: "modern", roleText: "Senior Product Designer UI/UX Designer", links: aisyahLinks, name, L });
check(p.id === "accentgrid" && /ATS/.test(p.reason ?? "") && /Modern/.test(p.reason ?? ""), `designer + Behance, AI said modern → ${p.id}: ${p.reason}`);
p = pickTemplate({ ai: "minimal", roleText: "UX Designer", links: { portfolio: "aisyah.design" }, name, L });
check(p.id === "minimal" && /ATS/.test(p.reason ?? ""), "the AI's creative pick is kept, ATS alternative named");
p = pickTemplate({ ai: "modern", roleText: "Content Writer", links: { portfolio: "tulis.id" }, name, L });
check(p.id === "accentgrid", "content role with a portfolio → creative");
p = pickTemplate({ ai: "modern", roleText: "Senior Product Designer", links: { linkedin: "linkedin.com/in/a" }, name, L });
check(p.id === "modern" && p.reason === null, "designer without a portfolio link → the AI's pick");
p = pickTemplate({ ai: "modern", roleText: "Backend Engineer", links: { github: "github.com/m", portfolio: "m.dev" }, name, L });
check(p.id === "modern" && p.reason === null, "engineer → the AI's pick, even with a site");
p = pickTemplate({ ai: "classic", roleText: "Digital Marketing Specialist", links: { portfolio: "x.id" }, name, L });
check(p.id === "classic", "marketing is not a creative role here");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
