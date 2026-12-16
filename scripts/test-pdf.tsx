// Renders the CV PDF for every template × format × length (× accent colour) and checks that:
// the text can be extracted, nothing is hyphenated, there are no ligatures, Vietnamese/Thai
// survive, no two text lines overlap, the page count is sane, and personal data and the photo
// only appear where allowed. Run: npm run test:pdf [outDir]   (ALL_ACCENTS=1 for every colour)
// CUSTOM=1 also renders every "Customize" combination (font, size, density, side, name) of every
// template with the short CVs, through the same auto-fit as the app: each must stay one page.
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { fitCv } from "../src/components/pdf/fit";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { allCustoms, type CvCustom } from "../src/lib/cv-style";
import { ACCENTS } from "../src/lib/templates";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";
import { seedState } from "./seed.mjs";

registerCvFonts(path.resolve("public/fonts"));
// PAPER=letter renders everything on US Letter (default A4) and checks the page size.
// CUSTOM_JSON='{"side":"right"}' checks one Customize choice instead of every combination
const ONE_CUSTOM: CvCustom | undefined = process.env.CUSTOM_JSON ? JSON.parse(process.env.CUSTOM_JSON) : undefined;
const PAPER = process.env.PAPER === "letter" ? ("letter" as const) : ("a4" as const);
const PAGE_W = PAPER === "letter" ? 612 : 595.28;
const out = process.argv[2] || ".test-build/pdf";
fs.mkdirSync(out, { recursive: true });
const { cv, profile } = seedState().state;
// a tiny 1x1 JPEG as the photo (PHOTO=sample: the 600x600 sample face, for looking at the PDFs)
const photo = process.env.PHOTO === "sample" ? `data:image/png;base64,${fs.readFileSync("scripts/assets/sample-photo.png").toString("base64")}` :
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
const filled = normalizeCv({
  ...cv,
  summary: cv.summary + " Software Developer di ekosistem fintech, Breakpoint responsive. Membangun fitur profil yang efisien, offline, dan official; staff affiliate.",
  experiences: cv.experiences.map((e) => ({
    ...e,
    period: "Jan - Mar 2023",
    bullets: ["Menangani sekitar 40 nasabah per hari di meja customer service.", "Phục vụ khách hàng tại Hà Nội; ภาษาไทย พื้นฐาน."],
  })),
  extras: [
    { id: "p1", title: "Proyek", kind: "projects", items: ["Dashboard penjualan dengan Excel untuk 3 cabang."] },
    { id: "a1", title: "Kegiatan", kind: "activities", items: ["Ketua Divisi Acara Himpunan Mahasiswa: seminar karier untuk 200 peserta."] },
  ],
} as Cv);
// A short CV like the ones users make in a few minutes (fictional "John Doe").
const jd = normalizeCv({
  headline: "Software Developer",
  summary: "Computer Science graduate with a 6-month developer internship. Built several hackathon projects and attended a global developer conference.",
  experiences: [{ id: "j1", role: "Developer Intern", organization: "Example Labs", location: "Singapore", period: "Jan 2021 - Jun 2021", bullets: ["Built and shipped features for the company's developer tools.", "Worked with the engineering team on code reviews and tests."] }],
  education: [{ id: "j2", degree: "BSc Computer Science", school: "Example University", period: "2019", details: [] }],
  skills: ["Software Development", "TypeScript", "Git", "Hackathon Projects"],
  extras: [
    { id: "j3", title: "Projects", kind: "projects", items: ["Project A: hackathon web app", "Project B: hackathon payments demo", "Project C: hackathon data dashboard"] },
    { id: "j4", title: "Activities", kind: "activities", items: ["Attended and networked at a global developer conference."] },
  ],
  order: ["summary", "experience", "education", "skills", "projects", "activities"],
} as unknown as Cv);
// The same CV a little fuller (still "short"): the case that used to spill onto page 2.
const jd2 = normalizeCv({
  ...jd,
  summary: jd.summary + " Comfortable working in small teams and learning new tools quickly.",
  experiences: jd.experiences.map((e) => ({ ...e, bullets: [...e.bullets, ...Array(4).fill("Wrote documentation and helped new interns set up their environment.")] })),
  education: jd.education.map((e) => ({ ...e, details: ["GPA 3.6", "Thesis on web performance"] })),
  skills: [...jd.skills, "React", "Node.js", "SQL"],
  extras: [jd.extras[0], { ...jd.extras[1], items: [...jd.extras[1].items, "Mentored first-year students in programming."] }],
} as Cv);
const jdProfile = { ...profile, fullName: "John Doe", email: "johndoe@example.com", phone: "123456789", city: "Jakarta", address: "", birthDate: "" };

