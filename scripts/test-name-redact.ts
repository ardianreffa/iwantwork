// Name redaction: every part of the name, also parts the name field does not hold, and a name
// introduced in the story while the field is empty. Run: npm run test:name-redact
import { EMPTY_PROFILE, type Profile } from "@/lib/cv";
import { redact } from "@/lib/pii";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const p = (fullName: string): Profile => ({ ...EMPTY_PROFILE, fullName });
const leaks = (out: string, words: string[]) => words.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(out));

const cases: [string, string, string[], string[]][] = [
  // field, story, must be hidden, must stay
  ["Bima Pratama", "Nama saya Bima Aditya Pratama, lulusan Teknik Informatika. Aditya biasa membantu tim data.", ["Bima", "Aditya", "Pratama"], ["Teknik", "Informatika", "tim"]],
  ["Bima Pratama", "Saya Bima Aditya Pratama dan saya magang di Bank BJB.", ["Bima", "Aditya", "Pratama"], ["Bank", "BJB", "magang"]],
  ["", "Nama saya Bima Aditya Pratama. Saya magang di Bank BJB selama 6 bulan.", ["Bima", "Aditya", "Pratama"], ["Bank", "BJB", "magang"]],
  ["", "nama saya bima aditya pratama dan saya suka data.", ["bima", "aditya", "pratama"], ["suka", "data"]],
  ["", "Hi, I'm Bima Aditya Pratama. I am a data analyst at PT Maju.", ["Bima", "Aditya", "Pratama"], ["data", "analyst", "Maju"]],
  ["", "My name is Siti Nur Aisyah and I worked at Tokopedia.", ["Siti", "Nur", "Aisyah"], ["worked", "Tokopedia"]],
  ["Rina Wijaya", "Saya Rina, lulusan Manajemen. Rina Wijaya pernah magang di BCA.", ["Rina", "Wijaya"], ["Manajemen", "BCA"]],
  ["Bima Aditya Pratama", "Bima Aditya Pratama, Bima, Aditya, Pratama.", ["Bima", "Aditya", "Pratama"], []],
  ["", "Saya lulusan Manajemen dan magang di Bank BJB.", [], ["Manajemen", "Bank", "BJB", "lulusan"]],
  ["", "I am passionate about Data and I led a team.", [], ["passionate", "Data", "team"]],
];
for (const [field, story, hidden, kept] of cases) {
  const out = redact(story, p(field));
  const leaked = leaks(out, hidden);
  const lost = kept.filter((w) => !new RegExp(`\\b${w}\\b`).test(out));
  check(!leaked.length && !lost.length, `field "${field}" → ${JSON.stringify(out)}${leaked.length ? ` LEAKED ${leaked}` : ""}${lost.length ? ` LOST ${lost}` : ""}`);
}
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
