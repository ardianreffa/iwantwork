/**
 * TEST MODE ONLY. When the server is started with AI_MOCK=ok|fallback|quota, no real model is
 * called: canned screens from scripts/fixtures/ai-mock.json are streamed instead, so the app
 * can be tested without using AI quota. The model name shown is "mock/…".
 *   ok       → the first model answers
 *   fallback → the first model hits the free-model limit, the second does not exist, the third answers
 *   quota    → every model is refused
 */
import fs from "node:fs";
import path from "node:path";

import type { AICandidate } from "@/lib/ai-provider";
import type { TaskInput } from "@/lib/ai-tasks";
import type { MockPlan } from "@/lib/stream-openui";

export const mockMode = () => (["ok", "fallback", "quota"].includes(process.env.AI_MOCK ?? "") ? (process.env.AI_MOCK as "ok" | "fallback" | "quota") : null);

const LIMIT = JSON.stringify({ message: "You've used today's free-model requests. They reset at 00:00 UTC; see console.thesys.dev/limits.", type: "promotion_blocked", code: "429" });
const MISSING = JSON.stringify({ message: "Model not found", type: "invalid_request_error", code: "404" });

function fixtures(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts/fixtures/ai-mock.json"), "utf8"));
  } catch {
    return {};
  }
}

const q = JSON.stringify;