// A long CV (about two pages) to check page breaks.
const long = normalizeCv({
  ...filled,
  summary: filled.summary + " Terbiasa bekerja dengan target harian, berkoordinasi dengan tim operasional, dan menyusun laporan mingguan untuk atasan.",
  experiences: [
    ...filled.experiences,
    ...[1, 2, 3].map((n) => ({
      id: `x${n}`, role: `Staf Administrasi ${n}`, organization: `PT Contoh Sejahtera ${n}`, location: "Jakarta", period: `202${n} - 202${n + 1}`,
      bullets: [
        "Menyusun laporan penjualan mingguan untuk tiga cabang dengan Microsoft Excel.",
        "Memeriksa kelengkapan dokumen pelanggan sebelum diproses ke bagian keuangan.",
        "Mengatur jadwal rapat tim dan mencatat notulen untuk dibagikan ke seluruh divisi.",
        "Membantu proses rekrutmen staf baru: menyaring berkas dan menghubungi kandidat.",
        "Menangani pertanyaan pelanggan melalui telepon dan email dengan sopan.",
      ],
    })),
  ],
  education: [
    ...filled.education,
    { id: "e2", degree: "SMA IPS", school: "SMA Negeri 3 Bandung", period: "2019", details: ["Ketua kelas", "Juara 2 lomba debat"] },
  ],
  skills: [...filled.skills, "Komunikasi", "Administrasi", "Google Sheets", "Canva", "Bahasa Inggris", "Manajemen Waktu"],
  extras: [
    { id: "p1", title: "Proyek", kind: "projects", items: ["Dashboard penjualan dengan Excel untuk 3 cabang.", "Website sederhana untuk UMKM keluarga.", "Survei kepuasan pelanggan 120 responden."] },
    { id: "a1", title: "Kegiatan", kind: "activities", items: ["Ketua Divisi Acara Himpunan Mahasiswa: seminar karier untuk 200 peserta.", "Relawan mengajar anak-anak di Bandung setiap akhir pekan.", "Panitia lomba business plan tingkat nasional."] },
  ],
} as Cv);

// The tester's long CV: 4 jobs, 2 studies with long names, 3 certificates, many skills, 2 languages.
const big = normalizeCv({
  ...filled,
  headline: "Customer Service and Administration Specialist",
  summary: long.summary,
  experiences: [
    ...filled.experiences,
    ...[1, 2].map((n) => ({ ...long.experiences[1 + n], id: `b${n}` })),
  ],
  education: [
    { id: "be1", degree: "Sarjana Manajemen (S1) Konsentrasi Pemasaran Digital", school: "Universitas Padjadjaran, Fakultas Ekonomi dan Bisnis", period: "2019 - 2023", details: ["IPK 3,45", "Skripsi tentang kepuasan nasabah bank digital"] },
    { id: "be2", degree: "Diploma Tiga Administrasi Perkantoran dan Sekretari", school: "Politeknik Negeri Bandung, Jurusan Administrasi Niaga", period: "2016 - 2019", details: ["Lulusan terbaik angkatan"] },
  ],
  skills: ["Customer Service", "Microsoft Excel", "PowerPoint", "Komunikasi", "Administrasi", "Google Sheets", "Canva", "Manajemen Waktu", "Negosiasi", "Data Entry", "SAP", "Akuntansi Dasar", "Public Speaking", "Problem Solving", "Bahasa Inggris (aktif)", "Bahasa Indonesia"],
  extras: [
    ...long.extras,
    { id: "c1", title: "Sertifikat", kind: "other", items: ["Certified Customer Service Professional (2023)", "Microsoft Office Specialist: Excel Associate (2022)", "TOEFL ITP 550 (2022)"] },
  ],
} as Cv);

// Just over one page: a few lines spill onto page 2 (the "leftover" case).
const spill = normalizeCv({ ...long, experiences: long.experiences.slice(0, 3), extras: long.extras.slice(0, 1) } as Cv);

// The tester's long CV "Bima" (shared with the browser test)
const bima = normalizeCv(bimaCv as unknown as Cv);

/** Text items whose boxes overlap (= text drawn on top of other text). */
function overlaps(items: { str: string; transform: number[]; width: number; height: number }[]) {
  const boxes = items
    .filter((i) => i.str.trim() && i.transform[1] === 0 && i.transform[2] === 0)
    .map((i) => ({ s: i.str, x0: i.transform[4], y0: i.transform[5], x1: i.transform[4] + i.width, y1: i.transform[5] + i.height * 0.72 }));
  const found: string[] = [];
  for (let a = 0; a < boxes.length; a++)
    for (let b = a + 1; b < boxes.length; b++) {
      const A = boxes[a], B = boxes[b];
      const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
      const h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (w <= 1 || h <= 1) continue;
      const small = Math.min((A.x1 - A.x0) * (A.y1 - A.y0), (B.x1 - B.x0) * (B.y1 - B.y0));
      if (small > 0 && (w * h) / small > 0.25) found.push(`"${A.s.slice(0, 18)}" × "${B.s.slice(0, 18)}"`);
    }
  return found;
}

