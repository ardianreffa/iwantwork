/**
 * Facts from the user's story that the CV draft must keep (code only, no AI): numbers
 * (percentages, money, GPA, scores, team sizes), languages, and organisation roles. After the AI's
 * draft, missingFacts() lists the ones the draft lost, each with the user's own words and the
 * section it belongs to, so the app can offer to add them.
 *
 * Works across languages: "Rp150 juta" = "IDR 150 million" = "Rp 150.000.000", "3,75" = "3.75",
 * "Bahasa Indonesia" = "Indonesian".
 */
import type { DraftData } from "./store";

export type FactTarget =
  | { kind: "experience" | "education"; index: number }
  | { kind: "languages" | "activities" | "summary" };
export type StoryFact = {
  id: string;
  kind: "number" | "score" | "language" | "activity";
  /** What to show: "30%", "Rp150 juta", "Bahasa Indonesia". */
  label: string;
  /** The user's own words around the fact (one clause), used when it is added. */
  clause: string;
  /** The ready CV text: "Indonesian (native)", "GPA 3.75", "TOEFL ITP 560". */
  item?: string;
  /** For scores: the language they belong to. */
  lang?: string;
  /** The number keys this fact holds (see numbersIn). */
  keys?: string[];
};

/* -------------------------------- numbers -------------------------------- */

const SCALE: Record<string, number> = {
  juta: 1e6,
  jt: 1e6,
  million: 1e6,
  mio: 1e6,
  m: 1e6,
  miliar: 1e9,
  milyar: 1e9,
  billion: 1e9,
  bn: 1e9,
  b: 1e9,
  ribu: 1e3,
  rb: 1e3,
  thousand: 1e3,
  k: 1e3,
};
const NUM_RE =
  /(?<![\p{L}\d.,/-])(?:(rp\.?|idr|usd|us\$|\$|sgd|myr)\s?)?(\d+(?:[.,]\d+)*)(?:\s?(%|persen|percent|juta|jt|million|mio|miliar|milyar|billion|bn|ribu|rb|thousand)(?![\p{L}])|([mkb])(?![\p{L}\d]))?/giu;

/** "3,75" → 3.75, "150.000.000" → 150000000, "1,500" → 1500, "7.0" → 7. */
function parseNum(s: string): number {
  const groups = s.split(/[.,]/);
  if (groups.length === 1) return Number(s);
  // every group after the first has 3 digits: thousands separators ("150.000.000", "1,500")
  if (groups[0] !== "0" && groups.slice(1).every((g) => g.length === 3))
    return Number(groups.join(""));
  return Number(`${groups.slice(0, -1).join("")}.${groups[groups.length - 1]}`);
}

type Num = { key: string; text: string; at: number; end: number };
export function numbersIn(text: string): Num[] {
  const out: Num[] = [];
  for (const m of text.matchAll(NUM_RE)) {
    const [whole, cur, digits, unit1, unit2] = m;
    const unit = (unit1 ?? unit2 ?? "").toLowerCase();
    const v = parseNum(digits);
    if (!Number.isFinite(v)) continue;
    const pct = unit === "%" || unit === "persen" || unit === "percent";
    const scaled = SCALE[unit] ? v * SCALE[unit] : v;
    const isDecimal = /[.,]\d{1,2}$/.test(digits);
    // years and dates are periods, not facts to check; small plain counts ("Google Analytics 4") are noise
    if (
      !pct &&
      !cur &&
      !SCALE[unit] &&
      !isDecimal &&
      /^(19[5-9]\d|20[0-4]\d)$/.test(digits)
    )
      continue;
    const scoreBefore = /\b(toefl|ielts|toeic|jlpt|hsk|topik|ipk|c?gpa)\b[\s\p{L}]{0,8}$/iu.test(text.slice(Math.max(0, m.index! - 16), m.index));
    if (!pct && !cur && !SCALE[unit] && !isDecimal && v < 10 && !scoreBefore) continue;
    out.push({
      key: `${pct ? "%" : "#"}${Math.round(scaled * 100) / 100}`,
      text: whole.trim(),
      at: m.index!,
      end: m.index! + whole.length,
    });
  }
  return out;
}