/** Proactive screens built from the request's own data, so tests can use any CV or search. */
function dynamicMock(input: TaskInput): string | null {
  if (input.task === "dictation-fix") {
    // typical mis-hearings, plus one pair that adds new words (the page must hide it)
    const pairs: [string, string][] = [["sequel", "SQL"], ["power bee eye", "Power BI"], ["eksel", "Excel"], ["dash board", "dashboard"], ["pelanggan", "enterprise B2B clients"]];
    const en = input.lang === "en";
    const said = input.answer.toLowerCase();
    const ch = pairs.filter(([h]) => said.includes(h));
    return [`root = Col([review])`, `review = DictationReview(${q(en ? "Possible misheard words" : "Kata yang mungkin salah dengar")}, [${ch.map((_, i) => `c${i}`).join(", ")}])`, ...ch.map(([h, m], i) => `c${i} = DictationChange(${q(h)}, ${q(m)})`)].join("\n");
  }
  if ((input.task === "cv-draft" || input.task === "cv-quick") && /Kilat Niaga/.test(input.text)) {
    // the Bima story: a draft that loses a few facts on purpose (45%, Indonesian, the student role),
    // so the "facts not in the CV yet" card can be tested
    const en = input.lang === "en";
    const draft = [
      `draft = CvDraft(${q("Growth Marketer")}, ${q(en ? "Growth marketer with 5 years in digital marketing, from ads to team leadership." : "Growth marketer dengan 5 tahun pengalaman pemasaran digital, dari iklan sampai memimpin tim.")}, [e1, e2, e3], [d1, d2], ["Meta Ads", "Google Ads", "Google Analytics 4", "SEO", "SQL", "Looker Studio", "A/B Testing", "Copywriting", "HubSpot", "Canva"], [${q(en ? "Results of the customer retention analysis" : "Hasil analisis retensi pelanggan")}], [x1, x2])`,
      `e1 = CvExperience("Senior Growth Marketer", "PT Kilat Niaga Digital", ${q(en ? "Jan 2023 - present" : "Jan 2023 - sekarang")}, [${q(en ? "Cut customer acquisition cost (CAC) by 30% through A/B tests on landing pages." : "Menurunkan biaya akuisisi pelanggan (CAC) 30% lewat uji A/B halaman landing.")}], "")`,
      `e2 = CvExperience("Marketing Manager", "PT Sinar Ritel Nusantara", ${q(en ? "Jan 2021 - Dec 2022" : "Jan 2021 - Des 2022")}, [${q(en ? "Led a marketing team of 12 people." : "Memimpin tim pemasaran 12 orang.")}, ${q(en ? "Ran a national branding campaign." : "Menjalankan kampanye branding nasional.")}, ${q(en ? "Wrote a monthly customer retention analysis." : "Menyusun analisis retensi pelanggan setiap bulan.")}], "")`,
      `e3 = CvExperience("Digital Marketing Specialist", "Kopi Senja Group", ${q(en ? "Jul 2019 - Dec 2020" : "Jul 2019 - Des 2020")}, [${q(en ? "Raised social media engagement by 25%." : "Menaikkan engagement media sosial 25%.")}, ${q(en ? "Managed an ad budget of IDR 150 million per month for Meta Ads and Google Ads." : "Mengelola anggaran iklan Rp150 juta per bulan untuk Meta Ads dan Google Ads.")}], "")`,
      `d1 = CvEducation(${q(en ? "Bachelor of Management" : "S1 Manajemen")}, "Universitas Indonesia", "2015 - 2019", [${q(en ? "GPA 3.75" : "IPK 3,75")}])`,
      `d2 = CvEducation(${q(en ? "Master of Management" : "S2 Magister Manajemen")}, "Universitas Gadjah Mada", "2019 - 2021", [${q(en ? "GPA 3.89" : "IPK 3,89")}])`,
      `x1 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["Google Ads Search Certification (2023)", "Meta Certified Digital Marketing Associate (2022)"])`,
      `x2 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "English (fluent, TOEFL ITP 560, IELTS 7.0)" : "Bahasa Inggris (aktif, TOEFL ITP 560, IELTS 7.0)")}])`,
    ];
    if (input.task === "cv-draft") return [`root = Col([draft])`, ...draft].join("\n");
    return [`root = Col([result])`, `result = CvResult(draft, "highlight", ${q(en ? "Clear and modern for HR who read your CV directly." : "Rapi dan modern untuk HR yang membaca langsung.")})`, ...draft].join("\n");
  }
  if (input.task === "cv-style") {
    // colour from the wish, a different preset for each "Try another style"
    const w = input.wish.toLowerCase();
    const colour = /hijau|green/.test(w) ? "#2f6b3a" : /merah|red/.test(w) ? "#8a2236" : /ungu|purple/.test(w) ? "#5b3a8a" : /oranye|orange/.test(w) ? "#b4531a" : /biru|blue/.test(w) ? "#1f5fbf" : "#0b6e69";
    const bold = /berani|bold|brave|tegas|kuat/.test(w);
    const presets = [
      { layout: "boldname", font: "display", heading: bold ? "pill" : "underline", band: `AccentBand("top", "${bold ? "thick" : "thin"}")`, shapes: bold ? [`"circle", "top-right", "solid", "l"`, `"dot-grid", "bottom", "soft", "m"`, `"line", "side-left", "solid", "m"`, `"corner-block", "behind-name", "soft", "m"`] : [`"circle", "top-right", "soft", "s"`] },
      { layout: "accentgrid", font: "serif", heading: "number", band: `AccentBand("left", "thick")`, shapes: [`"corner-block", "top-right", "solid", "m"`, `"circle", "bottom", "soft", "l"`, `"dot-grid", "top-left", "solid", "m"`] },
      { layout: "sideprofile", font: "arimo", heading: "caps", band: null, shapes: [`"band", "bottom", "solid", "m"`, `"circle", "behind-name", "soft", "l"`, `"dot-grid", "top-right", "soft", "s"`, `"line", "top-left", "solid", "m"`, `"corner-block", "side-left", "soft", "s"`] },
    ];
    const p0 = presets[input.avoid.length % presets.length];
    // the layout stays the user's template unless the wish asks for another one
    const p = input.layoutFree ? p0 : { ...p0, layout: input.current.template };
    const en = input.lang === "en";
    const reason = [en ? "Bold green accents and strong headings make your marketing CV stand out." : "Aksen hijau tegas dan judul kuat membuat CV pemasaranmu menonjol.", en ? "Numbered sections and a serif voice feel organised yet creative." : "Bagian bernomor dan huruf serif terasa rapi sekaligus kreatif.", en ? "Quiet capitals and soft shapes keep the page calm and readable." : "Kapital tenang dan bentuk lembut menjaga halaman tetap nyaman dibaca."][input.avoid.length % 3];
    return [
      `root = Col([card])`,
      `card = StyleCard(${q(reason)}, ${q(colour)}, layout, font, section, [${p.shapes.map((_, i) => `s${i}`).join(", ")}]${p.band ? ", band" : ""})`,
      `layout = Layout(${q(p.layout)})`,
      `font = FontPair(${q(p.font)})`,
      `section = SectionStyle(${q(p.heading)})`,
      ...(p.band ? [`band = ${p.band}`] : []),
      ...p.shapes.map((s, i) => `s${i} = Shape(${s})`),
    ].join("\n");
  }
  if (!("data" in input) || input.task === "ask") return null;
  const d = JSON.parse(input.data) as Record<string, never>;
  const en = input.lang === "en";
  if (input.task === "missing-form") {
    const slots = (d.slots ?? []) as { id: string; placeholder: string }[];
    const fields = slots.slice(0, 8).map((s, i) => {
      const isNum = /jumlah|angka|persen|number|count|%/i.test(s.placeholder);
      const isPeriod = /periode|period|tahun|year/i.test(s.placeholder);
      return `f${i} = MissingField(${q(s.id)}, ${q((en ? "What goes in " : "Apa isi ") + s.placeholder + "?")}, ${q(isNum ? "number" : isPeriod ? "text" : "text")}, ${q(en ? "Recruiters look for concrete facts." : "Perekrut mencari fakta yang jelas.")})`;
    });
    const extra = ((d.missing ?? []) as string[]).slice(0, 2).map((m, i) => `g${i} = MissingField("", ${q(m)}, "text", ${q(en ? "A recruiter expects it." : "Perekrut mengharapkannya.")})`);
    const links = ((d.links ?? []) as string[]).map((k, i) => `l${i} = MissingField(${q("link:" + k)}, ${q((en ? "Your " : "Profil ") + k + (en ? " profile (optional)" : " kamu (opsional)"))}, "text", ${q(en ? "Recruiters for this role often check it." : "Perekrut untuk peran ini sering melihatnya.")})`);
    const refs = [...fields.map((_, i) => `f${i}`), ...extra.map((_, i) => `g${i}`), ...links.map((_, i) => `l${i}`)];
    return [`root = Col([form])`, `form = MissingInfoForm(${q(en ? "Fill in what your CV still lacks" : "Lengkapi yang masih kurang")}, [${refs.join(", ")}], ${q(en ? "Only what you type is added." : "Hanya yang kamu ketik yang ditambahkan.")})`, ...fields, ...extra, ...links].join("\n");
  }
  if (input.task === "cv-check") {
    const counts = (d.counts ?? {}) as Record<string, number>;
    const order = ["numbers", "empty", "placeholders", "noResults", "spelling"].filter((k) => counts[k] > 0);
    const items = order.map((k, i) => `i${i} = CheckItem(${q(k)}, ${q(en ? `Fix the ${k} issues first.` : `Perbaiki masalah ${k} dulu.`)})`);
    return [`root = Col([check])`, `check = CvCheck(${q(en ? "Your CV is on its way; a few fixes will make it stronger." : "CV-mu sudah bagus; beberapa perbaikan akan membuatnya lebih kuat.")}, [${items.map((_, i) => `i${i}`).join(", ")}])`, ...items].join("\n");
  }
  if (input.task === "template-advice") {
    const portal = (d.goal as { apply?: string } | undefined)?.apply !== "direct";
    const picks = portal ? ["classic", "modern"] : ["modern", "sidebar"];
    return [`root = Col([adv])`, `adv = TemplateAdvice(${q(en ? "Templates for your goal" : "Template untuk tujuanmu")}, [p1, p2])`, `p1 = TemplatePick(${q(picks[0])}, ${q(portal ? (en ? "One column, read well by job portals (ATS)." : "Satu kolom, mudah dibaca portal (ATS).") : en ? "Clear and modern for HR who read it directly." : "Rapi dan modern untuk HR yang membaca langsung.")})`, `p2 = TemplatePick(${q(picks[1])}, ${q(en ? "A second option with the same strengths." : "Pilihan kedua dengan kelebihan serupa.")})`].join("\n");
  }
  if (input.task === "jobs-top") {
    const jobs = ((d.jobs ?? []) as { id: string; title: string; have?: string[] }[]).slice(0, 3);
    const tm = jobs.map((j, i) => `t${i} = TopMatch(${q(j.id)}, ${q((en ? "Shares your skills: " : "Sama dengan keahlianmu: ") + ((j.have ?? []).join(", ") || "-"))})`);
    return [`root = Col([top, note])`, `top = TopMatches(${q(en ? "Best matches for your CV" : "Paling cocok untuk CV-mu")}, [${tm.map((_, i) => `t${i}`).join(", ")}])`, ...tm, `note = HonestNote("ai", ${q(en ? "This ranking is an AI judgement from the posts and your CV." : "Urutan ini penilaian AI dari lowongan dan CV-mu.")})`].join("\n");
  }
  if (input.task === "jobs-retry") {
    const kw = ((d.search as { keywords?: string[] } | undefined)?.keywords ?? ["admin"])[0];
    return [
      `root = Col([ideas, note])`,
      `ideas = SearchIdeas(${q(en ? "Try these searches" : "Coba pencarian ini")}, [a, b, c])`,
      `a = SearchIdea(${q(en ? "Whole country" : "Seluruh negeri")}, [${q(kw)}], "id", "", ${q(en ? "No city limit." : "Tanpa batas kota.")})`,
      `b = SearchIdea("Remote", [${q(kw)}], "id", "remote")`,
      `c = SearchIdea(${q(en ? "Broader keyword" : "Kata kunci lebih umum")}, ["customer service"], "id", "Jakarta")`,
      `note = HonestNote("source", ${q(en ? "The buttons search the real job sites again." : "Tombolnya mencari lagi di situs lowongan asli.")})`,
    ].join("\n");
  }
  if (input.task === "interview-prep") {
    const title = (d.job as { title?: string } | undefined)?.title ?? "";
    return [`root = Col([brief])`, `brief = PrepBrief(${q(title)}, [p1, p2, p3], ${q(en ? "Questions come one by one, about 10 minutes." : "Pertanyaan datang satu per satu, sekitar 10 menit.")})`, `p1 = PrepPoint("Customer handling", ${q(en ? "The post asks for service skills." : "Lowongan meminta kemampuan layanan.")}, ${q(en ? "Mention your bank internship." : "Sebut magangmu di bank.")})`, `p2 = PrepPoint("Teamwork", "-", "-")`, `p3 = PrepPoint("Motivation", "-", "-")`].join("\n");
  }
  return null;
}

export function mockFor(input: TaskInput): (c: AICandidate) => MockPlan {
  const mode = mockMode()!;
  const f = fixtures();
  const key = input.task === "ask" ? `ask:${input.page}` : input.task;
  // cv-quick for any other story: the cv-draft fixture inside a CvResult
  const quick = input.task === "cv-quick" && f["cv-draft"] ? f["cv-draft"].replace("root = Col([draft])", 'root = Col([result])\nresult = CvResult(draft, "modern", "Clean and ATS-friendly for service roles.")') : null;
  const program = dynamicMock(input) ?? quick ?? f[key] ?? f[input.task] ?? `root = Col([HonestNote("ai", "Mock screen for ${key}.")])`;
  let i = 0;
  return () => {
    const n = i++;
    if (mode === "quota") return { fail: LIMIT };
    if (mode === "fallback" && n === 0) return { fail: LIMIT };
    if (mode === "fallback" && n === 1) return { fail: MISSING };
    return { program };
  };
}
