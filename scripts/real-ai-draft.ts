// Calls the real AI for the Bima story draft (counts against the AI budget!) and checks with code
// that every fact of the story reached the draft. Usage:
// BASE_URL=http://localhost:3200 LANGS=en,id npm run real:draft   (one AI call per language)
// SAVED=1 checks the programs saved by the last run again, without calling the AI.
import fs from "node:fs";
import { createParser } from "@openuidev/lang-core";
import { normalizeDraft } from "@/components/genui/cv-draft";
import spec from "@/generated/spec.json";
import { EMPTY_PROFILE } from "@/lib/cv";
import { redact } from "@/lib/pii";
import { SAMPLE_STORY } from "@/lib/sample-story";
import type { DraftData } from "@/lib/store";
import { draftText, missingFacts } from "@/lib/story-facts";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const TASK = process.env.TASK || "cv-draft";
const prof = { ...EMPTY_PROFILE, fullName: "Bima Aditya Pratama", email: "bima.pratama@example.com", phone: "0812-0000-0001" };
const saved: Record<string, string> = {};
let fails = 0;
for (const lang of (process.env.LANGS || "en,id").split(",") as ("en" | "id")[]) {
  const text = redact(SAMPLE_STORY[lang], prof);
  const t0 = Date.now();
  const old = process.env.SAVED ? JSON.parse(fs.readFileSync(`.test-build/real-${TASK}.json`, "utf8"))[lang] : null;
  const res = old ? { status: "saved" } : await fetch(BASE + "/api/ai", { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ task: TASK, lang, text, format: "id" }) });
  const raw = old ?? (await (res as Response).text());
  const model = (raw.match(/\[\[IWW:MODEL\]\]([\s\S]*?)\[\[\/IWW\]\]/) ?? [])[1];
  const program = raw.replace(/\[\[IWW:[A-Z]+\]\][\s\S]*?\[\[\/IWW\]\]/g, "").replace(/^[\s\S]*?```openui-lang\n?/, "").replace(/```[\s\S]*$/, "").trim();
  saved[lang] = program;
  const root = createParser(spec.schema as never, spec.root).parse(program).root as unknown as { props: { children: { typeName: string; props: Record<string, unknown> }[] } } | null;
  const top = root?.props.children[0];
  const draftNode = top?.typeName === "CvResult" ? (top.props.draft as { props: Record<string, unknown> }) : top;
  if (!draftNode) {
    fails++;
    console.log(`FAIL [${lang}] no draft (${res.status}): ${raw.slice(0, 300)}`);
    continue;
  }
  const d = normalizeDraft(draftNode.props) as DraftData;
  const miss = missingFacts(text, d, lang);
  console.log(`[${lang}] ${res.status} ${((Date.now() - t0) / 1000).toFixed(1)} s ${model}${top?.typeName === "CvResult" ? ` template=${top.props.template} "${top.props.reason}"` : ""}`);
  console.log(`  missing (${miss.length}): ${miss.map((f) => f.label).join(" | ") || "none"}`);
  console.log(`  placeholders: ${(draftText(d).match(/\[[^\]]+\]/g) ?? []).join(" ") || "none"}`);
  console.log(`  languages: ${d.extras.find((x) => /^(languages|bahasa)$/i.test(x.title))?.items.join(" ; ")}`);
  if (miss.length) fails++;
}
fs.writeFileSync(`.test-build/real-${TASK}.json`, JSON.stringify(saved, null, 2));
process.exit(fails ? 1 : 0);