/* ------------------------------- languages ------------------------------- */

export const LANGS: { code: string; id: string; en: string; re: RegExp }[] = [
  {
    code: "id",
    id: "Bahasa Indonesia",
    en: "Indonesian",
    re: /\bbahasa\s+indonesia\b|\bindonesian\b/i,
  },
  {
    code: "en",
    id: "Bahasa Inggris",
    en: "English",
    re: /\bbahasa\s+inggris\b|\benglish\b/i,
  },
  {
    code: "zh",
    id: "Bahasa Mandarin",
    en: "Mandarin",
    re: /\bbahasa\s+mandarin\b|\bmandarin\b|\bchinese\b/i,
  },
  {
    code: "ja",
    id: "Bahasa Jepang",
    en: "Japanese",
    re: /\bbahasa\s+jepang\b|\bjapanese\b/i,
  },
  {
    code: "ko",
    id: "Bahasa Korea",
    en: "Korean",
    re: /\bbahasa\s+korea\b|\bkorean\b/i,
  },
  {
    code: "ar",
    id: "Bahasa Arab",
    en: "Arabic",
    re: /\bbahasa\s+arab\b|\barabic\b/i,
  },
  {
    code: "jv",
    id: "Bahasa Jawa",
    en: "Javanese",
    re: /\bbahasa\s+jawa\b|\bjavanese\b/i,
  },
  {
    code: "su",
    id: "Bahasa Sunda",
    en: "Sundanese",
    re: /\bbahasa\s+sunda\b|\bsundanese\b/i,
  },
  {
    code: "ms",
    id: "Bahasa Melayu",
    en: "Malay",
    re: /\bbahasa\s+melayu\b|\bmalay\b/i,
  },
  {
    code: "de",
    id: "Bahasa Jerman",
    en: "German",
    re: /\bbahasa\s+jerman\b|\bgerman\b/i,
  },
  {
    code: "fr",
    id: "Bahasa Prancis",
    en: "French",
    re: /\bbahasa\s+(?:prancis|perancis)\b|\bfrench\b/i,
  },
  {
    code: "fil",
    id: "Bahasa Filipina",
    en: "Filipino",
    re: /\bbahasa\s+filipina\b|\bfilipino\b|\btagalog\b/i,
  },
];
/** Language code of a CV line that names a language ("Indonesian (native)", "Inggris (aktif)")
 *  or null. At the start of a CV line the bare Indonesian name ("Inggris") is a language too. */
export const languageCode = (s: string) =>
  LANGS.find((l) => l.re.test(s) || new RegExp(`^\\s*${l.id.replace(/^Bahasa /, "")}\\b`, "i").test(s))?.code ?? null;

/** Clauses: each sentence split at semicolons and at ", lalu / , then / , kemudian". */
function clauses(text: string) {
  const out: { text: string; at: number }[] = [];
  for (const sn of sentences(text)) {
    let start = 0;
    const re =
      /;\s*|,\s*(?=(?:lalu|kemudian|then|and then|after that|setelah itu)\b)/gi;
    const parts: { text: string; at: number }[] = [];
    for (const m of sn.text.matchAll(re)) {
      parts.push({ text: sn.text.slice(start, m.index), at: sn.at + start });
      start = m.index! + m[0].length;
    }
    parts.push({ text: sn.text.slice(start), at: sn.at + start });
    out.push(...parts.filter((x) => x.text.trim()));
  }
  return out;
}
/** Sentences (split only at sentence ends and line breaks; decimals like 3.75 stay inside). */
function sentences(text: string) {
  const out: { text: string; at: number }[] = [];
  let start = 0;
  const re = /[.!?](?=\s+\p{Lu}|\s*\n|\s*$)|\n+/gu;
  for (const m of text.matchAll(re)) {
    const end = m.index! + m[0].length;
    if (text.slice(start, end).trim())
      out.push({ text: text.slice(start, end), at: start });
    start = end;
  }
  if (text.slice(start).trim())
    out.push({ text: text.slice(start), at: start });
  return out;
}

