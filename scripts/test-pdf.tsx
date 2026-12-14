// Renders the CV PDF for every template × format (× accent colour) and checks that:
// the text can be extracted, nothing is hyphenated, Vietnamese/Thai survive, and personal data
// and the photo only appear where allowed. Run: npm run test:pdf [outDir]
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
const labels: CvLabels = {
  summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek",
  activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir",
};

const templates = Object.keys(TEMPLATE_RENDERERS);
const accents = (process.env.ALL_ACCENTS ? ACCENTS.map((a) => a.hex) : [ACCENTS[0].hex]);
let failures = 0;
let runs = 0;
for (const template of templates) {
  for (const format of ["id", "intl"] as const) {
    for (const accent of accents) {
      runs++;
      const buf = await renderToBuffer(
        <CvDocument cv={filled} profile={{ ...profile, photo }} template={template as never} format={format} labels={labels} accent={accent} showPhoto={format === "id"} />,
      );
      const file = path.join(out, `cv-${template}-${format}${accents.length > 1 ? "-" + accent.slice(1) : ""}.pdf`);
      fs.writeFileSync(file, buf);
      const pdf = await getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
      let text = "";
      let images = 0;
      const ligatures = new Set<string>();
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        text += (await page.getTextContent({ disableNormalization: true })).items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
        const ops = await page.getOperatorList();
        images += ops.fnArray.filter((f) => f === 85 /* paintImageXObject */).length;
        // A ligature is one glyph standing for several letters (unicode "fi", "ffl"…).
        ops.fnArray.forEach((f, i) => {
          if (f !== 44 /* showText */) return;
          for (const g of ops.argsArray[i][0] as { unicode?: string }[]) if (g?.unicode && [...g.unicode].length > 1 && /f/.test(g.unicode)) ligatures.add(g.unicode);
        });
      }
      const flat = text.replace(/\s+/g, " ");
      const must = ["Rina Wijaya", "Customer Service Intern", "40 nasabah per hari", "Universitas Padjadjaran", "Microsoft Excel", "Hà Nội", "ภาษาไทย", "Dashboard penjualan", "seminar karier", "fitur", "profil", "efisien", "offline", "official", "staff", "affiliate"];
      const missing = must.filter((m) => !flat.includes(m));
      const hyphenated = (flat.match(/\b\p{L}{2,}- \p{L}{2,}/gu) ?? []).filter((h) => !/^(Jan|Mar)/.test(h));
      const personal = ["12 Maret 1999", "Jl. Merdeka"].filter((m) => flat.includes(m));
      const okPersonal = format === "id" ? personal.length === 2 : personal.length === 0;
      const okPhoto = format === "id" ? images >= 1 : images === 0;
      const ok = missing.length === 0 && okPersonal && okPhoto && hyphenated.length === 0 && ligatures.size === 0;
      if (!ok) failures++;
      if (!ok || accents.length === 1)
        console.log(
          `${ok ? "OK  " : "FAIL"} ${template}/${format}${accents.length > 1 ? "/" + accent : ""}: pages=${pdf.numPages} photo=${images} personal=[${personal}] missing=[${missing}] hyphens=[${hyphenated}] ligatures=[${[...ligatures]}]`,
        );
    }
  }
}
console.log(`${runs - failures}/${runs} PDF checks passed`);
process.exit(failures ? 1 : 0);
