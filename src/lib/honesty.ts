/**
 * HONESTY GUARD — compares an AI sentence with what the user actually wrote.
 * Words (and especially numbers) that appear nowhere in the user's own text are flagged so the
 * UI can highlight them: "Tidak ada di datamu, benar begitu?".
 *
 * It is a word-level check, not an AI: it can flag a harmless synonym and it cannot see a
 * false claim made only of words the user did write. It makes additions visible; the user decides.
 */

import { detectLang } from "./cv-lang";
import { numberWordValue } from "./summary";

export type HonestySpan = { text: string; flagged: boolean };

// Words that carry no factual claim: function words (ID + EN) and common CV verbs/nouns.
const NEUTRAL = new Set(
  `
  yang dan di ke dari untuk dengan dalam pada oleh sebagai atau serta juga ini itu tersebut para
  adalah ialah yaitu yakni akan telah sudah sedang masih bisa dapat mampu agar supaya sehingga
  karena jika bila saat ketika selama sejak hingga sampai antara setiap per tiap secara lebih
  sangat paling cukup baik banyak berbagai beberapa semua seluruh tiap hari bulan tahun minggu
  sebesar sekitar kurang lebih hampir rata-rata total sekali
  saya aku kami kita mereka nya se sebuah suatu satu seorang tidak bukan belum tanpa melalui
  terhadap tentang bagi demi guna kepada menjadi memiliki punya ada termasuk terkait
  the a an and or of to in on at for with by from as is are was were be been being this that
  these those it its into over under about across through during within per each every
  more most very well also both all any some such than then so not no only own same
  i my me we our you your they their he she his her
  mengelola memimpin mengembangkan membuat membangun meningkatkan menangani mengoordinasikan
  koordinasi mendukung melayani membantu menganalisis analisis menyiapkan merancang menerapkan
  menyelesaikan memelihara menyusun melaksanakan bertanggung jawab tanggung berpengalaman
  pengalaman kemampuan keterampilan keahlian bidang tugas tim kerja bekerja pekerjaan peran
  posisi perusahaan organisasi divisi departemen kegiatan aktivitas proses hasil harian rutin
  managed led developed created built improved handled coordinated supported served assisted
  analyzed analysed prepared designed implemented delivered maintained organized organised
  completed performed conducted responsible experience skills skill team work worked role
  company organization organisation daily tasks task including using use various
  software hardware ekosistem ecosystem masa period periode platform sistem system systems data
  aplikasi application applications digital teknologi technology proses process processes layanan
  service services operasional operational operations umum general utama main berbagai various
  bidang field area industri industry sektor sector tingkat level berbasis based terkait related
  baru new kerja job jobs karier career profesional professional lingkungan environment
  terbiasa accustomed sebanyak kebutuhan needs need langsung directly direct secara aktif active
  berbagai seputar mengenai regarding terkait relevant setiap regularly rutin harian
  holds hold holding earned obtained memegang meraih memperoleh mendapat
  dll etc serta along together dengan alongside menggunakan memanfaatkan utilizing utilising
`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Translations and plain synonyms (ID ↔ EN) that are NOT new claims. One group per line;
 * a word in the AI text counts as known when any word of its group is in the user's text.
 */
const GLOSSARY = `
proyek project projects
peserta participant participants attendee attendees attended attend hadir dihadiri audience
magang intern interns internship internships trainee pemagang
nasabah pelanggan customer customers client clients klien konsumen consumer consumers
bulan month months
tahun year years
hari day days daily harian
minggu week weeks weekly mingguan
mahasiswa student students siswa pelajar
universitas university kampus campus college
lulusan graduate graduated lulus alumni alumnus
jurusan major program prodi
perusahaan company firm
cabang branch branches
bank banking perbankan
penjualan sales jual menjual selling sold sell
pemasaran marketing
pertumbuhan growth
keuangan finance financial finansial
akuntansi accounting
manajemen management manage manager manajer
administrasi administration administrative admin
ketua head leader chair chairman chairperson lead leading pemimpin memimpin
divisi division department departemen
acara event events
mengadakan menyelenggarakan mengatur mengorganisir organize organized organise organised held hold host hosted
himpunan association society
organisasi organization organisation organizations organisations
seminar workshop webinar
pelatihan training kursus course courses
sertifikat certificate certification sertifikasi certified
bahasa language languages
inggris english
tim team teams
laporan report reports reporting melaporkan
rekening account accounts
tabungan savings
transaksi transaction transactions
pertanyaan question questions inquiry inquiries
keluhan complaint complaints
layanan service services pelayanan melayani serve served serving
menangani handle handled handling
membantu help helped helping assist assisted assisting
membuat create created creating make made build built
mengembangkan develop developed developing development pengembangan developer
desain design designed designing merancang perancangan
aplikasi application app apps
situs website web laman
pengguna user users
analisis analysis analyze analyse analyzed analysed analyzing menganalisis analytics analitik
sekitar around approximately about kira
lebih more over
hingga up until
peran role roles
posisi position
pengalaman experience experienced
meja desk counter
rp idr rupiah
humas public relations pr
divisi division
himpunan association
ipk gpa
s1 sarjana bachelor bachelors
s2 magister master masters
juta million millions
ribu thousand thousands
miliar billion billions
`
  .trim()
  .split("\n")
  .map((line) => line.trim().split(/\s+/));

const GROUP_OF = new Map<string, number>();
GLOSSARY.forEach((words, i) => words.forEach((w) => GROUP_OF.set(w, i)));

/** Spelling key that matches ID/EN cognates: komunikasi ≈ communication, analisis ≈ analysis. */
function cognate(w: string) {
  return w
    .replace(/tion$|sion$/, "si")
    .replace(/ment$/, "men")
    .replace(/ity$/, "itas")
    .replace(/ics$/, "ika")
    .replace(/ic$/, "ik")
    .replace(/ch/g, "k")
    .replace(/ph/g, "f")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/c/g, "k")
    .replace(/y/g, "i")
    .replace(/g(?=e)/g, "j")
    .replace(/(.)\1/g, "$1");
}

