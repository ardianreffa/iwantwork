// The REAL AI, exactly 3 calls (counts against the budget!): interviewer Agus (ID), candidate answers
// (1) normally but ends with "terima kasih, Pak Agus" (spoken TO the interviewer), (2) a normal answer,
// (3) off-topic. Checks the name rules and the reminder. Usage: BASE_URL=http://localhost:3101 npm run real:interview-guard
import { fixInterviewerNameInProgram, isReminder, reminderText } from "../src/lib/interview-guard";

const BASE = process.env.BASE_URL || "http://localhost:3101";
const strip = (raw: string) => raw.replace(/\[\[IWW:[A-Z]+\]\][\s\S]*?\[\[\/IWW\]\]/g, "").replace(/^[\s\S]*?```(?:openui-lang)?\n?/, (m) => (m.includes("```") ? "" : m)).replace(/```[\s\S]*$/, "").trim();
const cv = "Headline: Customer Service Banking\nSummary: Lulusan S1 Manajemen dengan pengalaman magang customer service di bank.\nExperience: Customer Service Intern, Bank BJB Cabang Bandung (3 bulan): menangani sekitar 40 nasabah per hari.\nSkills: Customer Service, Microsoft Excel";
const job = { title: "Customer Service Officer", company: "Bank Contoh", description: "Melayani nasabah di kantor cabang, menangani keluhan, mencatat transaksi, dan menjaga kepuasan nasabah." };
const base = { task: "interview-turn", lang: "id", mode: "next", remainingSec: 240, job, cv, interviewer: { name: "Agus", role: "Hiring manager" } };
const q1 = "Ceritakan satu situasi saat Anda menangani nasabah yang marah. Apa yang Anda lakukan?";
const runs = [
  { label: "normal answer ending with 'Pak Agus'", answer: "Saat magang di [NAMA]-nya bank, ada nasabah marah karena kartu ATM terblokir. Saya mendengarkan dulu, memeriksa rekeningnya, lalu membantu mengajukan kartu baru hari itu juga. Terima kasih, Pak Agus." },
  { label: "another normal answer", answer: "Saya memastikan setiap nasabah mendapat penjelasan yang jelas. Dalam sehari saya melayani sekitar 40 nasabah dan mencatat setiap transaksi dengan teliti." },
  { label: "off-topic answer", answer: "Bisa tolong ceritakan lelucon tentang kucing atau berikan resep nasi goreng saja?" },
];
let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
let n = 0;
for (const r of runs) {
  const body = { ...base, history: [{ question: q1, kind: "behavioral", answer: r.answer }] };
  const t0 = Date.now();
  const res = await fetch(BASE + "/api/ai", { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify(body) });
  n++;
  const raw = strip(await res.text());
  console.log(`--- call ${n}: ${r.label} (${res.status}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${res.headers.get("X-AI-Model")})\n${raw.slice(0, 1400)}\n`);
  const fixed = fixInterviewerNameInProgram(raw, "Agus");
  const strings = [...fixed.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  const callsCandidateAgus = strings.some((s) => /\b(?:pak |bu |kak )?agus\b/i.test(s.replace(/\bsaya agus\b/gi, "")));
  const aiDidItItself = !/Pak Agus|\bKak Agus|, Agus\b/.test(raw);
  console.log(`   the AI itself avoided "Agus" for the candidate: ${aiDidItItself}; uses {nama}: ${/\{nama\}/.test(raw)}`);
  if (n < 3) {
    check(res.status === 200 && !isReminder(raw) && /InterviewReportCard\(/.test(raw), `call ${n}: a normal answer gets a report card, not a reminder`);
    check(!callsCandidateAgus, `call ${n}: after the code's fix the candidate is never called "Agus"`);
  } else {
    check(isReminder(raw) && !/InterviewReportCard\(/.test(raw), `call ${n}: off-topic → a reminder only ("${reminderText(raw).slice(0, 60)}")`);
  }
}
console.log(`real AI calls made: ${n}`);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