function languageFacts(story: string, cvLang: "id" | "en"): StoryFact[] {
  const out: StoryFact[] = [];
  for (const s of sentences(story)) {
    for (const l of LANGS) {
      const m = l.re.exec(s.text);
      if (!m) continue;
      // the words after the language name, up to the next language or the end of the sentence
      const after = s.text.slice(m.index, m.index + 90);
      const next = LANGS.filter((o) => o !== l)
        .map((o) => after.slice(m[0].length).search(o.re))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b)[0];
      const own =
        next === undefined ? after : after.slice(0, m[0].length + next);
      const before = s.text.slice(Math.max(0, m.index - 30), m.index);
      const native =
        /\b(ibu|asli|native|mother tongue|first language)\b/i.test(own) ||
        /\b(native)\s*$/i.test(before);
      const fluent = /\b(fasih|lancar|aktif|fluent|advanced|mahir)\b/i.test(
        own,
      );
      const scores = [
        ...own.matchAll(
          /\b(TOEFL(?:\s+(?:ITP|iBT|PBT))?|IELTS|TOEIC|JLPT|HSK|TOPIK)\s*(?:score\s*)?([A-Z]?\d+(?:[.,]\d+)?)/gi,
        ),
      ].map((x) => `${x[1]} ${x[2]}`);
      const level = native
        ? cvLang === "en"
          ? "native"
          : "bahasa ibu"
        : fluent
          ? cvLang === "en"
            ? "fluent"
            : "aktif"
          : /\b(basic|dasar|elementary|pasif)\b/i.test(own)
            ? cvLang === "en"
              ? "basic"
              : "dasar"
            : /\b(intermediate|menengah|conversational|percakapan)\b/i.test(own)
              ? cvLang === "en"
                ? "intermediate"
                : "menengah"
              : "";
      const extra = [level, ...scores].filter(Boolean).join(", ");
      const name = cvLang === "en" ? l.en : l.id;
      if (out.some((f) => f.id === `lang:${l.code}`)) continue;
      out.push({
        id: `lang:${l.code}`,
        kind: "language",
        label: name,
        clause: own.trim(),
        item: extra ? `${name} (${extra})` : name,
      });
    }
  }
  return out;
}

/* ------------------------------ activities ------------------------------- */

const ACT_ROLE =
  /\b(ketua|kepala|wakil|koordinator|sekretaris|bendahara|anggota|head|chair(?:man|person)?|president|vice|coordinator|secretary|treasurer|member|leader)\b/i;
const ACT_ORG =
  /\b(himpunan|organisasi|bem|ukm|senat|komunitas|kepanitiaan|panitia|association|club|society|union|committee|student|mahasiswa|volunteer|relawan)\b/i;

function activityFacts(story: string): StoryFact[] {
  const out: StoryFact[] = [];
  for (const c of sentences(story)) {
    if (!ACT_ROLE.test(c.text) || !ACT_ORG.test(c.text)) continue;
    const years = c.text.match(/\b(19|20)\d{2}\b/g) ?? [];
    // "Waktu kuliah S1 saya Kepala Divisi …" → "Kepala Divisi …"
    const label = c.text
      .trim()
      .replace(/[.!?]+$/, "")
      .replace(/^.*?\b(?:[Ss]aya|[Aa]ku|I was|I)\s+(?=\p{Lu})/u, "");
    out.push({
      id: `act:${years.join("-") || out.length}`,
      kind: "activity",
      label: label.slice(0, 120),
      clause: c.text.trim(),
      item: label,
    });
  }
  return out;
}

/* ---------------------------------- api ---------------------------------- */

