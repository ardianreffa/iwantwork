// Aisyah's links (Behance + Dribbble) must be in the PDF text of ALL 12 templates, and the
// creative templates carry a QR code when there is a portfolio-type link (see test-pdf-qr).
// Run: npm run test:pdf-links
import { renderToBuffer } from "@react-pdf/renderer";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import { EMPTY_PROFILE, type Cv } from "../src/lib/cv";
import { detectIdentity } from "../src/lib/identity";
import { EXAMPLES } from "../src/lib/sample-story";
import { isAts } from "../src/lib/cv-style";
import type { TemplateId } from "../src/lib/store";
import { bimaCv } from "./fixtures/bima.mjs";

registerCvFonts(path.resolve("public/fonts"));
const labels = { summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", projects: "Projects", activities: "Activities", extras: "Other", contact: "Contact", birthDate: "Born" } as CvLabels;
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
for (const ex of EXAMPLES) {
  const id = detectIdentity(ex.story);
  const want = Object.values(id.links).filter(Boolean) as string[];
  for (const format of ["intl", "id"] as const)
    for (const template of Object.keys(TEMPLATE_RENDERERS) as TemplateId[]) {
      const profile = { ...EMPTY_PROFILE, ...id, fullName: id.fullName } as never;
      const buf = await renderToBuffer(<CvDocument cv={bimaCv as Cv} profile={profile} template={template} format={format} labels={labels} />);
      const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
      let text = "";
      for (let n = 1; n <= doc.numPages; n++) text += (await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ") + " ";
      const flat = text.replace(/\s+/g, "");
      const missing = want.filter((u) => !flat.includes(u.replace(/\s+/g, "")));
      check(!missing.length, `${ex.id}/${template}/${format}: links in the PDF text${missing.length ? " — MISSING " + missing : ""}`);
    }
}

// QR code in the 8 creative templates (and never in the 4 ATS ones): a square link of the
// portfolio-type address, over no text, on one page; "Hide" under Customize removes it.
const people = EXAMPLES.map((e) => ({ id: e.id, ident: detectIdentity(e.story) }));
for (const { id: ex, ident } of people) {
  const qrUrl = ident.links.portfolio || ident.links.behance || ident.links.dribbble || ident.links.github || "";
  for (const template of Object.keys(TEMPLATE_RENDERERS) as TemplateId[])
    for (const hide of [false, true]) {
      const profile = { ...EMPTY_PROFILE, ...ident } as never;
      const buf = await renderToBuffer(<CvDocument cv={bimaCv as Cv} profile={profile} template={template} format="intl" labels={labels} custom={hide ? { qr: false } : undefined} />);
      const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
      const page = await doc.getPage(1);
      const squares = (await page.getAnnotations()).filter((a) => a.subtype === "Link" && Math.abs(a.rect[2] - a.rect[0] - (a.rect[3] - a.rect[1])) < 1 && a.rect[2] - a.rect[0] > 40) as { url: string; rect: number[] }[];
      const texts = (await page.getTextContent()).items.filter((i) => "str" in i && i.str.trim()) as { transform: number[]; width: number; height: number; str: string }[];
      const hit = squares[0];
      const overlap = hit ? texts.filter((i) => { const [x, y] = [i.transform[4], i.transform[5]]; return x + i.width > hit.rect[0] + 1 && x < hit.rect[2] - 1 && y + i.height > hit.rect[1] + 1 && y < hit.rect[3] - 1; }).map((i) => i.str) : [];
      const want = isAts(template) || hide || !qrUrl ? 0 : 1;
      const right = squares.length === want && (!want || squares[0].url.replace(/\/$/, "").endsWith(qrUrl.replace(/^https?:\/\//, ""))) && !overlap.length;
      if (!right || (ex === "aisyah" && !hide)) check(right, `${ex}/${template}${hide ? "/QR hidden" : ""}: ${want ? "QR to " + qrUrl : "no QR"}${squares.length ? ` (${squares.length} found at ${squares[0].rect.map((n) => Math.round(n))})` : ""}${overlap.length ? " OVERLAPS " + overlap : ""}`);
      else check(right, `${ex}/${template}${hide ? "/QR hidden" : ""}: ${want ? "QR" : "no QR"}`);
    }
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
