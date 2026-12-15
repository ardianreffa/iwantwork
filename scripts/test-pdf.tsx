// Renders the CV PDF for every template × format × length (× accent colour) and checks that:
// the text can be extracted, nothing is hyphenated, there are no ligatures, Vietnamese/Thai
// survive, no two text lines overlap, the page count is sane, and personal data and the photo
// only appear where allowed. Run: npm run test:pdf [outDir]   (ALL_ACCENTS=1 for every colour)
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { ACCENTS } from "../src/lib/templates";
import { seedState } from "./seed.mjs";

registerCvFonts(path.resolve("public/fonts"));
const out = process.argv[2] || ".test-build/pdf";
fs.mkdirSync(out, { recursive: true });
const { cv, profile } = seedState().state;
// a tiny 1x1 JPEG as the photo
const photo =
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
let failures = 0;
let runs = 0;
for (const template of templates) {
  for (const format of ["id", "intl"] as const) {
    for (const accent of accents) {
     for (const size of ["short", "long"] as const) {
      runs++;
      const buf = await renderToBuffer(
        <CvDocument cv={size === "long" ? long : filled} profile={{ ...profile, photo }} template={template as never} format={format} labels={labels} accent={accent} showPhoto={format === "id"} />,
      );
      const file = path.join(out, `cv-${template}-${format}-${size}${accents.length > 1 ? "-" + accent.slice(1) : ""}.pdf`);
      fs.writeFileSync(file, buf);
      const pdf = await getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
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
      const must = ["Rina Wijaya", "Customer Service Intern", "40 nasabah per hari", "Universitas Padjadjaran", "Microsoft Excel", "Hà Nội", "Phục vụ", "ภาษาไทย", "Dashboard penjualan", "seminar karier", "fitur", "profil", "efisien", "offline", "official", "staff", "affiliate"];
      const missing = must.filter((m) => !flat.includes(m));
      const hyphenated = (flat.match(/\b\p{L}{2,}- \p{L}{2,}/gu) ?? []).filter((h) => !/^(Jan|Mar)/.test(h));
      const personal = ["12 Maret 1999", "Jl. Merdeka"].filter((m) => flat.includes(m));
      const okPersonal = format === "id" ? personal.length === 2 : personal.length === 0;
      const okPhoto = format === "id" ? images >= 1 : images === 0;
      const okPages = size === "short" ? pdf.numPages === 1 : pdf.numPages <= 3;
      // ATS: parsed text must read top to bottom: name → contact → summary → experience → education → skills
      const ATS_IDS = ["classic", "modern", "professional", "compact"];
      const seq = ["Rina Wijaya", "rina.w@gmail.com", "Lulusan S1 Manajemen", "Customer Service Intern", "Universitas Padjadjaran", "PowerPoint"];
      const at = seq.map((w) => text.indexOf(w));
      const okOrder = !ATS_IDS.includes(template) || at.every((v, i) => v >= 0 && (i === 0 || v > at[i - 1]));
      const ok = okOrder && missing.length === 0 && okPersonal && okPhoto && hyphenated.length === 0 && ligatures.size === 0 && stacked.length === 0 && okPages && emptyPages.length === 0;
      if (!ok) failures++;
      if (!ok || accents.length === 1)
        console.log(
          `${ok ? "OK  " : "FAIL"} ${template}/${format}/${size}${accents.length > 1 ? "/" + accent : ""}: pages=${pdf.numPages}${okOrder ? "" : ` ORDER=[${at}]`}${emptyPages.length ? ` EMPTY=[${emptyPages}]` : ""} overlaps=[${stacked.slice(0, 3)}] photo=${images} personal=[${personal}] missing=[${missing}] hyphens=[${hyphenated}] ligatures=[${[...ligatures]}]`,
        );
     }
    }
  }
}
console.log(`${runs - failures}/${runs} PDF checks passed`);
process.exit(failures ? 1 : 0);