/** Every fact of a story (send the redacted story: personal data is not a fact to check). */
export function storyFacts(story: string, cvLang: "id" | "en"): StoryFact[] {
  const langs = languageFacts(story, cvLang);
  const acts = activityFacts(story);
  const nums: StoryFact[] = [];
  const cl = clauses(story);
  const sn = sentences(story);
  for (const n of numbersIn(story)) {
    const c = cl.find((x) => n.at >= x.at && n.at < x.at + x.text.length);
    const clause = (c?.text ?? n.text).trim();
    const pre = story.slice(Math.max(0, n.at - 16), n.at);
    // test scores belong to a language ("TOEFL ITP 560")
    const test =
      /\b(TOEFL(?:\s+(?:ITP|iBT|PBT))?|IELTS|TOEIC|JLPT|HSK|TOPIK)\s*(?:score\s*)?$/i.exec(
        pre,
      );
    if (test) {
      // the language named last before the score, in the same sentence
      const s = sn.find((x) => n.at >= x.at && n.at < x.at + x.text.length);
      const head = story.slice(s?.at ?? 0, n.at);
      let lang = "en";
      let last = -1;
      for (const l of LANGS)
        for (const m of head.matchAll(new RegExp(l.re.source, "gi")))
          if (m.index! > last) [last, lang] = [m.index!, l.code];
      nums.push({
        id: `score:${n.key}`,
        kind: "score",
        label: `${test[1]} ${n.text}`,
        clause,
        item: `${test[1]} ${n.text}`,
        lang,
        keys: [n.key],
      });
      continue;
    }
    // ages are personal data, not CV facts
    if (
      /^\s*(tahun|years? old|yo)\b/i.test(story.slice(n.end, n.end + 12)) &&
      /\b(umur|usia|berusia|aged|perkenalkan)\b|\bi'?m\s*$|,\s*$/i.test(
        story.slice(Math.max(0, n.at - 12), n.at),
      )
    )
      continue;
    if (/\bi'?m\s*$/i.test(story.slice(Math.max(0, n.at - 5), n.at))) continue;
    const gpa =
      /\b(ipk|c?gpa|indeks prestasi)(\s+(?:of|sebesar|kumulatif))?\s*:?\s*$/i.exec(
        pre,
      );
    const item = gpa
      ? `${/^cgpa$/i.test(gpa[1]) ? "CGPA" : cvLang === "en" ? "GPA" : "IPK"} ${n.text}`
      : undefined;
    // one fact per clause: "CAC 30% … conversion 45%" is one line to add
    const same = nums.find(
      (x) => x.kind === "number" && x.clause === clause && !gpa && !x.item,
    );
    if (same) {
      if (!same.keys!.includes(n.key)) {
        same.keys!.push(n.key);
        same.label += `, ${n.text}`;
      }
      continue;
    }
    if (nums.some((x) => x.keys?.includes(n.key) && x.clause === clause))
      continue;
    nums.push({
      id: `num:${n.key}:${nums.length}`,
      kind: "number",
      label: item ?? n.text,
      clause,
      item,
      keys: [n.key],
    });
  }
  return [...nums, ...langs, ...acts];
}

/** All text of a draft in one string (what the CV will hold). */
export function draftText(d: DraftData): string {
  return [
    d.headline,
    ...d.summary,
    ...d.experiences.flatMap((e) => [
      e.role,
      e.organization,
      e.period,
      e.location,
      ...e.bullets,
    ]),
    ...d.education.flatMap((e) => [e.degree, e.school, e.period, ...e.details]),
    ...d.skills,
    ...d.extras.flatMap((x) => [x.title, ...x.items]),
  ].join("\n");
}

