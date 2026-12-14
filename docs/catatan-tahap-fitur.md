# Catatan untuk tahap fitur

Aturan yang sudah disepakati sebelum membangun fitur iwantwork.

## 1. Setiap permintaan ke AI membawa data CV/profil yang relevan

- Server (bukan browser, bukan AI) menyusun konteks pengguna lalu mengirimkannya bersama pertanyaan: profil, isi CV, lowongan yang sedang dilihat, riwayat wawancara.
- Kirim hanya bagian yang relevan untuk layar itu (misalnya untuk JobMatchCard: skill + pengalaman dari CV, dan teks lowongan), supaya prompt tetap pendek dan cepat.
- Data ini masuk sebagai pesan konteks terpisah, **bukan** ke `preamble`/`additionalRules`/`examples` (aturan OpenUI: teks buatan pengguna tidak boleh masuk ke prompt options).
- Aturan "jangan mengarang" di `src/lib/library.ts` bergantung pada ini: AI hanya boleh memakai fakta yang ada di konteks, sisanya ditulis sebagai placeholder seperti `[jumlah]`.

## 2. Bagian layar yang selalu sama dibuat dengan kode biasa

- Kerangka halaman (header, navigasi, langkah CV → desain → lowongan → wawancara, tombol tetap, form isian) dibuat sebagai komponen React biasa.
- AI hanya menulis bagian yang memang berubah per jawaban (kartu kecocokan, radar skill, rapor wawancara, saran).
- Tujuannya: AI menulis lebih sedikit OpenUI Lang, sehingga lebih cepat muncul, lebih murah, dan lebih sedikit peluang error.
- Kalau data sudah pasti (misalnya daftar lowongan dari Jooble/JSearch), tampilkan dengan kode biasa; minta AI hanya untuk penilaian/penjelasannya.

## 3. Pengaturan model

- Penyedia AI: `AI_PROVIDER` di `.env.local` (`openui` atau `nebius`), lihat `src/lib/ai-provider.ts`.
- Model OpenUI: `OPENUI_MODEL` di `.env.local`. Pilih berdasarkan benchmark di halaman `/uji`.
