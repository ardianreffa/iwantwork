// Section order per template (no AI): the sections a template locks (FIXED_SECTIONS) never change the
// PDF when moved; every other section changes it with at least one move among the movable ones. All 12
// templates, all 7 sections present. Usage: npm run test:section-lock
import { renderToBuffer } from "@react-pdf/renderer";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { CvDocument, type CvDocumentProps, type CvLabels } from "../src/components/pdf/cv-document";
import { fixedSections, lockNote } from "../src/lib/section-lock";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { normalizeCv, type Cv } from "../src/lib/cv";
import { bimaCv, bimaProfile } from "./fixtures/bima.mjs";
registerCvFonts(path.resolve("public/fonts"));
const labels: CvLabels = { summary: "Ringkasan", experience: "Pengalaman Kerja", education: "Pendidikan", skills: "Keahlian", projects: "Proyek", activities: "Kegiatan", extras: "Lainnya", contact: "Kontak", birthDate: "Tanggal lahir" };
const raw = bimaCv as any;
const cv = normalizeCv({ ...raw, extras: [...raw.extras, { id: "prj", title: "Proyek", kind: "projects", items: ["Dashboard penjualan untuk 12 toko (2022)."] }] } as unknown as Cv);
async function sig(p: CvDocumentProps) {
  const doc = await getDocument({ data: new Uint8Array(await renderToBuffer(<CvDocument {...p} />)) }).promise;
  let s = "";
  for (let i = 1; i <= doc.numPages; i++) for (const it of (await (await doc.getPage(i)).getTextContent()).items as any[]) s += `${i}:${Math.round(it.transform[4])},${Math.round(it.transform[5])}:${it.str}|`;
  return s;
}
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const TEMPLATES = ["classic", "modern", "professional", "compact", "grid", "sidebar", "highlight", "minimal", "swissclean", "accentgrid", "boldname", "sideprofile"];
for (const t of TEMPLATES) {
  const base: CvDocumentProps = { cv, profile: { ...bimaProfile, photo: "" }, template: t as never, format: "id", labels, accent: "#1f5fbf", showPhoto: false, custom: {}, paper: "a4" };
  const b0 = await sig(base);
  const fixed = fixedSections(t);
  const movable = cv.order.filter((k) => !fixed.includes(k));
  const moved = async (o: typeof cv.order) => (await sig({ ...base, cv: { ...cv, order: o } })) !== b0;
  // a locked section moved anywhere: the PDF stays the same
  for (const k of fixed) {
    let changes = 0;
    for (let to = 0; to < cv.order.length; to++) {
      const o = cv.order.filter((x) => x !== k);
      o.splice(to, 0, k);
      if (o.join() !== cv.order.join() && (await moved(o))) changes++;
    }
    check(changes === 0, `${t}: "${k}" is locked and moving it never changes the PDF`);
  }
  if (fixed.length) check(!!lockNote(t, "en") && !!lockNote(t, "id"), `${t}: the lock note exists in EN and ID`);
  // every movable section: some move among the movable ones changes the PDF
  const dead: string[] = [];
  for (const k of movable) {
    let ok = false;
    for (const j of movable) {
      if (j === k || ok) continue;
      for (const after of [false, true]) {
        const o = cv.order.filter((x) => x !== k);
        o.splice(o.indexOf(j) + (after ? 1 : 0), 0, k);
        if (o.join() !== cv.order.join() && (await moved(o))) {
          ok = true;
          break;
        }
      }
    }
    if (!ok) dead.push(k);
  }
  check(!dead.length, `${t}: every section that can be dragged (${movable.join(", ")}) really changes the PDF${dead.length ? ` — not: ${dead.join(", ")}` : ""}`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
