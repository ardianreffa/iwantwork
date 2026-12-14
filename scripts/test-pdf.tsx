// Renders the CV PDF for every template × format and checks the text can be extracted.
// Run: npm run test:pdf
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels } from "../src/components/pdf/cv-document";
import type { Cv } from "../src/lib/cv";
import { seedState } from "./seed.mjs";

const out = process.argv[2] || "pdf-test-output";
fs.mkdirSync(out, { recursive: true });
const { cv, profile } = seedState().state;
// a tiny 1x1 JPEG as the photo
const photo =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
const filled: Cv = {
  ...cv,
  experiences: cv.experiences.map((e) => ({ ...e, period: "Jan - Mar 2023", bullets: ["Menangani sekitar 40 nasabah per hari di meja customer service."] })),
} as Cv;
const labels: CvLabels = {
  summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian",
  extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir",
};

let failures = 0;
for (const template of ["classic", "modern", "compact", "creative"] as const) {
  for (const format of ["id", "intl"] as const) {
    const buf = await renderToBuffer(<CvDocument cv={filled} profile={{ ...profile, photo }} template={template} format={format} labels={labels} />);
    const file = path.join(out, `cv-${template}-${format}.pdf`);
    fs.writeFileSync(file, buf);
    const pdf = await getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
    let text = "";
    let images = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      text += (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
      const ops = await page.getOperatorList();
      images += ops.fnArray.filter((f) => f === 85 /* paintImageXObject */).length;
    }
    const flat = text.replace(/\s+/g, " ");
    const must = ["Rina Wijaya", "Customer Service Intern", "40 nasabah per hari", "Universitas Padjadjaran", "Microsoft Excel", "PENGALAMAN KERJA"];
    const missing = must.filter((m) => !flat.includes(m));
    const personal = ["12 Maret 1999", "Jl. Merdeka"].filter((m) => flat.includes(m));
    const okPersonal = format === "id" ? personal.length === 2 : personal.length === 0;
    const okPhoto = format === "id" ? images >= 1 : images === 0;
    const ok = missing.length === 0 && okPersonal && okPhoto;
    if (!ok) failures++;
    console.log(`${ok ? "OK  " : "FAIL"} ${template}/${format}: pages=${pdf.numPages} chars=${flat.length} photo=${images} personal=[${personal}] missing=[${missing}]`);
  }
}
process.exit(failures ? 1 : 0);
