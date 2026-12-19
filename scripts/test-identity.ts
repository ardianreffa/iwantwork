// Identity from the story, in the browser (no AI), and nothing of it reaches the AI. Run: npm run test:identity
import { EMPTY_PROFILE } from "@/lib/cv";
import { detectIdentity } from "@/lib/identity";
import { redact } from "@/lib/pii";
import { SAMPLE_STORY } from "@/lib/sample-story";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
for (const lang of ["id", "en"] as const) {
  const id = detectIdentity(SAMPLE_STORY[lang]);
  check(id.fullName === "Bima Aditya Pratama", `[${lang}] name: ${id.fullName}`);
  check(id.email === "bima.pratama@gmail.com", `[${lang}] email: ${id.email}`);
  check(id.phone === "0812-3456-7890", `[${lang}] phone: ${id.phone}`);
  check(id.city === (lang === "id" ? "Jakarta Selatan" : "South Jakarta"), `[${lang}] city: ${id.city}`);
  check(id.links.linkedin === "linkedin.com/in/bimapratama" && id.links.portfolio === "bimapratama.design", `[${lang}] links: ${JSON.stringify(id.links)}`);
  const sent = redact(SAMPLE_STORY[lang], { ...EMPTY_PROFILE, ...id });
  const leaks = ["Bima", "Aditya", "Pratama", "bima.pratama", "gmail", "3456", "7890", "linkedin.com", "bimapratama", "Jakarta Selatan", "South Jakarta"].filter((x) => sent.includes(x));
  check(!leaks.length, `[${lang}] nothing personal sent to the AI${leaks.length ? ": " + leaks : ""}`);
  check(sent.includes("Rp150") && sent.includes("3,75".replace(",", lang === "id" ? "," : ".")) && sent.includes("Kilat Niaga"), `[${lang}] facts stay in the text`);
}
const cases: [string, string][] = [
  ["Nama saya Rina Wijaya. Saya lulusan S1 Manajemen.", "Rina Wijaya"],
  ["Saya Dewi Lestari, lulusan Akuntansi UGM tahun 2022.", "Dewi Lestari"],
  ["My name is John Tan and I studied IT.", "John Tan"],
  ["I'm Sarah Lim, a data analyst with 3 years of experience.", "Sarah Lim"],
  ["Halo, saya Andi. Saya kerja di bank.", "Andi"],
  ["nama saya budi santoso, umur 25", "Budi Santoso"],
  ["Saya lulusan S1 Manajemen dan magang di Bank BJB selama 3 bulan.", ""],
  ["I worked at Grab for two years as an operations analyst.", ""],
];
for (const [text, want] of cases) check(detectIdentity(text).fullName === want, `name in "${text.slice(0, 40)}…" → "${detectIdentity(text).fullName}"`);
const money = detectIdentity("Mengelola anggaran Rp 150.000.000 per bulan. HP: +62 812 1111 2222.");
check(money.phone === "+62 812 1111 2222", `money is not a phone: ${money.phone}`);
check(redact("anggaran Rp 150.000.000 per bulan", EMPTY_PROFILE).includes("150.000.000"), "redact keeps amounts of money");
const gh = detectIdentity("Portofolio: https://github.com/andi-dev dan situs andi.dev, email andi@andi.dev");
check(gh.links.github === "https://github.com/andi-dev" && gh.links.portfolio === "andi.dev", `github + portfolio, email domain ignored: ${JSON.stringify(gh.links)}`);
check(detectIdentity("Saya berdomisili di Bandung dan kuliah di ITB.").city === "Bandung", "city: berdomisili di Bandung");
check(!Object.keys(detectIdentity("Keahlian: ASP.NET, Socket.io, C#, SQL Server.").links).length, "ASP.NET and Socket.io are not links");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
