/**
 * Job search: shared types, the CV match score and the job labels. All plain code (no AI),
 * so it is the same every time and costs nothing.
 */
import { type Cv, cvToPlainText } from "./cv";
import { workRoles } from "./organisation";

/** Countries the search offers (JSearch takes the ISO code; Jooble only covers the US). */
export const JOB_COUNTRIES = ["id", "us", "ph", "my", "sg"] as const;
export type JobCountry = (typeof JOB_COUNTRIES)[number];
export const COUNTRY_NAME: Record<JobCountry, string> = { id: "Indonesia", us: "USA", ph: "Philippines", my: "Malaysia", sg: "Singapore" };

export type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  /** ISO date, or "" when unknown. */
  postedAt: string;
  /** Where the job is published, e.g. "LinkedIn", "jobstreet.co.id". */
  platform: string;
  /** API that found it. */
  sources: ("jsearch" | "jooble")[];
  salary: string;
  description: string;
  link: string;
  /** Contact options the posting offers, as far as we can tell. */
  hasEmail: boolean;
};

export type JobSearch = { keywords: string[]; country: JobCountry; location: string };

export type JobSearchResult = {
  jobs: Job[];
  /** Friendly notes, e.g. one source failed or its quota ran out. */
  notices: { source: "jsearch" | "jooble"; kind: "quota" | "failed" | "not_configured" | "not_available" }[];
  cached?: boolean;
};

/* ---------------------------- keyword groups ---------------------------- */