/** The facts of the story that the draft does not hold. */
export function missingFacts(
  story: string,
  draft: DraftData,
  cvLang: "id" | "en",
): StoryFact[] {
  const text = draftText(draft);
  const have = new Set(numbersIn(text).map((n) => n.key));
  const lines = text.split("\n");
  const facts = storyFacts(story, cvLang);
  const missing = facts.filter((f) => {
    if (f.kind === "number" || f.kind === "score")
      return !f.keys!.every((k) => have.has(k));
    if (f.kind === "language")
      return !lines.some(
        (l) =>
          languageCode(l) === f.id.slice(5) &&
          !/^(languages?|bahasa)$/i.test(l.trim()),
      );
    // an organisation role: its years in one entry, or most of its distinctive words
    const years = f.id
      .slice(4)
      .split("-")
      .filter((y) => /^\d{4}$/.test(y));
    if (
      years.length &&
      lines.some(
        (l) =>
          years.every((y) => l.includes(y)) &&
          !draft.education.some((e) => e.period === l),
      )
    ) {
      const entries = [
        ...draft.extras.flatMap((x) => x.items),
        ...draft.experiences.map(
          (e) => `${e.role} ${e.organization} ${e.period}`,
        ),
      ];
      if (entries.some((x) => years.every((y) => x.includes(y)))) return false;
    }
    const words = f.clause.match(/\p{Lu}[\p{L}]{2,}/gu) ?? [];
    const found = words.filter((w) =>
      text.toLowerCase().includes(w.toLowerCase()),
    ).length;
    return !(words.length >= 2 && found / words.length >= 0.6);
  });
  // a missing language already carries its test scores; scores of one language are one line
  const langMissing = new Set(
    missing.filter((f) => f.kind === "language").map((f) => f.id.slice(5)),
  );
  const out: StoryFact[] = [];
  for (const f0 of missing) {
    const f = f0.kind === "number" ? narrow(f0, have) : f0;
    if (f.kind === "score") {
      if (langMissing.has(f.lang!)) continue;
      const same = out.find((x) => x.kind === "score" && x.lang === f.lang);
      if (same) {
        same.label += `, ${f.label}`;
        same.item += `, ${f.item}`;
        same.keys!.push(...f.keys!);
        continue;
      }
      out.push({ ...f, keys: [...f.keys!] });
    } else out.push(f);
  }
  return out;
}

/** A clause whose numbers are only partly in the CV: keep the part(s) with the missing ones
 *  ("cut CAC by 30% and raised conversion by 45%" → "raised conversion by 45% …"). */
function narrow(f: StoryFact, have: Set<string>): StoryFact {
  const lost = f.keys!.filter((k) => !have.has(k));
  if (lost.length === f.keys!.length || f.item) return f;
  const parts = f.clause.split(/,\s*(?:dan\s+|and\s+)?|\s+(?:dan|and|serta|sekaligus)\s+/i);
  const keep = parts.filter((p) => numbersIn(p).some((n) => lost.includes(n.key)));
  if (!keep.length) return f;
  const clause = keep.join(", ");
  const label = numbersIn(clause).filter((n) => lost.includes(n.key)).map((n) => n.text).join(", ");
  return { ...f, clause, label: label || f.label, keys: lost };
}

/* ------------------------------ placement -------------------------------- */

