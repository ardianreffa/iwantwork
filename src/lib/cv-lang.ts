/**
 * The CV is written in ONE language: the CV language the user picked, whatever the language of
 * their story or of the app. The AI is told so (ai-tasks); this code is the safety net for what
 * it gets wrong most: section titles, skill category names, language names and levels, months.
 */
import { LANGS } from "./story-facts";
import type { DraftData } from "./store";

export type CvLang = "id" | "en";

const ID_WORDS = new Set("yang dan di ke dari untuk dengan dalam pada sebagai atau serta juga ini itu adalah saya sekarang selama setiap per bulan tahun orang tim lewat melalui hingga sampai bagi oleh kepada menjadi berhasil meningkatkan menurunkan mengelola memimpin menyusun menaikkan bahasa ibu aktif lulusan kegiatan sebuah para kampanye pelanggan klien pengguna nasional analisis tim".split(" "));
const EN_WORDS = new Set("the and of to in on at for with by from as is are was were this that through per month months year years people team led managed raised cut wrote built increased reduced native fluent present graduate activities a an ran run drove created launched developed designed improved grew delivered prepared handled supported analysed analyzed conducted coordinated executed organised organized oversaw owned helped checked moved served lowered lifted boosted campaign campaigns customers clients users".split(" "));

/** The language of a text by its common words, or null when it is too short to tell. */
export function detectLang(text: string): CvLang | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  let id = 0;
  let en = 0;
  for (const w of words) {
    if (ID_WORDS.has(w)) id++;
    if (EN_WORDS.has(w)) en++;
  }
  // weaker hints from word shapes: Indonesian prefixes/suffixes, English endings
  if (id + en < 1)
    for (const w of words) {
      if (/^(me[nmy]?g?|ber|ter|pe[nm]g?|di)[a-z]{4,}$/.test(w) || /[a-z]{3}(kan|nya)$/.test(w)) id += 0.5;
      if (/[a-z]{3}(ed|ing|tion|ly)$/.test(w)) en += 0.5;
    }
  if (id + en < 1) return null;
  if (id > en) return "id";
  if (en > id) return "en";
  return null;
}

// one line per meaning: [English, Indonesian, other spellings that mean the same]
const TITLES: string[][] = [
  ["Certifications", "Sertifikasi", "certification", "certificates", "certificate", "sertifikat", "licenses & certifications"],
  ["Languages", "Bahasa", "language", "kemampuan bahasa", "language skills"],
  ["Organisational Experience", "Pengalaman Organisasi", "activities", "kegiatan", "activity", "aktivitas", "kegiatan organisasi", "organizations", "organisasi", "organisations", "organization", "organisation", "organizational experience", "leadership"],
  ["Projects", "Proyek", "project", "projek"],
  ["Awards", "Penghargaan", "award", "prestasi", "achievements"],
  ["Volunteering", "Kegiatan Sukarela", "volunteer", "relawan", "volunteer experience"],
  ["Training", "Pelatihan", "courses", "kursus", "trainings"],
  ["Publications", "Publikasi", "publication"],
  ["Interests", "Minat", "hobbies", "hobi"],
];
const CATS: string[][] = [
  ["Digital advertising", "Iklan digital", "digital ads", "paid ads", "periklanan digital"],
  ["Analytics", "Analitik", "analitik data", "data analytics", "analisis data", "data analysis"],
  ["Tools", "Alat kerja", "alat", "tools & software", "perangkat lunak", "software"],
  ["Content & tools", "Konten & alat", "konten dan alat"],
  ["Content", "Konten", "content creation", "pembuatan konten"],
  ["Marketing", "Pemasaran", "digital marketing", "pemasaran digital"],
  ["Design", "Desain", "design tools", "alat desain"],
  ["Programming languages", "Bahasa pemrograman", "programming"],
  ["Frameworks", "Framework", "kerangka kerja"],
  ["Cloud & DevOps", "Cloud & DevOps"],
  ["Databases", "Basis data", "database"],
  ["Accounting", "Akuntansi"],
  ["Tax", "Perpajakan", "pajak", "taxation"],
  ["Office software", "Aplikasi perkantoran", "office", "microsoft office"],
  ["Soft skills", "Soft skill", "keterampilan interpersonal", "interpersonal skills"],
  ["Research", "Riset", "penelitian", "user research"],
  ["Prototyping", "Prototipe", "prototyping & testing"],
  ["Communication", "Komunikasi"],
  ["Management", "Manajemen"],
  ["Other", "Lainnya", "others", "lain-lain"],
];
const swap = (table: string[][], s: string, lang: CvLang) => {
  const k = s.trim().toLowerCase();
  const row = table.find((r) => r.some((x) => x.toLowerCase() === k));
  if (!row) return s;
  return lang === "en" ? row[0] : row[1];
};

