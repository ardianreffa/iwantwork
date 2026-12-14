/**
 * Light spell check for AI text: a word that is one or two letters away from a known word
 * (a common CV word, or a word the user wrote) is probably a typo ("enginering" → "engineering").
 * No dictionary download, no AI.
 */

const VOCAB = `
engineering engineer engineers developer development develop software hardware frontend backend fullstack
programming programmer javascript typescript python java kotlin swift react angular database databases
management manager marketing communication communications customer customers service services
responsible responsibilities experience experienced university bachelor master diploma graduate
analysis analytics analyst accounting finance financial administration administrative assistant
coordinator coordination organization organisation organizational leadership leader teamwork
presentation presentations microsoft excel powerpoint word spreadsheet spreadsheets design designer
graphic graphics content social media digital strategy strategic operations operational logistics
procurement purchasing inventory warehouse production quality assurance control maintenance
technical technician mechanical electrical electronics civil industrial chemical environmental
research researcher laboratory education teacher teaching training trainer consultant consulting
business banking insurance investment sales retail hospitality restaurant hotel tourism healthcare
nursing medical pharmacy legal compliance human resources recruitment recruiter payroll
achievement achievements improved increased reduced delivered implemented maintained supported
collaborated collaboration managed handled organized organised prepared developed designed created
successfully efficiently effectively professional internship intern volunteer volunteering project
projects certificate certification certified language languages english indonesian mandarin
pengalaman pengembangan pengembang perangkat lunak manajemen pemasaran komunikasi pelanggan nasabah
layanan pelayanan bertanggung jawab universitas sarjana diploma lulusan analisis akuntansi keuangan
administrasi asisten koordinator koordinasi organisasi kepemimpinan kerjasama presentasi desain
strategi operasional logistik pengadaan gudang produksi kualitas pemeliharaan teknis penelitian
pendidikan pelatihan konsultan bisnis perbankan asuransi investasi penjualan perhotelan pariwisata
kesehatan keperawatan farmasi hukum kepatuhan rekrutmen penggajian pencapaian meningkatkan
mengurangi menyelesaikan menerapkan memelihara mendukung berkolaborasi mengelola menangani menyusun
menyiapkan mengembangkan merancang membuat berhasil efisien efektif profesional magang relawan proyek
sertifikat sertifikasi bahasa inggris indonesia mandarin transaksi rekening tabungan laporan
`
  .trim()
  .split(/\s+/);

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev.splice(0, prev.length, ...cur);
  }
  return prev[b.length];
}

export type SpellHint = { wrong: string; right: string };

/** Typos in `text`, checked against the CV vocabulary and the user's own words. */
export function spellHints(text: string, sources: string[] = []): SpellHint[] {
  const known = new Set(VOCAB);
  for (const s of sources) for (const w of s.toLowerCase().match(/\p{L}+/gu) ?? []) known.add(w);
  const candidates = [...known].filter((w) => w.length >= 5);
  const hints: SpellHint[] = [];
  for (const raw of new Set(text.match(/\p{L}{5,}/gu) ?? [])) {
    const w = raw.toLowerCase();
    if (known.has(w)) continue;
    const max = 1; // one letter off: catches real typos without flagging real words (responsive ≠ responsible)
    let best: string | null = null;
    let bestD = max + 1;
    for (const c of candidates) {
      if (Math.abs(c.length - w.length) > max || c[0] !== w[0]) continue;
      const d = distance(w, c, max);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    // Ignore plain plural/inflection differences ("customer" vs "customers").
    if (best && bestD <= max && !(best.startsWith(w) || w.startsWith(best))) {
      const right = raw[0] === raw[0].toUpperCase() ? best[0].toUpperCase() + best.slice(1) : best;
      hints.push({ wrong: raw, right });
    }
  }
  return hints;
}

export function applySpellFix(text: string, hint: SpellHint) {
  return text.replace(new RegExp(`(?<![\\p{L}])${hint.wrong}(?![\\p{L}])`, "gu"), hint.right);
}
