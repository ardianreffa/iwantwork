/**
 * Fictional example stories for "Try an example" on the home page and for the tests. Every
 * person, company, contact and link is made up (emails @example.com, obviously fake numbers,
 * example links). Each story holds concrete numbers so the facts check is tested.
 */
export type ExampleStory = {
  id: string;
  lang: "id" | "en";
  flag: string;
  name: string;
  role: string;
  level: [string, string];
  story: string;
  /** The numbers the CV must keep (as regex sources). */
  facts: string[];
  /** The CV format the example uses (US: "intl" = no photo, no date of birth, Letter paper). */
  format?: "id" | "intl";
};

const BIMA_ID = `Perkenalkan, saya Bima Aditya Pratama, 28 tahun, tinggal di Jakarta Selatan. Email bima.pratama@example.com, HP 0812-0000-0001, LinkedIn linkedin.com/in/bima-example, portofolio bima-example.design.

Saat ini saya Senior Growth Marketer di PT Kilat Niaga Digital (Jan 2023 – sekarang). Di sana saya menurunkan CAC 30% dan menaikkan konversi 45% lewat uji A/B halaman landing.

Sebelumnya saya Marketing Manager di PT Sinar Ritel Nusantara (Jan 2021 – Des 2022). Saya memimpin tim 12 orang, menjalankan kampanye branding nasional, dan menyusun analisis retensi pelanggan setiap bulan.

Saya mulai karier sebagai Digital Marketing Specialist di Kopi Senja Group (Jul 2019 – Des 2020). Saya menaikkan engagement media sosial 25% dan mengelola anggaran iklan Rp150 juta per bulan untuk Meta Ads dan Google Ads.

Pendidikan: S1 Manajemen di Universitas Indonesia (2015 – 2019) dengan IPK 3,75, lalu S2 Magister Manajemen di Universitas Gadjah Mada (2019 – 2021) dengan IPK 3,89. Waktu kuliah S1 saya Kepala Divisi Humas Himpunan Mahasiswa Manajemen (2018 – 2019).

Keahlian: Meta Ads, Google Ads, Google Analytics 4, SEO, SQL, Looker Studio, A/B testing, copywriting, HubSpot. Sertifikat: Google Ads Search Certification (2023) dan Meta Certified Digital Marketing Associate (2022).

Bahasa Indonesia adalah bahasa ibu saya, dan bahasa Inggris saya aktif dengan TOEFL ITP 560 dan IELTS 7.0.`;

const BIMA_EN = `Hi, my name is Bima Aditya Pratama, I'm 28 and I live in South Jakarta. Email bima.pratama@example.com, phone 0812-0000-0001, LinkedIn linkedin.com/in/bima-example, portfolio bima-example.design.

I am currently a Senior Growth Marketer at PT Kilat Niaga Digital (Jan 2023 – present). I cut CAC by 30% and raised conversion by 45% through A/B tests on landing pages.

Before that I was Marketing Manager at PT Sinar Ritel Nusantara (Jan 2021 – Dec 2022). I led a team of 12 people, ran a national branding campaign, and wrote a monthly customer retention analysis.

I started as a Digital Marketing Specialist at Kopi Senja Group (Jul 2019 – Dec 2020). I raised social media engagement by 25% and managed an ad budget of Rp150 million per month for Meta Ads and Google Ads.

Education: Bachelor of Management at Universitas Indonesia (2015 – 2019) with a GPA of 3.75, then a Master of Management at Universitas Gadjah Mada (2019 – 2021) with a GPA of 3.89. During my bachelor's I was Head of Public Relations of the Management Student Association (2018 – 2019).

Skills: Meta Ads, Google Ads, Google Analytics 4, SEO, SQL, Looker Studio, A/B testing, copywriting, HubSpot. Certificates: Google Ads Search Certification (2023) and Meta Certified Digital Marketing Associate (2022).

Indonesian is my native language, and my English is fluent with TOEFL ITP 560 and IELTS 7.0.`;

