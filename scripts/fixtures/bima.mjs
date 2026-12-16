// The tester's long CV "Bima" (fictional): a digital marketer with 4 jobs, 2 studies, 14 skills in
// categories, certificates, languages, activities and one [blank] left to fill. Used by test:pdf
// (FIXTURES=bima) and the browser test test:bima.
const profile = { fullName: "Rina Wijaya", email: "rina.w@gmail.com", phone: "0812 3456 7890", city: "Bandung", address: "Jl. Merdeka No. 10, Bandung", birthDate: "12 Maret 1999", photo: "" };
export const bimaProfile = { ...profile, fullName: "Bima Aditya Pratama", email: "bima.pratama@gmail.com", phone: "081234567890", city: "Jakarta", address: "Jl. Kenanga No. 5, Jakarta Selatan", birthDate: "3 Mei 1998" };
const B = (role, organization, period, location, bullets) => ({ id: role, role, organization, period, location, bullets });
export const bimaCv = {
  headline: "Digital Marketing Specialist",
  summary: "Lulusan Sistem Informasi dengan 4 tahun pengalaman pemasaran digital. Mengelola iklan Meta dan Google dengan anggaran bulanan hingga Rp150 juta dan menurunkan biaya per akuisisi 28%. Terbiasa bekerja dengan data, tim kreatif, dan target penjualan.",
  experiences: [
    B("Digital Marketing Specialist", "PT Niaga Digital Nusantara", "Mar 2023 - sekarang", "Jakarta", [
      "Mengelola kampanye Meta Ads dan Google Ads dengan anggaran Rp150 juta per bulan untuk 6 merek.",
      "Menurunkan biaya per akuisisi 28% dalam 6 bulan lewat uji A/B materi iklan.",
      "Menyusun dasbor Looker Studio mingguan untuk tim penjualan dan manajemen.",
      "Melatih 3 staf junior menyusun rencana konten dan membaca laporan iklan.",
    ]),
    B("Performance Marketing Executive", "Toko Kita Online", "Jan 2021 - Feb 2023", "Jakarta", [
      "Menjalankan iklan TikTok Ads dan Shopee Ads untuk 40 produk unggulan.",
      "Menaikkan penjualan dari iklan 2,1 kali lipat dalam satu tahun.",
      "Mengatur jadwal promo bulanan bersama tim gudang dan layanan pelanggan.",
      "Membuat laporan [tujuan atau hasil] untuk rapat bulanan.",
    ]),
    B("Social Media Officer", "Kopi Senja Group", "Jun 2019 - Des 2020", "Bandung", [
      "Mengelola 3 akun Instagram dengan total 85 ribu pengikut.",
      "Membuat kalender konten mingguan dan menulis caption.",
      "Menjawab pesan dan komentar pelanggan setiap hari.",
      "Bekerja sama dengan 20 kreator lokal untuk promosi menu baru.",
    ]),
    B("Data Analyst Intern", "PT Maju Jaya", "Jan 2019 - Jun 2019", "Bandung", [
      "Membersihkan data penjualan 12 cabang dengan Excel dan SQL.",
      "Membuat laporan tren penjualan bulanan untuk manajer area.",
      "Membantu survei kepuasan pelanggan dengan 300 responden.",
    ]),
  ],
  education: [
    { id: "ed1", degree: "S1 Sistem Informasi", school: "Universitas Komputer Indonesia", period: "2015 - 2019", details: ["IPK 3,52"] },
    { id: "ed2", degree: "Digital Marketing Bootcamp", school: "RevoU", period: "2021", details: [] },
  ],
  skills: ["Meta Ads", "Google Ads", "TikTok Ads", "Shopee Ads", "SEO", "Google Analytics 4", "Looker Studio", "SQL", "Microsoft Excel", "Copywriting", "Content Planning", "Canva", "A/B Testing", "Manajemen Kampanye"],
  skillCats: {
    "Meta Ads": "Iklan digital", "Google Ads": "Iklan digital", "TikTok Ads": "Iklan digital", "Shopee Ads": "Iklan digital", "A/B Testing": "Iklan digital", "Manajemen Kampanye": "Iklan digital",
    SEO: "Analitik & data", "Google Analytics 4": "Analitik & data", "Looker Studio": "Analitik & data", SQL: "Analitik & data", "Microsoft Excel": "Analitik & data",
    Copywriting: "Konten", "Content Planning": "Konten", Canva: "Konten",
  },
  extras: [
    { id: "cert", title: "Sertifikat", kind: "other", items: ["Google Ads Search Certification (2023)", "Meta Certified Digital Marketing Associate (2022)", "Google Analytics Certification (2022)"] },
    { id: "lang", title: "Bahasa", kind: "other", items: ["Bahasa Indonesia (penutur asli)", "English (aktif, TOEIC 820)"] },
    { id: "act", title: "Kegiatan", kind: "activities", items: ["Pembicara kelas pemasaran digital untuk 50 UMKM binaan (2023).", "Relawan pengajar literasi digital di Bandung (2020)."] },
  ],
  order: ["summary", "experience", "education", "skills", "projects", "activities", "extras"],
};