const labels: CvLabels = {
  summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek",
  activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir",
};

const templates = process.env.TEMPLATES ? process.env.TEMPLATES.split(",") : Object.keys(TEMPLATE_RENDERERS);
const accents = (process.env.ALL_ACCENTS ? ACCENTS.map((a) => a.hex) : [ACCENTS[0].hex]);
const ATS_IDS = ["classic", "modern", "professional", "compact"];

type Fixture = { name: "short" | "jd" | "jd2" | "long" | "big" | "spill" | "bima"; cv: Cv; profile: typeof profile; must: string[]; order: string[]; personal: string[] };
const FIXTURES: Record<Fixture["name"], Fixture> = {
  short: {
    name: "short", cv: filled, profile,
    must: ["Rina Wijaya", "Customer Service Intern", "40 nasabah per hari", "Universitas Padjadjaran", "Microsoft Excel", "Hà Nội", "Phục vụ", "ภาษาไทย", "Dashboard penjualan", "seminar karier", "fitur", "profil", "efisien", "offline", "official", "staff", "affiliate"],
    // ATS: parsed text must read top to bottom: name → contact → summary → experience → education → skills
    order: ["Rina Wijaya", "rina.w@gmail.com", "Lulusan S1 Manajemen", "Customer Service Intern", "Universitas Padjadjaran", "PowerPoint"],
    personal: ["12 Maret 1999", "Jl. Merdeka"],
  },
  jd: {
    name: "jd", cv: jd, profile: jdProfile,
    must: ["John Doe", "Developer Intern", "Example Labs", "BSc Computer Science", "TypeScript", "Project A", "global developer conference"],
    order: ["John Doe", "johndoe@example.com", "Computer Science graduate", "Developer Intern", "Example University", "Hackathon Projects"],
    personal: [],
  },
  jd2: { name: "jd2", cv: jd2, profile: { ...jdProfile, address: "Jl. Contoh No. 1, Jakarta", birthDate: "1 January 1999" }, must: ["John Doe", "Mentored first-year students"], order: [], personal: ["Jl. Contoh No. 1", "1 January 1999"] },
  long: { name: "long", cv: long, profile, must: [], order: [], personal: ["12 Maret 1999", "Jl. Merdeka"] },
  bima: {
    name: "bima", cv: bima, profile: bimaProfile, order: [], personal: ["3 Mei 1998", "Jl. Kenanga"],
    must: ["Bima Aditya Pratama", "Iklan digital:", "Meta Ads, Google Ads", "Looker Studio", "Data Analyst Intern", "RevoU", "Google Analytics Certification", "TOEIC 820", "Relawan pengajar"],
  },
  spill: { name: "spill", cv: spill, profile, must: ["Staf Administrasi 1"], order: [], personal: ["12 Maret 1999", "Jl. Merdeka"] },
  big: {
    name: "big", cv: big, profile, order: [], personal: ["12 Maret 1999", "Jl. Merdeka"],
    must: ["Sarjana Manajemen", "Politeknik Negeri Bandung", "Microsoft Office Specialist", "TOEFL ITP 550", "Negosiasi", "Problem Solving", "Bahasa Inggris (aktif)", "Staf Administrasi 2"],
  },
};
FIXTURES.long.must = FIXTURES.short.must;
FIXTURES.long.order = FIXTURES.short.order;
FIXTURES.jd2.order = FIXTURES.jd.order;

const render = async (p: Parameters<typeof CvDocument>[0]) => new Uint8Array(await renderToBuffer(<CvDocument {...p} />));