const WORD_RE = /(\[[^\]]*\]|[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*)/u;

function normalize(w: string) {
  return w
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
}

/** Very rough stem for Indonesian + English so "melayani" ≈ "layani", "served" ≈ "serve". */
function stem(w: string) {
  let s = w;
  s = s.replace(/^(meng|meny|mem|men|me|peng|peny|pem|pen|pe|ber|ter|di|ke|se)(?=[a-z]{4,})/, "");
  s = s.replace(/(kannya|annya|kan|an|nya|lah)$(?<=[a-z]{6,})/, "");
  s = s.replace(/(ing|ed|es|s|ly|ment|ation|ion)$(?<=[a-z]{6,})/, "");
  return s;
}

/**
 * English word family: "test", "tests", "tested", "testing" → "test"; "analyze", "analyzed",
 * "analysis", "analyses" → "analyz"; "manage", "managed", "management" → "manag".
 * Used on both sides, so a word counts as known when the user wrote another form of it.
 */
export function wordFamily(w: string) {
  let s = w
    .replace(/ysis$/, "yze")
    .replace(/yses$/, "yzes")
    .replace(/ys(e|ed|es|ing)$/, "yz$1")
    .replace(/is(e|ed|es|ing|ation|ations)$/, "iz$1");
  if (/ies$/.test(s) && s.length > 4) s = s.slice(0, -3) + "y";
  else if (/ied$/.test(s) && s.length > 4) s = s.slice(0, -3) + "y";
  for (const suf of ["ations", "ation", "ments", "ment", "ings", "ing", "ers", "er", "ed", "es", "s", "e"]) {
    if (s.endsWith(suf) && s.length - suf.length >= 3) {
      s = s.slice(0, -suf.length);
      break;
    }
  }
  // "stopped" → "stopp" → "stop"
  return s.replace(/([b-df-hj-np-tv-z])\1$/, "$1");
}

function sourceIndex(sources: string[]) {
  const words = new Set<string>();
  const stems = new Set<string>();
  const prefixes = new Set<string>();
  const groups = new Set<number>();
  const cognates = new Set<string>();
  const families = new Set<string>();
  for (const src of sources) {
    for (const piece of src.split(WORD_RE)) {
      if (!WORD_RE.test(piece)) continue;
      const w = normalize(piece);
      words.add(w);
      families.add(wordFamily(w));
      const st = stem(w);
      stems.add(st);
      if (st.length >= 6) prefixes.add(st.slice(0, 6));
      const g = GROUP_OF.get(w) ?? GROUP_OF.get(st);
      if (g !== undefined) groups.add(g);
      const cg = cognate(w);
      if (cg.length >= 5) cognates.add(cg.slice(0, 6));
      // a number written as a word ("five", "dua") counts as that number
      const nv = numberWordValue(w);
      if (nv !== null) words.add(String(nv));
      // "40" in "40-an" or "3 bulan" → keep bare numbers too
      for (const n of w.match(/\d+/g) ?? []) words.add(n);
      // "Rp150" → "rp" too (so "IDR 150" is a translation of it)
      for (const part of w.split(/\d+/)) {
        if (part.length < 2 || part === w) continue;
        words.add(part);
        const pg = GROUP_OF.get(part);
        if (pg !== undefined) groups.add(pg);
      }
    }
  }
  // two-word numbers: "dua belas" = 12, "dua puluh" = 20
  for (const src of sources) for (const m of src.matchAll(/\p{L}+ (?:belas|puluh)\b/giu)) {
    const nv = numberWordValue(m[0]);
    if (nv !== null) words.add(String(nv));
  }
  return { words, stems, prefixes, groups, cognates, families };
}

