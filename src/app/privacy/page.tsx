"use client";

import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { BackupPanel } from "@/components/backup-panel";
import { useApp } from "@/lib/store";

export default function PrivacyPage() {
  return (
    <AppShell requireConsent={false}>
      <Privacy />
    </AppShell>
  );
}

type Text = { en: string; id: string };
type Section = { id: string; title: Text; items: Text[] };

const SECTIONS: Section[] = [
  {
    id: "stored",
    title: { en: "What is stored, and where", id: "Data apa yang disimpan, dan di mana" },
    items: [
      {
        en: "Everything you make in iwantwork (your story, CV and its versions, profile, saved jobs, interview practice, AI screens) is stored only in this browser (localStorage). iwantwork has no database and no accounts.",
        id: "Semua yang kamu buat di iwantwork (cerita, CV dan versinya, profil, lowongan tersimpan, latihan wawancara, layar AI) disimpan hanya di browser ini (localStorage). iwantwork tidak punya database dan tidak punya akun.",
      },
      {
        en: "Our server only passes requests on to the services below and keeps nothing. Its technical log has counts only (which task, how many tokens or characters), never your text or search words.",
        id: "Server kami hanya meneruskan permintaan ke layanan di bawah dan tidak menyimpan apa pun. Log teknisnya hanya berisi angka (tugas apa, berapa token atau karakter), tidak pernah teks atau kata pencarianmu.",
      },
      {
        en: "To limit abuse, the server counts requests per IP address in its memory (per minute and per day). The counts are not saved and disappear when the server restarts.",
        id: "Untuk mencegah penyalahgunaan, server menghitung permintaan per alamat IP di memorinya (per menit dan per hari). Hitungan ini tidak disimpan dan hilang saat server dimulai ulang.",
      },
    ],
  },
  {
    id: "ai",
    title: { en: "What is sent to the AI", id: "Apa yang dikirim ke AI" },
    items: [
      {
        en: "Only the part a screen needs: for example your CV text, a job post, or an interview answer. Your name, phone number, email and address are replaced in your browser by tags like [NAMA], [HP], [EMAIL] and [ALAMAT] before anything leaves it, and put back in your browser afterwards.",
        id: "Hanya bagian yang dibutuhkan sebuah layar: misalnya isi CV, teks lowongan, atau jawaban wawancara. Nama, nomor HP, email, dan alamatmu diganti di browser dengan tanda seperti [NAMA], [HP], [EMAIL], dan [ALAMAT] sebelum dikirim, lalu dipasang lagi di browsermu.",
      },
      {
        en: "The AI runs on Nebius Token Factory, with Zero Data Retention turned on (Nebius does not keep the requests). If Nebius is not available, OpenUI Gateway (Thesys) is used as a backup.",
        id: "AI berjalan di Nebius Token Factory dengan Zero Data Retention aktif (Nebius tidak menyimpan permintaan). Kalau Nebius tidak tersedia, OpenUI Gateway (Thesys) dipakai sebagai cadangan.",
      },
      {
        en: "AI can be wrong. AI sentences never enter your CV until you press \"Use\", and every screen shows how it was built.",
        id: "AI bisa salah. Kalimat dari AI tidak pernah masuk CV sebelum kamu menekan \"Pakai\", dan setiap layar menunjukkan cara layar itu dibuat.",
      },
    ],
  },
  {
    id: "jobs",
    title: { en: "Job search", id: "Pencarian lowongan" },
    items: [
      {
        en: "The job APIs (JSearch via RapidAPI, and Jooble) receive only the keywords, country and location of a search. Never your CV, name or contact details.",
        id: "API lowongan (JSearch lewat RapidAPI, dan Jooble) hanya menerima kata kunci, negara, dan lokasi pencarian. Tidak pernah CV, nama, atau kontakmu.",
      },
    ],
  },
  {
    id: "interview",
    title: { en: "Mock interview: voice, dictation and camera", id: "Simulasi wawancara: suara, dikte, dan kamera" },
    items: [
      {
        en: "Interviewer voice (optional): only the text the interviewer says (the question) is sent to ElevenLabs to turn it into speech. Your answers are not. When the voice limit is reached, your browser's own voice is used.",
        id: "Suara pewawancara (opsional): hanya teks yang diucapkan pewawancara (pertanyaannya) yang dikirim ke ElevenLabs untuk diubah menjadi suara. Jawabanmu tidak. Kalau batas suara tercapai, suara bawaan browser yang dipakai.",
      },
      {
        en: "ElevenLabs dictation (optional, any browser): when you choose it, the recording of your spoken answer (at most 60 seconds) is sent to ElevenLabs to turn it into text. It is not stored by iwantwork: only the text comes back, into your answer box, for you to check before sending.",
        id: "Dikte ElevenLabs (opsional, semua browser): kalau kamu memilihnya, rekaman jawaban yang kamu ucapkan (maks 60 detik) dikirim ke ElevenLabs untuk diubah jadi teks. Rekaman itu tidak disimpan oleh iwantwork: hanya teksnya yang kembali, ke kotak jawabanmu, untuk kamu cek sebelum dikirim.",
      },
      {
        en: "Dictation (optional): Chrome's speech recognition sends your voice to Google to turn it into text. You can always type instead.",
        id: "Dikte (opsional): pengenalan suara Chrome mengirim suaramu ke Google untuk diubah menjadi teks. Kamu selalu bisa mengetik saja.",
      },
      {
        en: "Camera (optional): the camera only shows you to yourself, like a mirror. The video is not recorded and not uploaded.",
        id: "Kamera (opsional): kamera hanya menampilkan dirimu untuk dirimu sendiri, seperti cermin. Videonya tidak direkam dan tidak diunggah.",
      },
    ],
  },
  {
    id: "control",
    title: { en: "Delete or back up your data", id: "Menghapus atau mencadangkan data" },
    items: [
      {
        en: "Delete everything: on the home page, under Privacy, press \"Delete all my data\". Clearing this site's data in your browser does the same.",
        id: "Hapus semua: di halaman utama, bagian Privasi, tekan \"Hapus semua data saya\". Membersihkan data situs ini di browser juga menghapus semuanya.",
      },
      {
        en: "Back up: download a backup file below and keep it on your laptop. You can restore it later in this or another browser. The file holds your personal data, so keep it safe.",
        id: "Cadangkan: unduh file cadangan di bawah dan simpan di laptopmu. Kamu bisa memulihkannya nanti di browser ini atau browser lain. File itu berisi data pribadimu, jadi simpan baik-baik.",
      },
    ],
  },
];

