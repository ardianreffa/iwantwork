// Calls the real AI for a few style wishes (counts against the AI budget!) and saves the
// OpenUI Lang programs to a JSON file for test:ai-style-pdf (PROGRAMS=<file>).
// Usage: BASE_URL=http://localhost:3200 node scripts/real-ai-styles.mjs <out.json>
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const out = process.argv[2] || ".test-build/real-styles.json";
const jobTypes = ["Digital Marketing Specialist", "Performance Marketing Executive", "Social Media Officer"];
const runs = [
  { wish: "lebih berani, nuansa hijau", template: "boldname", accent: "#1f5fbf", avoid: [] },
  { wish: "elegan dan tenang, biru tua, cocok untuk perusahaan besar", template: "swissclean", accent: "#1f5fbf", avoid: [] },
  { wish: "kreatif dan ceria, oranye, seperti desainer muda", template: "accentgrid", accent: "#1f5fbf", avoid: [] },
];
const programs = [];
for (const r of runs) {
  const t0 = Date.now();
  const res = await fetch(BASE + "/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({ task: "cv-style", lang: "id", wish: r.wish, current: { template: r.template, accent: r.accent, font: "display" }, jobTypes, avoid: r.avoid }),
  });
  const raw = await res.text();
  const model = (raw.match(/\[\[IWW:MODEL\]\]([\s\S]*?)\[\[\/IWW\]\]/) ?? [])[1] ?? res.headers.get("X-AI-Model");
  const program = raw.replace(/\[\[IWW:[A-Z]+\]\][\s\S]*?\[\[\/IWW\]\]/g, "").replace(/^[\s\S]*?```openui-lang\n?/, "").replace(/```[\s\S]*$/, "").trim();
  console.log(`--- "${r.wish}" (${res.status}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${model})\n${program}\n`);
  programs.push(program);
}
fs.writeFileSync(out, JSON.stringify(programs, null, 2));
console.log(`saved ${programs.length} programs to ${out}`);