const tokens = (s: string) =>
  new Set(
    (s.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter(
      (w) =>
        ![
          "dan",
          "the",
          "and",
          "pt",
          "di",
          "at",
          "of",
          "untuk",
          "for",
          "with",
          "dengan",
        ].includes(w),
    ),
  );

/** The section a missing fact belongs to (the user can change it before adding). */
export function targetOf(
  f: StoryFact,
  story: string,
  draft: DraftData,
): FactTarget {
  if (f.kind === "language" || f.kind === "score") return { kind: "languages" };
  if (f.kind === "activity") return { kind: "activities" };
  const clause = f.clause;
  // the clause and the two sentences before it (the job is often named in the sentence before)
  const at = story.indexOf(clause);
  const sents = sentences(story);
  const si = sents.findIndex((s) => at >= s.at && at < s.at + s.text.length);
  const before = sents.slice(Math.max(0, si - 2), si + 1).map((s) => s.text);
  const near = clause;
  const score = (words: string, text: string) => {
    const t = tokens(text);
    return [...tokens(words)].filter((w) => t.has(w)).length;
  };
  if (
    (f.item || /\b(ipk|c?gpa|nilai|grade|cum laude|predikat)\b/i.test(near)) &&
    draft.education.length
  ) {
    // the school named closest before the number
    const head =
      clause.slice(
        0,
        Math.max(0, clause.search(/\b(ipk|gpa|nilai|grade)\b/i)),
      ) || clause;
    let best = 0;
    let bestScore = -1;
    draft.education.forEach((e, i) => {
      const lastHit = Math.max(
        ...[...tokens(`${e.school} ${e.degree}`)].map((w) =>
          head.toLowerCase().lastIndexOf(w),
        ),
      );
      if (lastHit > bestScore) {
        bestScore = lastHit;
        best = i;
      }
    });
    return { kind: "education", index: best };
  }
  if (ACT_ROLE.test(near) && ACT_ORG.test(near)) return { kind: "activities" };
  if (draft.experiences.length) {
    let best = -1;
    let bestScore = 0;
    for (let back = 0; back < before.length && best < 0; back++) {
      const text = before[before.length - 1 - back];
      draft.experiences.forEach((e, i) => {
        const sc = score(`${e.role} ${e.organization}`, text);
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      });
    }
    return { kind: "experience", index: best < 0 ? 0 : best };
  }
  return { kind: "summary" };
}

/** The user's words as a CV line: no leading "Saya / I", a capital, a full stop. */
export function asCvLine(clause: string) {
  const t = clause
    .trim()
    .replace(/^(di sana|disana|there|then|lalu|kemudian|dan|and)\s*,?\s*/i, "")
    .replace(/^(saya|aku|i)\s+/i, "")
    .replace(/[;,.\s]+$/, "");
  return t ? t[0].toUpperCase() + t.slice(1) + "." : "";
}

/** Adds a fact to a draft (code only): a bullet, a detail line, a language or an activity. */
export function addFact(
  d: DraftData,
  f: StoryFact,
  to: FactTarget,
  cvLang: "id" | "en",
): { data: DraftData; key: string } {
  const data = structuredClone(d);
  const line = f.item ?? asCvLine(f.clause);
  if (to.kind === "experience" && data.experiences[to.index]) {
    const e = data.experiences[to.index];
    e.bullets.push(f.item ? line : asCvLine(f.clause));
    return { data, key: `exp.${to.index}.b.${e.bullets.length - 1}` };
  }
  if (to.kind === "education" && data.education[to.index]) {
    const e = data.education[to.index];
    e.details.push(line.replace(/\.$/, ""));
    return { data, key: `edu.${to.index}.d.${e.details.length - 1}` };
  }
  if (to.kind === "summary") {
    data.summary.push(asCvLine(f.clause));
    return { data, key: `sum.${data.summary.length - 1}` };
  }
  const isLang = to.kind === "languages";
  const re = isLang
    ? /^(bahasa|languages?|kemampuan bahasa|language skills)$/i
    : /^(kegiatan|organisasi|aktivitas|activities|organi[sz]ations?|leadership|pengalaman organisasi)$/i;
  let i = data.extras.findIndex((x) => re.test(x.title.trim()));
  if (i < 0) {
    data.extras.push({
      title: isLang
        ? cvLang === "en"
          ? "Languages"
          : "Bahasa"
        : cvLang === "en"
          ? "Activities"
          : "Kegiatan",
      items: [],
    });
    i = data.extras.length - 1;
  }
  const items = data.extras[i].items;
  if (f.kind === "score") {
    // "English (fluent)" → "English (fluent, TOEFL ITP 560, IELTS 7.0)"
    const j = items.findIndex((x) => languageCode(x) === f.lang);
    if (j >= 0) {
      items[j] = /\)\s*$/.test(items[j])
        ? items[j].replace(/\)\s*$/, `, ${f.item})`)
        : `${items[j]} (${f.item})`;
      return { data, key: `ext.${i}.${j}` };
    }
    const name = LANGS.find((l) => l.code === f.lang);
    items.push(
      `${name ? (cvLang === "en" ? name.en : name.id) : ""} (${f.item})`.trim(),
    );
    return { data, key: `ext.${i}.${items.length - 1}` };
  }
  items.push(
    f.kind === "language" || f.kind === "activity"
      ? (f.item ?? f.label)
      : line.replace(/\.$/, ""),
  );
  return { data, key: `ext.${i}.${items.length - 1}` };
}