const SERVICES: { name: string; what: Text }[] = [
  { name: "Nebius Token Factory", what: { en: "AI that builds the screens (Zero Data Retention)", id: "AI yang menyusun layar (Zero Data Retention)" } },
  { name: "OpenUI Gateway (Thesys)", what: { en: "Backup AI, and the OpenUI component language", id: "AI cadangan, dan bahasa komponen OpenUI" } },
  { name: "JSearch (RapidAPI)", what: { en: "Job vacancies: keywords and location only", id: "Lowongan kerja: hanya kata kunci dan lokasi" } },
  { name: "Jooble", what: { en: "Job vacancies: keywords and location only", id: "Lowongan kerja: hanya kata kunci dan lokasi" } },
  { name: "ElevenLabs", what: { en: "Interviewer voice (question text only); ElevenLabs dictation if you choose it (your recorded answer, not stored by iwantwork)", id: "Suara pewawancara (hanya teks pertanyaan); Dikte ElevenLabs bila kamu memilihnya (rekaman jawabanmu, tidak disimpan iwantwork)" } },
  { name: "Google (Chrome)", what: { en: "Dictation, only when you use it", id: "Dikte, hanya saat kamu memakainya" } },
  { name: "Vercel", what: { en: "Hosts the app and its server", id: "Tempat aplikasi dan servernya berjalan" } },
];

function Privacy() {
  const lang = useApp((s) => s.lang);
  const L = (t: Text) => t[lang];
  return (
    <main className="page" style={{ maxWidth: 820 }} data-testid="privacy-page">
      <div className="mono-label">{lang === "en" ? "privacy" : "privasi"}</div>
      <h1 className="h1" style={{ fontSize: 40 }}>
        {lang === "en" ? "Your data stays yours" : "Datamu tetap milikmu"}
      </h1>
      <p className="muted" style={{ marginBottom: 32 }}>
        {lang === "en"
          ? "iwantwork is a buildathon project. This page says exactly what happens to your data."
          : "iwantwork adalah proyek buildathon. Halaman ini menjelaskan apa yang terjadi pada datamu."}
      </p>
      <div className="stack gap-16">
        {SECTIONS.map((s) => (
          <section key={s.id} className="card" style={{ padding: 28 }} id={s.id}>
            <h2 className="h3" style={{ marginBottom: 12 }}>
              {L(s.title)}
            </h2>
            <ul className="privacy-list">
              {s.items.map((it, i) => (
                <li key={i}>{L(it)}</li>
              ))}
            </ul>
          </section>
        ))}
        <section className="card" style={{ padding: 28 }} id="services">
          <h2 className="h3" style={{ marginBottom: 12 }}>
            {lang === "en" ? "Third-party services" : "Layanan pihak ketiga"}
          </h2>
          <table className="privacy-table">
            <tbody>
              {SERVICES.map((s) => (
                <tr key={s.name}>
                  <th scope="row">{s.name}</th>
                  <td>{L(s.what)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <BackupPanel />
        <p className="small muted">
          <Link href="/#privasi">{lang === "en" ? "← Back to the consent and the delete button" : "← Kembali ke persetujuan dan tombol hapus"}</Link>
        </p>
      </div>
    </main>
  );
}
