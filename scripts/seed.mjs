// Sample data for browser tests (fictional person).
export const story = "Saya lulusan S1 Manajemen Universitas Padjadjaran tahun 2023 dengan IPK 3,45. Saya magang di Bank BJB cabang Bandung selama 3 bulan sebagai customer service dan menangani sekitar 40 nasabah per hari. Saya juga ketua divisi acara di himpunan mahasiswa dan mengadakan seminar karier untuk 200 peserta. Saya bisa Microsoft Excel, PowerPoint, dan sedikit Canva.";
export const seedState = (overrides = {}) => ({
  state: {
    lang: "id",
    consentAt: new Date().toISOString(),
    profile: { fullName: "Rina Wijaya", email: "rina.w@gmail.com", phone: "0812 3456 7890", city: "Bandung", address: "Jl. Merdeka No. 10, Bandung", birthDate: "12 Maret 1999", photo: "" },
    userTexts: [story],
    storyDraft: story,
    draftProgram: "",
    cv: {
      headline: "Customer Service Banking",
      summary: "Lulusan S1 Manajemen dengan pengalaman magang customer service di bank. Terbiasa melayani sekitar 40 nasabah per hari.",
      experiences: [{ id: "exp1", role: "Customer Service Intern", organization: "Bank BJB Cabang Bandung", period: "[periode]", location: "Bandung", bullets: ["Menangani sekitar 40 nasabah per hari di meja customer service.", "Meningkatkan kepuasan nasabah sebesar [persentase]."] }],
      education: [{ id: "edu1", degree: "S1 Manajemen", school: "Universitas Padjadjaran", period: "2023", details: ["IPK 3,45"] }],
      skills: ["Customer Service", "Microsoft Excel", "PowerPoint"],
      extras: [{ id: "ext1", title: "Organisasi", items: ["Ketua Divisi Acara Himpunan Mahasiswa: mengadakan seminar karier untuk 200 peserta."] }],
      order: ["summary", "experience", "education", "skills", "extras"],
    },
    template: "classic",
    format: "id",
    ...overrides,
  },
  version: 1,
});
