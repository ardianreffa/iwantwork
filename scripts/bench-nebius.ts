// Nebius benchmark: the A/B/C test prompts (the /uji page was removed before deploy), one run each, with the app's real system prompt.
// Uses real Nebius calls (3 per model). Build and run:
//   npx esbuild scripts/bench-nebius.ts --bundle --platform=node --format=esm --alias:@=./src \
//     --loader:.json=json --outfile=/tmp/bench.mjs --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
//   node /tmp/bench.mjs deepseek-ai/DeepSeek-V4.1-Flash-1017,zai-org/GLM-5.4 results.json
import fs from "node:fs";

import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { createParser, generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const spec = librarySpec as any;
import { streamText } from "ai";

import { checkHonesty } from "@/lib/honesty";

const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const { promptOptions, ...library } = librarySpec as unknown as LibrarySpec & { promptOptions: PromptOptions };
const system = generateSystemPrompt({ library, promptOptions });

const models = process.argv[2].split(",");
const TESTS = [
  { label: "A", expect: "JobMatchCard", lang: "id", prompt: "UI language: Bahasa Indonesia. Write every visible word in Bahasa Indonesia.\nCV saya: lulusan S1 Sistem Informasi, 2 tahun jadi admin data, bisa Excel dan sedikit SQL. Seberapa cocok saya dengan lowongan 'Junior Data Analyst' di PT Maju Digital, Jakarta (Hybrid)? Lowongan itu meminta SQL, Python, Tableau, statistik dasar, dan A/B testing; gaji dan syaratnya ditulis lengkap." },
  { label: "B", expect: "SkillRadar", lang: "en", prompt: "UI language: English. Write every visible word in English.\nCompare my skills with what a Digital Marketing Specialist job asks for. My skills: SEO 70, copywriting 85, Google Ads 40, data analytics 50, graphic design 60, social media 80. The job asks: SEO 80, copywriting 70, Google Ads 85, data analytics 75, graphic design 40, social media 70." },
  { label: "C", expect: "InterviewReportCard", lang: "en", prompt: "UI language: English. Write every visible word in English.\nInterview question: 'Tell me about yourself.' My answer: 'Hi, my name is Rina. I studied management. I like working in a team. I did a 3-month internship at a bank and handled 40 customers a day. I am hard-working and eager to learn. That's it.' Please assess my answer." },
];
const ID_WORDS = /\b(dan|yang|untuk|dengan|kamu|saya|tidak|lowongan|keahlian|jawaban|kurang)\b/gi;
const EN_WORDS = /\b(the|and|your|with|for|skills?|answer|missing|you)\b/gi;

const out: unknown[] = [];
for (const modelId of models) {
  const fetchWithEffort: typeof fetch = async (url, init) => {
    if (init?.body && typeof init.body === "string") {
      const b = JSON.parse(init.body);
      if (process.env.EFFORT !== "omit") b.reasoning_effort = "none";
      init = { ...init, body: JSON.stringify(b) };
    }
    return fetch(url, init);
  };
  const nebius = createOpenAI({ apiKey: env.NEBIUS_API_KEY, baseURL: "https://api.tokenfactory.nebius.com/v1", fetch: fetchWithEffort });
  for (const t of TESTS) {
    const t0 = Date.now();
    let first: number | null = null;
    let text = "";
    let err = "";
    let usage: Record<string, unknown> = {};
    try {
      const r = streamText({ model: nebius.chat(modelId), system, prompt: t.prompt, maxRetries: 0 });
      for await (const p of r.fullStream) {
        if (p.type === "text-delta") {
          first ??= Date.now() - t0;
          text += p.text;
        }
        if (p.type === "error") throw p.error;
        if (p.type === "finish") usage = p.totalUsage as Record<string, unknown>;
      }
    } catch (e) {
      const x = e as { responseBody?: string; message?: string };
      err = (x.responseBody || x.message || String(e)).slice(0, 400);
    }
    const total = Date.now() - t0;
    const program = text.replace(/^[\s\S]*?```(?:openui-lang)?\n?/, "").replace(/```[\s\S]*$/, "") || text;
    let parseErrors: string[] = [];
    let comps: string[] = [];
    try {
      const res = createParser(spec.schema, spec.root).parse(program) as { meta?: { errors?: { message: string; severity?: string }[] }; root?: unknown };
      parseErrors = (res.meta?.errors ?? []).filter((e) => e.severity !== "warning").map((e) => e.message).slice(0, 3);
      if (!res.root) parseErrors.push("no root");
    } catch (e) {
      parseErrors = [String(e).slice(0, 120)];
    }
    comps = [...new Set([...program.matchAll(/\b([A-Z][A-Za-z]+)\(/g)].map((m) => m[1]))];
    const strings = [...program.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join(" ");
    // invented facts: numbers in the visible text that are not in the question (scores 0-100 from the
    // question's numbers are allowed in SkillPoint/JobMatchCard args, which are not strings)
    const given = new Set(t.prompt.match(/\d+/g) ?? []);
    const honesty = [...new Set((strings.match(/\d+/g) ?? []).filter((n) => !given.has(n) && !/^[1-5]$/.test(n)))];
    void checkHonesty;
    const id = (strings.match(ID_WORDS) ?? []).length;
    const en = (strings.match(EN_WORDS) ?? []).length;
    const row = { model: modelId, test: t.label, err, firstMs: first, totalMs: total, expectOk: comps.includes(t.expect), comps: comps.join(","), parseErrors, honestyFlags: honesty, lang: t.lang, idWords: id, enWords: en, usage };
    out.push({ ...row, program });
    console.log(JSON.stringify(row));
    if (/billing|suspend|payment|insufficient/i.test(err)) {
      console.log("STOP: billing refusal");
      fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
      process.exit(2);
    }
  }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
