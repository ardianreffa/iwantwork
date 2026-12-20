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
import { type EditorFont, type FreeKind, PAGE_PT, programFromStyle, SNAP, styleFromProgram } from "@/lib/ai-style";
import { pageFacts } from "@/lib/design-ai-edit";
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
  if (input.task === "interview-turn" && input.mode === "next") {
    const said = input.history.at(-1)?.answer ?? "";
    const en = input.lang === "en";
    // test: an off-topic answer gets a reminder only, no report card
    if (/!!offtopic/.test(said)) return `root = Col([r])\nr = InterviewReminder(${q(en ? "Let's stay on the interview: please answer the question I asked." : "Mari kembali ke wawancara: tolong jawab pertanyaan yang saya ajukan.")})`;
    // test: the AI calls the candidate by the interviewer's own name (the code must fix it)
    if (/!!name/.test(said) && fixtures()["interview-turn"]) {
      const n = input.interviewer.name;
      return fixtures()["interview-turn"].replace(/transition = InterviewTransition\("[^"]*"\)/, `transition = InterviewTransition(${q(en ? `Thank you, Mr ${n}. That was a clear answer. I am ${n}, by the way.` : `Terima kasih, Pak ${n}. Jawaban yang jelas. Saya ${n}, omong-omong.`)})`);
    }
  }
  if (input.task === "style-edit") return styleEditMock(input);
  if (input.task === "dictation-fix") {
    // typical mis-hearings, plus one pair that adds new words (the page must hide it)
    const pairs: [string, string][] = [["sequel", "SQL"], ["power bee eye", "Power BI"], ["eksel", "Excel"], ["dash board", "dashboard"], ["pelanggan", "enterprise B2B clients"]];
    const en = input.lang === "en";
    const said = input.answer.toLowerCase();
    const ch = pairs.filter(([h]) => said.includes(h));
    return [`root = Col([review])`, `review = DictationReview(${q(en ? "Possible misheard words" : "Kata yang mungkin salah dengar")}, [${ch.map((_, i) => `c${i}`).join(", ")}])`, ...ch.map(([h, m], i) => `c${i} = DictationChange(${q(h)}, ${q(m)})`)].join("\n");
  }
  if ((input.task === "cv-draft" || input.task === "cv-quick") && EXAMPLE_MOCKS.some((m) => m.match.test(input.text))) {
    // the other example stories (lib/sample-story): each mock drops one fact on purpose
    const m = EXAMPLE_MOCKS.find((x) => x.match.test(input.text))!;
    const lines = m.build(input.lang === "en");
    if (input.task === "cv-draft") return [`root = Col([draft])`, ...lines].join("\n");
    return [`root = Col([result])`, `result = CvResult(draft, ${q(m.template)}, ${q(input.lang === "en" ? m.reason[0] : m.reason[1])})`, ...lines].join("\n");
  }
  if ((input.task === "cv-draft" || input.task === "cv-quick") && /Kilat Niaga/.test(input.text)) {
    // the Bima story: a draft that loses a few facts on purpose (45%, Indonesian, the student role),
    // so the "facts not in the CV yet" card can be tested
    const en = input.lang === "en";
    const draft = [
      `draft = CvDraft(${q("Growth Marketer")}, ${q(en ? "Growth marketer with 7 years of experience in digital marketing, from ads to team leadership. Skilled in Meta Ads, Google Ads, SQL and A/B testing. Cut CAC by 30% at PT Kilat Niaga Digital." : "Growth marketer dengan 7 tahun pengalaman pemasaran digital, dari iklan sampai memimpin tim. Menguasai Meta Ads, Google Ads, SQL, dan A/B testing. Menurunkan CAC 30% di PT Kilat Niaga Digital.")}, [e1, e2, e3], [d1, d2], ["Meta Ads", "Google Ads", "Google Analytics 4", "SEO", "SQL", "Looker Studio", "A/B Testing", "Copywriting", "HubSpot", "Canva"], [${q(en ? "Results of the customer retention analysis" : "Hasil analisis retensi pelanggan")}], [x1, x2])`,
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
  if (input.task === "fact-translate") {
    // a stand-in translation: the fixed lines of the example stories, else the line itself
    const known: Record<string, [string, string]> = {
      "menaikkan konversi 45%": ["Raised conversion by 45% through A/B tests on landing pages.", "Menaikkan konversi 45% lewat uji A/B halaman landing."],
      "raised conversion by 45%": ["Raised conversion by 45% through A/B tests on landing pages.", "Menaikkan konversi 45% lewat uji A/B halaman landing."],
      "kepala divisi humas": ["Head of Public Relations, Management Student Association (2018 – 2019)", "Kepala Divisi Humas Himpunan Mahasiswa Manajemen (2018 – 2019)"],
      "head of public relations": ["Head of Public Relations, Management Student Association (2018 – 2019)", "Kepala Divisi Humas Himpunan Mahasiswa Manajemen (2018 – 2019)"],
      "lebih dari 300 bukti": ["Checked more than 300 transaction receipts.", "Memeriksa lebih dari 300 bukti transaksi."],
      "lowered hosting costs by 25%": ["Lowered hosting costs by 25%.", "Menurunkan biaya hosting 25%."],
    };
    const out = input.lines.map((l) => {
      const k = Object.keys(known).find((x) => l.toLowerCase().includes(x));
      return k ? known[k][input.lang === "en" ? 0 : 1] : l;
    });
    return [`root = Col([lines])`, `lines = FactLines([${out.map((x) => q(x)).join(", ")}])`].join("\n");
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

const EXAMPLE_MOCKS: { match: RegExp; template: string; reason: [string, string]; build: (en: boolean) => string[] }[] = [
  {
    // Sari (fresh graduate, accounting): drops the 300 receipts
    match: /KAP Hadi Wijaya/,
    template: "classic",
    reason: ["A plain one-column CV that job portals for audit roles read well.", "Satu kolom polos yang mudah dibaca portal lowongan audit."],
    build: (en) => [
      `draft = CvDraft(${q(en ? "Accounting Graduate" : "Lulusan Akuntansi")}, ${q(en ? "Accounting graduate from Universitas Gadjah Mada with a 3.62 GPA and audit internship experience. Holds the Brevet A and B tax certificate." : "Lulusan S1 Akuntansi Universitas Gadjah Mada dengan IPK 3,62 dan pengalaman magang audit. Memiliki sertifikat Brevet Pajak A dan B.")}, [e1, e2], [d1], ["Microsoft Excel", "Accurate", ${q(en ? "Bookkeeping" : "Pembukuan")}, ${q(en ? "Bank reconciliation" : "Rekonsiliasi bank")}, "PPh 21"], [${q(en ? "Internship results" : "Hasil magang")}], [x2, x3])`,
      `e1 = CvExperience("Audit Intern", "KAP Hadi Wijaya & Rekan", ${q(en ? "Feb 2024 - May 2024" : "Feb 2024 - Mei 2024")}, [${q(en ? "Helped audit 6 clients." : "Membantu audit 6 klien.")}, ${q(en ? "Prepared 12 audit working papers." : "Menyusun 12 kertas kerja audit.")}], "")`,
      `e2 = CvExperience(${q(en ? "Treasurer" : "Bendahara")}, ${q(en ? "Accounting Student Association" : "Himpunan Mahasiswa Akuntansi")}, "2022 - 2023", [${q(en ? "Managed IDR 45 million of event funds for 8 events." : "Mengelola dana kegiatan Rp45 juta untuk 8 acara.")}], "")`,
      `d1 = CvEducation(${q(en ? "Bachelor of Accounting" : "S1 Akuntansi")}, "Universitas Gadjah Mada", "2020 - 2024", [${q(en ? "GPA 3.62" : "IPK 3,62")}, ${q(en ? "Thesis: tax compliance of small businesses in Sleman" : "Skripsi: kepatuhan pajak UMKM di Sleman")}])`,
      `x2 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["Brevet Pajak A & B, IAI (2023)"])`,
      `x3 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "Indonesian (native)" : "Bahasa Indonesia (bahasa ibu)")}, ${q(en ? "English (fluent, TOEFL ITP 540)" : "Bahasa Inggris (aktif, TOEFL ITP 540)")}])`,
    ],
  },
  {
    // Miguel (software engineer): drops the 25% hosting cost
    match: /Lakbay Tech/,
    template: "modern",
    reason: ["Clean and ATS-friendly, the way tech recruiters scan CVs.", "Rapi dan ramah ATS, cara perekrut teknologi membaca CV."],
    build: (en) => [
      `draft = CvDraft("Backend Engineer", ${q(en ? "- Built REST APIs serving 2 million requests per day\n- Cut average API response time by 40% with Redis caching" : "- Membangun REST API dengan 2 juta request per hari\n- Memangkas waktu respons API rata-rata 40% dengan caching Redis")}, [e1, e2], [d1], ["Node.js", "TypeScript", "React", "PostgreSQL", "Redis", "AWS", "Docker", "GitHub Actions"], [], [x1, x2])`,
      `e1 = CvExperience("Backend Engineer", "Lakbay Tech", ${q(en ? "Mar 2022 - present" : "Mar 2022 - sekarang")}, [${q(en ? "Built REST APIs in Node.js and TypeScript that serve 2 million requests per day." : "Membangun REST API dengan Node.js dan TypeScript yang melayani 2 juta request per hari.")}, ${q(en ? "Cut average API response time by 40% with Redis caching." : "Memangkas waktu respons API rata-rata 40% dengan caching Redis.")}, ${q(en ? "Moved 15 services to AWS (ECS, Lambda, RDS)." : "Memindahkan 15 layanan ke AWS (ECS, Lambda, RDS).")}], "Manila")`,
      `e2 = CvExperience("Junior Full-Stack Developer", "Isla Commerce", ${q(en ? "Jan 2021 - Feb 2022" : "Jan 2021 - Feb 2022")}, [${q(en ? "Built React screens for an online shop with 50,000 monthly users." : "Membuat layar React untuk toko online dengan 50.000 pengguna per bulan.")}, ${q(en ? "Wrote tests that raised code coverage from 45% to 80%." : "Menulis tes yang menaikkan code coverage dari 45% menjadi 80%.")}], "")`,
      `d1 = CvEducation(${q(en ? "BS Computer Science" : "S1 Ilmu Komputer")}, "University of the Philippines Diliman", "2016 - 2020", ["Cum laude"])`,
      `x1 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["AWS Certified Developer - Associate (2023)"])`,
      `x2 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "Filipino (native)" : "Bahasa Filipina (bahasa ibu)")}, ${q(en ? "English (fluent)" : "Bahasa Inggris (aktif)")}])`,
    ],
  },
  {
    // Aisyah (UX/UI designer): drops Malay (her native language); code adds it back
    match: /Kedai Pay/,
    template: "accentgrid",
    reason: ["A creative layout with a QR code to your Behance portfolio.", "Tata letak kreatif dengan kode QR ke portofolio Behance-mu."],
    build: (en) => [
      `draft = CvDraft("Senior Product Designer", ${q(en ? "UX/UI designer with more than four years of experience in product design and design systems. Raised completed payments by 18% with a checkout redesign." : "Desainer UX/UI dengan lebih dari empat tahun pengalaman desain produk dan design system. Menaikkan pembayaran selesai 18% lewat desain ulang checkout.")}, [e1, e2], [d1], ["Figma", "Adobe XD", "Illustrator", "Prototyping", "User research", "Usability testing", "Design systems", "HTML/CSS"], [], [x1, x2])`,
      `e1 = CvExperience("Senior Product Designer", "Kedai Pay", ${q(en ? "Jun 2022 - present" : "Jun 2022 - sekarang")}, [${q(en ? "Redesigned the checkout flow and raised completed payments by 18%." : "Mendesain ulang alur checkout dan menaikkan pembayaran selesai 18%.")}, ${q(en ? "Ran 30 user interviews." : "Melakukan 30 wawancara pengguna.")}, ${q(en ? "Built a design system with 120 components used by four product teams." : "Membangun design system dengan 120 komponen yang dipakai empat tim produk.")}], "Kuala Lumpur")`,
      `e2 = CvExperience("UI/UX Designer", "Rimba Studio", ${q(en ? "Jul 2020 - May 2022" : "Jul 2020 - Mei 2022")}, [${q(en ? "Designed 12 mobile apps for clients." : "Mendesain 12 aplikasi mobile untuk klien.")}, ${q(en ? "Cut design hand-off time from five days to two." : "Memangkas waktu serah terima desain dari lima hari menjadi dua.")}], "")`,
      `d1 = CvEducation(${q(en ? "Bachelor of Design (Multimedia)" : "Sarjana Desain (Multimedia)")}, "Multimedia University", "2016 - 2020", ["CGPA 3.71"])`,
      `x1 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["Google UX Design Certificate (2021)"])`,
      `x2 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "English (fluent)" : "Bahasa Inggris (aktif)")}, ${q(en ? "Mandarin (basic)" : "Bahasa Mandarin (dasar)")}])`,
    ],
  },
  {
    // Linh (barista / cashier, Vietnam): drops the 18 months without cash differences (a fact the
    // story check finds: single digits are not checked, so they are all kept)
    match: /Saigon Bean Coffee/,
    template: "classic",
    reason: ["Clear and ATS-friendly for service and retail jobs.", "Rapi dan ramah ATS untuk pekerjaan layanan dan ritel."],
    build: (en) => [
      `draft = CvDraft("Shift Lead Barista", ${q(en ? "Shift lead barista with more than four years of customer-facing work in coffee and retail. Leads a team of 6 baristas and cut waiting time from 7 to 4 minutes." : "Shift lead barista dengan lebih dari empat tahun pengalaman melayani pelanggan. Memimpin 6 barista dan memangkas waktu tunggu dari 7 menjadi 4 menit.")}, [e1, e2], [d1], ["Espresso and latte art", "POS cash register", "Cash handling", "Customer service", "Stock counting", "Training new staff"], [], [x1, x2])`,
      `e1 = CvExperience("Shift Lead Barista", "Saigon Bean Coffee", ${q(en ? "Aug 2023 - present" : "Agu 2023 - sekarang")}, [${q(en ? "Lead a team of 6 baristas on the morning shift serving about 350 cups a day." : "Memimpin 6 barista di shift pagi yang melayani sekitar 350 cangkir per hari.")}, ${q(en ? "Cut average waiting time from 7 minutes to 4 minutes by changing how orders are taken at rush hour." : "Memangkas waktu tunggu rata-rata dari 7 menjadi 4 menit dengan mengubah cara menerima pesanan saat jam sibuk.")}, ${q(en ? "Trained every new barista: 9 people so far." : "Melatih setiap barista baru: 9 orang sejauh ini.")}], "Ho Chi Minh City")`,
      `e2 = CvExperience("Cashier", "Mekong Mart", "Jan 2021 - Jul 2023", [${q(en ? "Handled about 200 customers a day." : "Melayani sekitar 200 pelanggan per hari.")}, ${q(en ? "Closed the till every evening." : "Menutup kas setiap malam.")}], "Ho Chi Minh City")`,
      `d1 = CvEducation(${q(en ? "High school diploma" : "Ijazah SMA")}, "Le Hong Phong High School", "2020", [])`,
      `x1 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["Food Safety Certificate (2023)", "Barista Skills Level 2 (2022)"])`,
      `x2 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "Vietnamese (native)" : "Bahasa Vietnam (bahasa ibu)")}, ${q(en ? "English (good, used at work)" : "Bahasa Inggris (baik, dipakai di tempat kerja)")}])`,
    ],
  },
  {
    // Jordan (warehouse associate, US résumé): keeps every fact
    match: /Buckeye Fulfillment/,
    template: "modern",
    reason: ["A clean one-page US résumé that applicant tracking systems read well.", "Résumé AS satu halaman yang rapi dan mudah dibaca sistem ATS."],
    build: (en) => [
      `draft = CvDraft("Warehouse Associate", ${q(en ? "Warehouse associate with more than six years of hands-on work in fulfillment and retail. Picks and packs about 180 orders per shift with 99.6% accuracy." : "Staf gudang dengan lebih dari enam tahun pengalaman di fulfillment dan ritel. Mengambil dan mengemas sekitar 180 pesanan per shift dengan akurasi 99,6%.")}, [e1, e2], [d1], ["Order picking and packing", "RF scanners", "Forklift and reach truck", "Inventory cycle counts", "Shipping and receiving", "Microsoft Excel", "Customer service"], [], [x1, x2])`,
      `e1 = CvExperience("Warehouse Associate", "Buckeye Fulfillment Center", ${q(en ? "May 2022 - present" : "Mei 2022 - sekarang")}, [${q(en ? "Pick and pack about 180 orders per shift with a 99.6% accuracy rate." : "Mengambil dan mengemas sekitar 180 pesanan per shift dengan akurasi 99,6%.")}, ${q(en ? "Certified forklift and reach truck operator." : "Operator forklift dan reach truck bersertifikat.")}, ${q(en ? "Trained 5 new hires on the scanning system." : "Melatih 5 karyawan baru memakai sistem pemindai.")}, ${q(en ? "Team had zero safety incidents in 2024." : "Tim tanpa insiden keselamatan pada 2024.")}], "Columbus, OH")`,
      `e2 = CvExperience("Retail Sales Associate", "Main Street Outdoor Supply", "Jun 2019 - Apr 2022", [${q(en ? "Helped customers on the sales floor, ran the register and set up seasonal displays." : "Membantu pelanggan, menjalankan kasir, dan menata pajangan musiman.")}, ${q(en ? "Employee of the Month 3 times." : "Karyawan Terbaik Bulan Ini 3 kali.")}], "Columbus, OH")`,
      `d1 = CvEducation(${q(en ? "High School Diploma" : "Ijazah SMA")}, "Westland High School", "2019", [])`,
      `x1 = CvExtra(${q(en ? "Certifications" : "Sertifikasi")}, ["OSHA 10-Hour General Industry (2023)", "Forklift certification (2022)"])`,
      `x2 = CvExtra(${q(en ? "Languages" : "Bahasa")}, [${q(en ? "English (native)" : "Bahasa Inggris (bahasa ibu)")}])`,
    ],
  },
];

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


/**
 * A stand-in for the design-edit AI: it reads the CURRENT PROGRAM, applies the few commands the
 * tests use (QR corner, a coloured shape in a corner, a heading/name/body font, remove shapes) and
 * writes the whole new program, as the real AI is asked to.
 */
function styleEditMock(input: Extract<TaskInput, { task: "style-edit" }>): string {
  if (input.command.includes("!!invalid")) return 'root = Col([t])\nt = Title("not a design")'; // test: an answer the reader cannot use
  // test: a real model once wrote a statement and forgot to list it in the card (a FreeShape is repaired; a Place is only reported)
  if (input.command.includes("!!dangling")) return `${input.program}\nzz = Place("qr", 100, 100)`;
  const cur = styleFromProgram(input.program, {}, { layout: input.template as never });
  if (!cur) return input.program;
  const { fixes, ...st } = cur;
  void fixes;
  const { w: W, h: H } = PAGE_PT.a4;
  const f = pageFacts(st.layout);
  // one clause at a time: "move the QR bottom right, add a green circle top left, headings in Noto Serif"
  for (const w of input.command.toLowerCase().split(/[,;]|\bdan\b|\band\b|\blalu\b|\bthen\b/)) {
    const corner = /kanan bawah|bottom[- ]right/.test(w) ? "br" : /kiri bawah|bottom[- ]left/.test(w) ? "bl" : /kanan atas|top[- ]right/.test(w) ? "tr" : /kiri atas|top[- ]left/.test(w) ? "tl" : null;
    if (/\b(nama|name|foto|photo)\b/.test(w) && /pindah|geser|move|taruh|put/.test(w) && corner) {
      const k = /foto|photo/.test(w) ? "photo" : "name";
      const p = { tl: [40, 40], tr: [380, 40], bl: [40, 720], br: [380, 720] }[corner];
      st.places = { ...st.places, [k]: { x: p[0], y: p[1] } };
      continue;
    }
    if (/\bqr\b/.test(w) && corner) {
      const p = { tl: f.qr.topLeft, tr: f.qr.topRight, bl: f.qr.bottomLeft, br: f.qr.bottomRight }[corner];
      st.places = { qr: { x: p[0], y: p[1] } };
      continue;
    }
    const colour = /hijau|green/.test(w) ? "#2f6b3a" : /merah|red/.test(w) ? "#b3263e" : /ungu|purple/.test(w) ? "#5b3a8a" : /oranye|orange/.test(w) ? "#c25e12" : /kuning|yellow/.test(w) ? "#d4a017" : /biru|blue/.test(w) ? "#1f5fbf" : st.accent;
    const kinds: [RegExp, FreeKind, number, number][] = [[/lingkaran|circle/, "circle", 80, 80], [/pita|ribbon|band/, "band", W, 24], [/garis|line/, "line", 200, 2], [/titik|dot/, "dot-grid", 100, 60], [/blok|block/, "corner-block", 120, 28]];
    if (/hapus semua bentuk|remove all shapes|delete all shapes/.test(w)) {
      st.free = [];
      continue;
    }
    const kind = /tambah|add|buat|make/.test(w) ? kinds.find(([re]) => re.test(w)) : undefined;
    if (kind) {
      const [, k, bw, bh] = kind;
      const at = { tl: [20, 20], tr: [W - bw - 20, 20], bl: [20, H - bh - 20], br: [W - bw - 20, H - bh - 20] }[corner ?? "tl"];
      st.free = [...st.free, { kind: k, x: Math.round(at[0] / SNAP) * SNAP, y: Math.round(at[1] / SNAP) * SNAP, w: bw, h: bh, color: colour, opacity: 0.6 }];
      continue;
    }
    const fonts: [RegExp, EditorFont][] = [[/noto serif|serif/, "serif"], [/noto sans/, "sans"], [/times|tinos/, "tinos"], [/arial|arimo/, "arimo"], [/calibri|carlito/, "carlito"], [/host grotesk|grotesk/, "display"]];
    const font = fonts.find(([re]) => re.test(w))?.[1];
    const al = /kiri-kanan|justif/.test(w) ? "justify" : /tengah|center|centre/.test(w) ? "center" : /kanan|right/.test(w) ? "right" : /kiri|left/.test(w) ? "left" : null;
    if (al && /rata|align|perataan/.test(w)) {
      if (/nama|name/.test(w) && al !== "justify") st.text = { ...st.text, name: { ...st.text.name, align: al as never } };
      else if (/judul|heading/.test(w) && al !== "justify") st.text = { ...st.text, headings: { ...st.text.headings, align: al as never } };
      else if (/isi|body|teks/.test(w) && (al === "justify" || al === "left")) st.text = { ...st.text, body: { ...st.text.body, align: al as never } };
      continue;
    }
    if (/tebal|bold/.test(w) && /nama|name|judul|heading/.test(w)) {
      const tgt = /nama|name/.test(w) ? "name" : "headings";
      st.text = { ...st.text, [tgt]: { ...(st.text as Record<string, object>)[tgt], weight: "bold" } };
      continue;
    }
    if (font) {
      if (/judul|heading|title/.test(w)) st.text = { ...st.text, headings: { ...st.text.headings, font } };
      else if (/nama|name/.test(w)) st.text = { ...st.text, name: { ...st.text.name, font } };
      else if (/isi|body|teks/.test(w)) st.text = { ...st.text, body: { font } };
    }
  }
  // test: a model that also changes things it was not asked to (as the real one did)
  if (input.command.includes("!!extras")) {
    st.text = { ...st.text, headings: { ...st.text.headings, color: "#8a2236" }, body: { ...st.text.body, font: "tinos" } };
    st.free = [...st.free, ...(["band", "band", "band"] as const).map((kind, i) => ({ kind, x: 0, y: 700 + i * 24, w: PAGE_PT.a4.w, h: 16, color: "#1f5fbf", opacity: 1 }))];
  }
  return programFromStyle(st);
}
