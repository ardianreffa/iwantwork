// Makes the real template thumbnails for the Design page: renders page 1 of each template's PDF
// with fictional sample data and saves it as public/thumbs/<template>.png.
// Run when a template changes:  npm run thumbs   (macOS only: uses the built-in PDFKit)
// Optional: LONG=1 also writes long-CV / photo-off previews to .test-build/thumbs for checking.
import { renderToBuffer } from "@react-pdf/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { seedState } from "./seed.mjs";

registerCvFonts(path.resolve("public/fonts"));
const tmp = path.resolve(".test-build/thumbs");
const out = path.resolve("public/thumbs");
fs.mkdirSync(tmp, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const { cv, profile } = seedState().state;
const photo = `data:image/png;base64,${fs.readFileSync("scripts/assets/sample-photo.png").toString("base64")}`;
const sample = normalizeCv({
  ...cv,
  experiences: [
    { ...cv.experiences[0], period: "Jan - Mar 2023", bullets: ["Melayani sekitar 40 nasabah per hari di meja customer service.", "Membantu nasabah membuka rekening dan mengisi formulir."] },
    {
      id: "x2", role: "Admin Penjualan (paruh waktu)", organization: "Toko Buku Pelangi", location: "Bandung", period: "2021 - 2022",
      bullets: ["Mencatat penjualan harian dan stok dengan Microsoft Excel.", "Membalas pesan pelanggan lewat WhatsApp."],
    },
  ],
  skills: [...cv.skills, "Komunikasi", "Administrasi", "Google Sheets"],
  extras: [
    { id: "p1", title: "Proyek", kind: "projects", items: ["Dashboard penjualan dengan Excel untuk 3 cabang."] },
    { id: "a1", title: "Kegiatan", kind: "activities", items: ["Ketua Divisi Acara Himpunan Mahasiswa: seminar karier untuk 200 peserta."] },
  ],
} as Cv);
const long = normalizeCv({
  ...sample,
  experiences: [
    ...sample.experiences,
    ...[1, 2, 3].map((n) => ({
      id: `l${n}`, role: `Staf Administrasi ${n}`, organization: `PT Contoh Sejahtera ${n}`, location: "Jakarta", period: `201${n} - 201${n + 1}`,
      bullets: [
        "Menyusun laporan penjualan mingguan untuk tiga cabang dengan Microsoft Excel.",
        "Memeriksa kelengkapan dokumen pelanggan sebelum diproses ke bagian keuangan.",
        "Mengatur jadwal rapat tim dan mencatat notulen untuk seluruh divisi.",
        "Membantu proses rekrutmen staf baru: menyaring berkas dan menghubungi kandidat.",
      ],
    })),
  ],
} as Cv);
// A short CV like the ones users make in a few minutes (fictional).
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
const jdProfile = { ...profile, fullName: "John Doe", email: "johndoe@example.com", phone: "123456789", city: "Jakarta", address: "", birthDate: "" };

const labels: CvLabels = {
  summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek",
  activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir",
};

/** Every PDF page → <prefix>-1.png, -2.png … (macOS PDFKit via scripts/pdf-to-png.js). */
function toPng(pdf: string, prefix: string, width: number) {
  return Number(execFileSync("osascript", ["-l", "JavaScript", "scripts/pdf-to-png.js", pdf, prefix, String(width)]).toString().trim());
}

async function make(template: string, data: Cv, name: string, dir: string, width: number, showPhoto = true, base = profile) {
  // Accent Grid shows its QR code to the portfolio (fictional address)
  const who = template === "accentgrid" ? { ...base, links: { portfolio: "rinawijaya.com" } } : base;
  const pdf = path.join(tmp, `${name}.pdf`);
  const buf = await renderToBuffer(
    <CvDocument cv={data} profile={{ ...who, photo }} template={template as never} format="id" labels={labels} accent="#1f5fbf" showPhoto={showPhoto} />,
  );
  fs.writeFileSync(pdf, buf);
  const prefix = path.join(dir, name);
  const pages = toPng(pdf, prefix, width);
  if (dir === out) {
    // thumbnail = page 1 only
    fs.renameSync(`${prefix}-1.png`, `${prefix}.png`);
    for (let p = 2; p <= pages; p++) fs.rmSync(`${prefix}-${p}.png`);
  }
}

for (const template of Object.keys(TEMPLATE_RENDERERS)) {
  await make(template, sample, template, out, 420);
  if (process.env.LONG) {
    await make(template, long, `${template}-long`, tmp, 700);
    await make(template, cv as Cv, `${template}-short-nophoto`, tmp, 700, false);
    await make(template, jd, `${template}-jd`, tmp, 700, false, jdProfile);
  }
  console.log("thumb", template);
}
