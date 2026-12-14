/**
 * HONESTY GUARD — compares an AI sentence with what the user actually wrote.
 * Words (and especially numbers) that appear nowhere in the user's own text are flagged so the
 * UI can highlight them: "Tidak ada di datamu, benar begitu?".
 *
 * It is a word-level check, not an AI: it can flag a harmless synonym and it cannot see a
 * false claim made only of words the user did write. It makes additions visible; the user decides.
 */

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
`
    .split(/\s+/)
    .filter(Boolean),
);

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

function sourceIndex(sources: string[]) {
  const words = new Set<string>();
  const stems = new Set<string>();
  const prefixes = new Set<string>();
  for (const src of sources) {
    for (const piece of src.split(WORD_RE)) {
      if (!WORD_RE.test(piece)) continue;
      const w = normalize(piece);
      words.add(w);
      const st = stem(w);
      stems.add(st);
      if (st.length >= 6) prefixes.add(st.slice(0, 6));
      // "40" in "40-an" or "3 bulan" → keep bare numbers too
      for (const n of w.match(/\d+/g) ?? []) words.add(n);
    }
  }
  return { words, stems, prefixes };
}

export function checkHonesty(suggestion: string, sources: string[]): { spans: HonestySpan[]; flagged: string[] } {
  const idx = sourceIndex(sources);
  const pieces = (suggestion || "").split(WORD_RE);
  const raw: HonestySpan[] = [];
  const flagged: string[] = [];

  for (const piece of pieces) {
    if (!piece) continue;
    if (!WORD_RE.test(piece) || piece.startsWith("[")) {
      raw.push({ text: piece, flagged: false });
      continue;
    }
    const w = normalize(piece);
    const isNumber = /\d/.test(w);
    let known: boolean;
    if (isNumber) {
      known = idx.words.has(w) || (w.match(/\d+/g) ?? []).every((n) => idx.words.has(n));
    } else {
      const st = stem(w);
      known =
        w.length <= 2 ||
        NEUTRAL.has(w) ||
        idx.words.has(w) ||
        idx.stems.has(st) ||
        (st.length >= 6 && idx.prefixes.has(st.slice(0, 6)));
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