// FIXTURES=big runs only the named CVs
const ONLY_FX = process.env.FIXTURES ? process.env.FIXTURES.split(",").map((n) => FIXTURES[n as Fixture["name"]]) : null;
let failures = 0;
let runs = 0;
let shrunk = 0;
async function check(template: string, format: "id" | "intl", accent: string, fx: Fixture, custom: CvCustom | undefined, tag: string, quiet: boolean) {
  runs++;
  const { bytes, fit, onePageMissed } = await fitCv(
    { cv: fx.cv, profile: { ...fx.profile, photo }, template: template as never, format, labels, accent, showPhoto: format === "id", custom, paper: PAPER },
    render,
  );
  if (fit < 1) {
    shrunk++;
    if (process.env.SHOW_FIT) console.log(`fit ${fit} ${template} ${fx.name} ${JSON.stringify(custom)}`);
  }
  if (onePageMissed) console.log(`note: ${template}/${format}/${fx.name} cannot fit 1 page at 9 pt or more (the app says so)`);
  if (!quiet) fs.writeFileSync(path.join(out, `cv-${template}-${format}-${fx.name}${tag}.pdf`), bytes);
  const pdf = await getDocument({ data: bytes, useSystemFonts: true }).promise;
  let text = "";
  let images = 0;
  const ligatures = new Set<string>();
  const stacked: string[] = [];
  const emptyPages: number[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent({ disableNormalization: true });
    text += content.items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
    stacked.push(...overlaps(content.items.filter((i) => "str" in i) as never));
    if (!content.items.some((i) => "str" in i && i.str.trim())) emptyPages.push(p);
    const ops = await page.getOperatorList();
    images += ops.fnArray.filter((f) => f === 85 /* paintImageXObject */).length;
    // A ligature is one glyph standing for several letters (unicode "fi", "ffl"…).
    ops.fnArray.forEach((f, i) => {
      if (f !== 44 /* showText */) return;
      for (const g of ops.argsArray[i][0] as { unicode?: string }[]) if (g?.unicode && [...g.unicode].length > 1 && /f/.test(g.unicode)) ligatures.add(g.unicode);
    });
  }
  const flat = text.replace(/\s+/g, " ");
  // the Professional template prints the name in capitals
  const missing = fx.must.filter((m) => !flat.includes(m) && !flat.includes(m.toUpperCase()));
  const hyphenated = (flat.match(/\b\p{L}{2,}- \p{L}{2,}/gu) ?? []).filter((h) => !/^(Jan|Mar)/.test(h));
  const personal = fx.personal.filter((m) => flat.includes(m));
  const okPersonal = format === "id" ? personal.length === fx.personal.length : personal.length === 0;
  const okPhoto = format === "id" ? images >= 1 : images === 0;
  // "Fit to 1 page": one page, or the honest "cannot" note
  const okPages = custom?.onePage ? pdf.numPages === 1 || !!onePageMissed : ["long", "big", "spill", "bima"].includes(fx.name) ? pdf.numPages <= 3 : pdf.numPages === 1;
  const width = (await pdf.getPage(1)).view[2];
  const okSize = Math.abs(width - PAGE_W) < 1;
  // first place the word appears, as written or in capitals (Professional prints the name in capitals)
  const at = fx.order.map((w) => Math.min(...[text.indexOf(w), text.indexOf(w.toUpperCase())].map((i) => (i < 0 ? Infinity : i)))).map((i) => (i === Infinity ? -1 : i));
  const okOrder = !ATS_IDS.includes(template) || at.every((v, i) => v >= 0 && (i === 0 || v > at[i - 1]));
  const ok = okSize && okOrder && missing.length === 0 && okPersonal && okPhoto && hyphenated.length === 0 && ligatures.size === 0 && stacked.length === 0 && okPages && emptyPages.length === 0;
  if (!ok) failures++;
  if (!ok || !quiet)
    console.log(
      `${ok ? "OK  " : "FAIL"} ${template}/${format}/${fx.name}${tag}: ${PAPER}${okSize ? "" : ` WIDTH=${width}`} pages=${pdf.numPages}${fit < 1 ? ` fit=${fit.toFixed(2)}` : ""}${okOrder ? "" : ` ORDER=[${at}]`}${emptyPages.length ? ` EMPTY=[${emptyPages}]` : ""} overlaps=[${stacked.slice(0, 3)}] photo=${images} personal=[${personal}] missing=[${missing}] hyphens=[${hyphenated}] ligatures=[${[...ligatures]}]`,
    );
}

if (process.env.CUSTOM) {
  for (const template of templates)
    for (const custom of allCustoms(template as never))
      for (const fx of [FIXTURES.short, FIXTURES.jd, FIXTURES.jd2, FIXTURES.long])
        await check(template, "id", ACCENTS[0].hex, fx, custom, ` ${JSON.stringify(custom)}`, true);
} else {
  for (const template of templates)
    for (const format of ["id", "intl"] as const)
      for (const accent of accents)
        for (const fx of ONLY_FX ?? [FIXTURES.short, FIXTURES.jd, FIXTURES.jd2, FIXTURES.long])
          await check(template, format, accent, fx, ONE_CUSTOM, accents.length > 1 ? "-" + accent.slice(1) : "", accents.length > 1);
}
console.log(`${runs - failures}/${runs} PDF checks passed${shrunk ? ` (auto-shrunk to fit: ${shrunk})` : ""}`);
process.exit(failures ? 1 : 0);