const LEVELS: [RegExp, string, string][] = [
  [/\b(native|mother tongue|first language|bahasa ibu|penutur asli|asli)\b/gi, "native", "bahasa ibu"],
  [/\b(fluent|fasih|lancar|aktif|active|advanced|mahir)\b/gi, "fluent", "aktif"],
  [/\b(professional working proficiency|profesional)\b/gi, "professional", "profesional"],
  [/\b(intermediate|menengah|cukup baik|cukup)\b/gi, "intermediate", "menengah"],
  [/\b(conversational|percakapan)\b/gi, "conversational", "percakapan"],
  [/\b(basic|elementary|dasar|pasif|passive)\b/gi, "basic", "dasar"],
];
/** "Bahasa Inggris (aktif, TOEFL ITP 560)" ⇄ "English (fluent, TOEFL ITP 560)". */
export function localizeLanguageItem(item: string, lang: CvLang): string {
  const l = LANGS.find((x) => x.re.test(item) || new RegExp(`^\\s*${x.id.replace(/^Bahasa /, "")}\\b`, "i").test(item));
  if (!l) return item;
  const m = /^\s*([^(:–—-]+?)\s*(?:[(:–—-]\s*(.*?)\)?\s*)?$/.exec(item);
  let rest = m?.[2] ?? "";
  for (const [re, en, id] of LEVELS) rest = rest.replace(re, lang === "en" ? en : id);
  const name = lang === "en" ? l.en : l.id;
  return rest.trim() ? `${name} (${rest.trim()})` : name;
}

const MONTHS: [string, string][] = [["Jan", "Jan"], ["Feb", "Feb"], ["Mar", "Mar"], ["Apr", "Apr"], ["May", "Mei"], ["Jun", "Jun"], ["Jul", "Jul"], ["Aug", "Agu"], ["Sep", "Sep"], ["Oct", "Okt"], ["Nov", "Nov"], ["Dec", "Des"]];
/** "Jan 2023 – sekarang" ⇄ "Jan 2023 – present", "Des" ⇄ "Dec". */
export function localizePeriod(p: string, lang: CvLang): string {
  let s = p.replace(/\b(sekarang|saat ini|kini|present|now|current)\b/gi, lang === "en" ? "present" : "sekarang");
  for (const [en, id] of MONTHS) s = s.replace(new RegExp(`\\b(${en}|${id})[a-z]*\\.?(?=\\s+\\d{4})`, "gi"), lang === "en" ? en : id);
  return s;
}

const isLangTitle = (t: string) => /^(languages?|bahasa|kemampuan bahasa|language skills)$/i.test(t.trim());

/** The draft with its titles, categories, languages and periods in the CV language. */
export function localizeDraft(d: DraftData, lang: CvLang): DraftData {
  return {
    ...d,
    experiences: d.experiences.map((e) => ({ ...e, period: localizePeriod(e.period, lang) })),
    education: d.education.map((e) => ({ ...e, period: localizePeriod(e.period, lang) })),
    skillCats: d.skillCats ? Object.fromEntries(Object.entries(d.skillCats).map(([k, v]) => [k, swap(CATS, v, lang)])) : d.skillCats,
    extras: d.extras.map((x) => ({ title: swap(TITLES, x.title, lang), items: isLangTitle(x.title) ? x.items.map((i) => localizeLanguageItem(i, lang)) : x.items })),
  };
}
