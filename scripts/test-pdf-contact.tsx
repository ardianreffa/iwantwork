// Contact line in every template: profile links show as short addresses, are clickable in
// creative templates and plain text in ATS templates; the phone keeps its "+"; one page each.
// Run: npm run test:pdf-contact [outDir]   (PAPER=letter for US Letter)
import { renderToBuffer } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { CvDocument, type CvLabels, TEMPLATE_RENDERERS } from "../src/components/pdf/cv-document";
import { registerCvFonts } from "../src/components/pdf/fonts";
import type { Cv } from "../src/lib/cv";
import { isAts } from "../src/lib/cv-style";
import type { TemplateId } from "../src/lib/store";
import { seedState } from "./seed.mjs";

registerCvFonts(path.resolve("public/fonts"));
const out = process.argv[2] || ".test-build/pdf-contact";
fs.mkdirSync(out, { recursive: true });
const { cv, profile } = seedState().state as { cv: Cv; profile: Record<string, unknown> };
const links = { linkedin: "https://www.linkedin.com/in/rina-wijaya/", github: "github.com/rinaw", portfolio: "rinawijaya.com" };
const labels = { summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", projects: "Projects", activities: "Activities", extras: "Other", contact: "Contact", birthDate: "Born" } as CvLabels;
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
for (const format of ["intl", "id"] as const)
  for (const template of Object.keys(TEMPLATE_RENDERERS) as TemplateId[]) {
    const p = { ...profile, phone: "+62 812-3456-7890", links } as never;
    const buf = await renderToBuffer(<CvDocument cv={cv} profile={p} template={template} format={format} labels={labels} />);
    fs.writeFileSync(`${out}/${template}-${format}.pdf`, buf);
    const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
    const urls = (await page.getAnnotations()).filter((a) => a.subtype === "Link").map((a) => a.url as string);
    const shown = ["linkedin.com/in/rina-wijaya", "github.com/rinaw", "rinawijaya.com"].every((u) => text.includes(u));
    const linkOk = isAts(template) ? urls.length === 0 : ["https://www.linkedin.com/in/rina-wijaya", "https://github.com/rinaw", "https://rinawijaya.com"].every((u) => urls.some((x) => x.replace(/\/$/, "") === u));
    check(shown && linkOk && text.includes("+62 812") && doc.numPages === 1 && !text.includes("https://"), `${template}/${format}: short links shown, ${isAts(template) ? "plain text" : `${urls.length} clickable`}, +62 kept, ${doc.numPages} page`);
  }
// The phone keeps or regains its "+" (a number typed with the country code but no "+").
for (const [typed, shown] of [["62 812-3456-7890", "+62 812-3456-7890"], ["+62 812-3456-7890", "+62 812-3456-7890"], ["0812 3456 7890", "0812 3456 7890"], ["(62) 812 3456 7890", "+62 812 3456 7890"], ["65 9123 4567", "+65 9123 4567"]]) {
  const buf = await renderToBuffer(<CvDocument cv={cv} profile={{ ...profile, phone: typed } as never} template="classic" format="intl" labels={labels} />);
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
  check(text.includes(shown), `phone "${typed}" → "${shown}"`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