const BIMA_FACTS = ["25%", "150", "30%", "45%", "12", "3[.,]75", "3[.,]89", "560", "7[.,]0"];

export const EXAMPLES: ExampleStory[] = [
  { id: "bima", lang: "id", flag: "🇮🇩", name: "Bima Aditya Pratama", role: "Senior Growth Marketer · Jakarta", level: ["Senior · 7 years", "Senior · 7 tahun"], story: BIMA_ID, facts: BIMA_FACTS },
  {
    id: "sari",
    lang: "id",
    flag: "🇮🇩",
    name: "Sari Wulandari",
    role: "S1 Akuntansi · Yogyakarta",
    level: ["Fresh graduate", "Lulusan baru"],
    story: `Halo, nama saya Sari Wulandari, 23 tahun, tinggal di Yogyakarta. Email sari.wulandari@example.com, HP 0813-0000-0002, LinkedIn linkedin.com/in/sari-example.

Saya lulusan baru S1 Akuntansi Universitas Gadjah Mada (2020 – 2024) dengan IPK 3,62. Skripsi saya tentang kepatuhan pajak UMKM di Sleman.

Saya magang sebagai Audit Intern di KAP Hadi Wijaya & Rekan (Feb 2024 – Mei 2024). Saya membantu audit 6 klien, memeriksa lebih dari 300 bukti transaksi, dan menyusun 12 kertas kerja audit.

Di kampus saya Bendahara Himpunan Mahasiswa Akuntansi (2022 – 2023) dan mengelola dana kegiatan Rp45 juta untuk 8 acara.

Saya punya sertifikat Brevet Pajak A dan B (2023) dari IAI.

Keahlian: Microsoft Excel (VLOOKUP, pivot table), Accurate, pembukuan, rekonsiliasi bank, PPh 21.

Bahasa Indonesia adalah bahasa ibu saya, dan bahasa Inggris saya aktif (TOEFL ITP 540).`,
    facts: ["3[.,]62", "300", "12", "45", "540", "21"],
  },
  {
    id: "miguel",
    lang: "en",
    flag: "🇵🇭",
    name: "Miguel Santos",
    role: "Software Engineer · Manila",
    level: ["Mid-level · 5 years", "Menengah · 5 tahun"],
    story: `Hi, I'm Miguel Santos, a software engineer based in Manila, Philippines. Email miguel.santos@example.com, phone +63 917 000 0003, GitHub github.com/miguel-example.

Since March 2022 I have been a Backend Engineer at Lakbay Tech (Mar 2022 – present). I built REST APIs in Node.js and TypeScript that serve 2 million requests per day, and cut the average API response time by 40% with Redis caching. I moved 15 services to AWS (ECS, Lambda, RDS), which lowered hosting costs by 25%.

Before that I was a Junior Full-Stack Developer at Isla Commerce (Jan 2021 – Feb 2022). I built React screens for an online shop with 50,000 monthly users and wrote tests that raised code coverage from 45% to 80%.

I studied BS Computer Science at the University of the Philippines Diliman (2016 – 2020) and graduated cum laude.

Skills: Node.js, TypeScript, React, PostgreSQL, Redis, AWS, Docker, GitHub Actions. Certificate: AWS Certified Developer – Associate (2023).

Filipino is my native language and my English is fluent.`,
    facts: ["40%", "15", "25%", "45%", "80%", "50[,.]?000"],
  },
  {
    id: "aisyah",
    lang: "en",
    flag: "🇲🇾",
    name: "Aisyah Rahman",
    role: "UX/UI Designer · Kuala Lumpur",
    level: ["Senior · 6 years", "Senior · 6 tahun"],
    story: `My name is Aisyah Rahman, a UX/UI designer living in Kuala Lumpur, Malaysia. Email aisyah.rahman@example.com, phone +60 12-000 0004, Behance behance.net/aisyah-example, Dribbble dribbble.com/aisyah-example.

Since June 2022 I have been a Senior Product Designer at Kedai Pay (Jun 2022 – present). I redesigned the checkout flow and raised completed payments by 18%, ran 30 user interviews, and built a design system with 120 components used by four product teams.

Before that I was a UI/UX Designer at Rimba Studio (Jul 2020 – May 2022), where I designed 12 mobile apps for clients and cut the design hand-off time from five days to two.

I hold a Bachelor of Design (Multimedia) from Multimedia University (2016 – 2020) with a CGPA of 3.71.

Skills: Figma, Adobe XD, Illustrator, prototyping, user research, usability testing, design systems, HTML/CSS. Certificate: Google UX Design Certificate (2021).

Languages: Malay (native), English (fluent), Mandarin (basic).`,
    facts: ["18%", "30", "120", "12", "3[.,]71"],
  },
  {
    id: "linh",
    lang: "en",
    flag: "🇻🇳",
    name: "Nguyen Thi Linh",
    role: "Barista & Shift Lead · Ho Chi Minh City",
    level: ["Hands-on · 4 years", "Lapangan · 4 tahun"],
    story: `Hi, I'm Nguyen Thi Linh, I live in Ho Chi Minh City, Vietnam. Email linh.nguyen@example.com, phone +84 90 000 0005, LinkedIn linkedin.com/in/linh-example.

Since August 2023 I have been a Shift Lead Barista at Saigon Bean Coffee (Aug 2023 – present). I lead a team of 6 baristas on the morning shift, we serve about 350 cups a day, and I cut the average waiting time from 7 minutes to 4 minutes by changing how we take orders at rush hour. I also train every new barista: 9 people so far.

Before that I was a Cashier at Mekong Mart supermarket (Jan 2021 – Jul 2023). I handled about 200 customers a day, closed the till every evening with no cash differences for 18 months in a row, and helped count stock for the monthly inventory.

I finished high school at Le Hong Phong High School (2020) and have a Food Safety Certificate (2023) and a Barista Skills Level 2 certificate from a coffee academy (2022).

Skills: espresso and latte art, POS cash register, cash handling, customer service, stock counting, opening and closing routines, training new staff.

Vietnamese is my native language and my English is good for work (I serve many foreign customers every day).`,
    facts: ["6", "350", "7", "4", "9", "200", "18"],
  },
  {
    id: "jordan",
    lang: "en",
    flag: "🇺🇸",
    name: "Jordan Miller",
    role: "Warehouse Associate · Columbus, OH",
    level: ["US résumé · 1 page", "Résumé AS · 1 halaman"],
    format: "intl",
    story: `My name is Jordan Miller and I live in Columbus, Ohio, USA. Email jordan.miller@example.com, phone +1 614 000 0106, LinkedIn linkedin.com/in/jordan-example.

I have worked as a Warehouse Associate at Buckeye Fulfillment Center since May 2022 (May 2022 – present). I pick and pack about 180 orders per shift with a 99.6% accuracy rate, I am certified to drive a forklift and a reach truck, and I trained 5 new hires on our scanning system. Our team had zero safety incidents in 2024.

Before that I was a Retail Sales Associate at Main Street Outdoor Supply (Jun 2019 – Apr 2022). I helped customers on the sales floor, ran the register, and set up seasonal displays; I was Employee of the Month 3 times.

I graduated from Westland High School in Columbus (2019) and completed an OSHA 10-Hour General Industry course (2023). Forklift certification (2022).

Skills: order picking and packing, RF scanners, forklift and reach truck, inventory cycle counts, shipping and receiving, Microsoft Excel, customer service.

English is my native language.`,
    facts: ["180", "99[.,]6", "5", "3"],
  },
];

/** The Bima story in both languages (tests: the same person, story in ID or EN). */
export const SAMPLE_STORY = { id: BIMA_ID, en: BIMA_EN } as const;
export const SAMPLE_FACTS = BIMA_FACTS;