/** Skills and keywords (ID/EN synonyms in one group). The first word is the display name. */
const GROUPS: string[][] = [
  ["Microsoft Excel", "excel", "spreadsheet", "spreadsheets", "google sheets"],
  ["PowerPoint", "powerpoint", "presentation", "presentasi", "slides"],
  ["Microsoft Word", "microsoft word", "ms word"],
  ["Microsoft Office", "microsoft office", "ms office", "office 365"],
  ["Customer Service", "customer service", "layanan pelanggan", "pelayanan nasabah", "customer care", "customer support", "melayani nasabah", "melayani pelanggan"],
  ["Komunikasi", "communication", "komunikasi", "communication skills"],
  ["Bahasa Inggris", "english", "bahasa inggris"],
  ["Sales", "sales", "penjualan", "selling"],
  ["Marketing", "marketing", "pemasaran"],
  ["Digital Marketing", "digital marketing", "pemasaran digital"],
  ["Social Media", "social media", "media sosial", "instagram", "tiktok"],
  ["Content", "content creation", "content writing", "konten", "copywriting"],
  ["SEO", "seo", "search engine optimization"],
  ["CRM", "crm", "salesforce", "hubspot"],
  ["Administrasi", "administration", "administrasi", "administrative", "admin"],
  ["Data Entry", "data entry", "input data", "entri data"],
  ["Akuntansi", "accounting", "akuntansi", "bookkeeping", "pembukuan"],
  ["Keuangan", "finance", "keuangan", "financial"],
  ["Perbankan", "banking", "perbankan", "bank"],
  ["Analisis Data", "data analysis", "analisis data", "analytics", "data analyst"],
  ["SQL", "sql", "mysql", "postgresql"],
  ["Python", "python"],
  ["JavaScript", "javascript", "typescript", "node.js", "nodejs"],
  ["React", "react", "react.js", "next.js"],
  ["HTML/CSS", "html", "css", "tailwind"],
  ["Java", "java"],
  ["Figma", "figma"],
  ["Canva", "canva"],
  ["Photoshop", "photoshop", "adobe illustrator", "illustrator"],
  ["Desain Grafis", "graphic design", "desain grafis"],
  ["Kepemimpinan", "leadership", "kepemimpinan", "memimpin", "ketua"],
  ["Kerja Tim", "teamwork", "kerja tim", "kerja sama tim", "team player", "kolaborasi", "collaboration"],
  ["Negosiasi", "negotiation", "negosiasi"],
  ["Problem Solving", "problem solving", "pemecahan masalah"],
  ["Manajemen Waktu", "time management", "manajemen waktu"],
  ["Event", "event management", "event organizer", "acara", "seminar"],
  ["Project Management", "project management", "manajemen proyek"],
  ["Rekrutmen", "recruitment", "rekrutmen", "recruiting", "hr", "human resources", "sdm"],
  ["Logistik", "logistics", "logistik", "supply chain", "warehouse", "gudang"],
  ["Teller", "teller"],
  ["Cash Handling", "cash handling", "kas", "kasir", "cashier"],
  ["Riset", "research", "riset", "penelitian"],
  ["Mengajar", "teaching", "mengajar", "tutor", "guru"],
  ["Mandarin", "mandarin", "chinese"],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const GROUP_RE = GROUPS.map((g) => new RegExp(`(?<![\\p{L}\\p{N}])(${g.slice(1).map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu"));

/** Display names of every keyword group found in the text. */
export function keywordsIn(text: string): string[] {
  return GROUPS.filter((_, i) => GROUP_RE[i].test(text)).map((g) => g[0]);
}

const STOP = new Set(
  "dan atau di ke dari untuk yang dengan sebagai pada the and or of for in at to with a an as is are be staff officer senior junior intern magang"
    .split(" "),
);
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}+#.]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));

/** What the CV offers: keyword groups + every skill the user wrote. */
export function cvProfile(cv: Cv) {
  const text = cvToPlainText(cv);
  const groups = new Set(keywordsIn(`${text}\n${cv.skills.join(", ")}`));
  const tokens = new Set(words(`${cv.headline} ${workRoles(cv.experiences).map((e) => e.role).join(" ")} ${cv.skills.join(" ")}`));
  return { groups, tokens, lower: text.toLowerCase() };
}

/**
 * Match score 0-100 from keyword overlap (no AI):
 * 70% = share of the job's keywords that the CV has, 30% = overlap of the job title with the
 * CV's headline, roles and skills.
 */
export function matchJob(cv: Cv, job: Pick<Job, "title" | "description">, profile = cvProfile(cv)) {
  const wanted = keywordsIn(`${job.title}\n${job.description}`);
  const have = wanted.filter((k) => profile.groups.has(k));
  const missing = wanted.filter((k) => !profile.groups.has(k));
  const titleWords = words(job.title);
  const titleHit = titleWords.filter((w) => profile.tokens.has(w) || profile.lower.includes(w)).length;
  const skillPart = wanted.length ? have.length / wanted.length : 0.5;
  const titlePart = titleWords.length ? titleHit / titleWords.length : 0;
  const score = Math.round(100 * (0.7 * skillPart + 0.3 * titlePart));
  return { score: Math.max(0, Math.min(100, score)), have, missing };
}

/** Keyword chips suggested from the CV for the search box. */
/** Common job-title synonyms (lowercase key → other names used on job sites). */
const TITLE_SYNONYMS: [RegExp, string[]][] = [
  [/^software (developer|engineer)$/i, ["Software Engineer", "Programmer"]],
  [/^(web|full ?stack) developer$/i, ["Full Stack Developer", "Software Engineer"]],
  [/^front ?end (developer|engineer)$/i, ["Frontend Engineer", "React Developer"]],
  [/^back ?end (developer|engineer)$/i, ["Backend Engineer", "Software Engineer"]],
  [/\b(solana|ethereum|web3|blockchain|smart contract)\b/i, ["Blockchain Developer", "Web3 Developer"]],
  [/^(mobile|android|ios|flutter) developer$/i, ["Mobile Developer"]],
  [/customer (service|support|care)/i, ["Customer Service", "Customer Support"]],
  [/\b(admin|administrasi|administrative)\b/i, ["Admin", "Staff Administrasi"]],
  [/data analyst/i, ["Data Analyst", "Business Analyst"]],
  [/(graphic|grafis) design/i, ["Graphic Designer", "Desainer Grafis"]],
  [/digital marketing|social media/i, ["Digital Marketing", "Social Media Specialist"]],
  [/\b(akuntan|accountant|accounting)\b/i, ["Accounting Staff", "Finance Staff"]],
  [/\b(teller|frontliner)\b/i, ["Teller", "Customer Service Bank"]],
  [/\b(guru|teacher|tutor)\b/i, ["Teacher", "Tutor"]],
  [/\bsales\b/i, ["Sales Executive"]],
];

/** "Software Developer / Solana Developer" → two titles; "(Intern)" and [blanks] removed. */
export function splitTitle(title: string): string[] {
  return title
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\(([^)]*)\)/g, "")
    .split(/\s*(?:\/|\||,|&|\+|\bdan\b|\band\b|·|–|—| - )\s*/i)
    .map((x) => x.replace(/\b(intern|internship|magang|freelance|part[- ]time|full[- ]time)\b/gi, "").replace(/\s+/g, " ").trim())
    .filter((x) => x.length >= 2);
}

export function suggestKeywords(cv: Cv): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    const v = s.replace(/\[[^\]]*\]/g, "").trim();
    if (v && v.length <= 40 && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  const titles = [cv.headline, ...workRoles(cv.experiences).map((e) => e.role)].flatMap(splitTitle);
  titles.forEach(add);
  // Usual other names for the same job, so a search finds more posts.
  for (const t of titles) for (const [re, syn] of TITLE_SYNONYMS) if (re.test(t)) syn.forEach(add);
  cv.skills.slice(0, 6).forEach(add);
  return out.slice(0, 12);
}

/* -------------------------------- labels -------------------------------- */

export type JobLabel = { id: "company" | "fee" | "whatsapp" | "salary"; ok: boolean };

const FEE_RE =
  /(biaya (pendaftaran|administrasi|pelatihan|training|seragam|medical|tes)|uang (jaminan|pendaftaran)|deposit|registration fee|training fee|pay(ment)? (a|an|the)? ?fee|processing fee|transfer (dana|uang|biaya))/i;
const WA_RE = /(whats ?app|\bwa\b|wa\.me|\+?62 ?8\d{2}|08\d{2}[ -]?\d{3,4})/i;

/** Basic checks on the information in the posting. Not a verdict. */
export function jobLabels(job: Job): JobLabel[] {
  const text = `${job.title}\n${job.description}`;
  const waOnly = WA_RE.test(text) && !job.hasEmail && !/apply|lamar|kirim (cv|lamaran) (ke|melalui) (email|website)/i.test(text);
  return [
    { id: "company", ok: !!job.company.trim() && !/^(confidential|rahasia|perusahaan)$/i.test(job.company.trim()) },
    { id: "fee", ok: !FEE_RE.test(text) },
    { id: "whatsapp", ok: !waOnly },
    { id: "salary", ok: !!job.salary.trim() },
  ];
}

/* ------------------------------- merging -------------------------------- */

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Merges results from both APIs; the same title + company counts once. */
export function mergeJobs(lists: Job[][]): Job[] {
  const byKey = new Map<string, Job>();
  for (const list of lists)
    for (const job of list) {
      const key = `${norm(job.title)}|${norm(job.company)}`;
      const prev = byKey.get(key);
      if (!prev) byKey.set(key, job);
      else {
        prev.sources = [...new Set([...prev.sources, ...job.sources])];
        if (!prev.salary && job.salary) prev.salary = job.salary;
        if (job.description.length > prev.description.length) prev.description = job.description;
      }
    }
  return [...byKey.values()];
}

/** Strips HTML tags and entities from API text. */
export function plain(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** English names for the skill groups whose display name is Indonesian. */
const SKILL_EN: Record<string, string> = {
  Komunikasi: "Communication",
  "Bahasa Inggris": "English",
  Administrasi: "Administration",
  Akuntansi: "Accounting",
  Keuangan: "Finance",
  Perbankan: "Banking",
  "Analisis Data": "Data Analysis",
  "Desain Grafis": "Graphic Design",
  Kepemimpinan: "Leadership",
  "Kerja Tim": "Teamwork",
  Negosiasi: "Negotiation",
  "Manajemen Waktu": "Time Management",
  Rekrutmen: "Recruitment",
  Logistik: "Logistics",
  Riset: "Research",
  Mengajar: "Teaching",
};

/** A skill name in the chosen language (the matching itself is language-independent). */
export const skillName = (name: string, lang: "id" | "en") => (lang === "en" ? (SKILL_EN[name] ?? name) : name);