/** "one" / "satu" is mostly not a count ("one of the teams"): checked only before a unit of time. */
const COUNTS_ONE = /^(years?|months?|weeks?|days?|tahun|bulan|minggu|hari)$/i;

/**
 * A CV sentence in another language than the user's text (an English CV from an Indonesian
 * story) is a translation: a word-by-word check would flag almost every word. Then only what a
 * translation cannot invent is checked: numbers, and names (capitalised words inside the
 * sentence: companies, tools, schools) that the user's text does not hold.
 */
export function checkHonesty(suggestion: string, sources: string[]): { spans: HonestySpan[]; flagged: string[] } {
  const idx = sourceIndex(sources);
  const sl = detectLang(suggestion);
  const srcLang = detectLang(sources.join(" "));
  const cross = !!sl && !!srcLang && sl !== srcLang;
  const lowerSources = cross ? normalize(sources.join(" ")) : "";
  let atStart = true;
  const split = (suggestion || "").split(WORD_RE);
  // "dua" + " " + "belas" is one number
  const pieces: string[] = [];
  for (let i = 0; i < split.length; i++) {
    if (/^\s+$/.test(split[i + 1] ?? "x") && /^(belas|puluh)$/i.test(split[i + 2] ?? "") && numberWordValue(`${split[i]} ${split[i + 2]}`) !== null) {
      pieces.push(`${split[i]}${split[i + 1]}${split[i + 2]}`);
      i += 2;
    } else pieces.push(split[i]);
  }
  const raw: HonestySpan[] = [];
  const flagged: string[] = [];

  for (let pi = 0; pi < pieces.length; pi++) {
    const piece = pieces[pi];
    if (!piece) continue;
    if (!WORD_RE.test(piece) || piece.startsWith("[")) {
      if (/[.!?:;]\s*$/.test(piece) || /^\s*[(•-]/.test(piece)) atStart = true;
      raw.push({ text: piece, flagged: false });
      continue;
    }
    const first = atStart;
    atStart = false;
    const w = normalize(piece);
    const nv = numberWordValue(w);
    const countsOne = nv !== 1 || COUNTS_ONE.test(normalize(pieces.slice(pi + 1).find((x) => WORD_RE.test(x)) ?? ""));
    const isNumber = /\d/.test(w) || (nv !== null && countsOne);
    let known: boolean;
    if (nv !== null && countsOne) {
      known = idx.words.has(String(nv)) || idx.words.has(w);
    } else if (isNumber) {
      known = idx.words.has(w) || (w.match(/\d+/g) ?? []).every((n) => idx.words.has(n));
    } else {
      const st = stem(w);
      const g = GROUP_OF.get(w) ?? GROUP_OF.get(st);
      const cg = cognate(w);
      known =
        w.length <= 2 ||
        NEUTRAL.has(w) ||
        (g !== undefined && idx.groups.has(g)) ||
        (cg.length >= 5 && idx.cognates.has(cg.slice(0, 6))) ||
        idx.words.has(w) ||
        idx.families.has(wordFamily(w)) ||
        idx.stems.has(st) ||
        (st.length >= 6 && idx.prefixes.has(st.slice(0, 6)));
      // a translation: plain words are the translator's; a name must come from the user
      // ("Indonesian" from "Indonesia", "Kopi Senja" as written)
      if (!known && cross) known = first || !/^\p{Lu}/u.test(piece) || (w.length >= 4 && lowerSources.includes(w.slice(0, Math.max(4, w.length - 3))));
    }
    if (!known) flagged.push(piece);
    raw.push({ text: piece, flagged: !known });
  }

  // Merge neighbouring flagged words (and the spaces between them) into one highlight.
  const spans: HonestySpan[] = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    const last = spans[spans.length - 1];
    const isGap = !cur.flagged && /^[\s,]*$/.test(cur.text) && raw[i - 1]?.flagged && raw[i + 1]?.flagged;
    if (last && last.flagged && (cur.flagged || isGap)) last.text += cur.text;
    else if (last && !last.flagged && !cur.flagged) last.text += cur.text;
    else spans.push({ ...cur });
  }
  return { spans, flagged };
}
