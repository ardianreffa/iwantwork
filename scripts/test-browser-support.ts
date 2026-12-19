// Honest browser info, no browser needed: the greeting's wording, human dictation messages, the browser check.
// Usage: npm run test:browser-support
import { greetingOf } from "../src/lib/interview-store";
import { dictationErrorText, dictationSupport } from "../src/lib/voice";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const id = greetingOf("id-female", "id", 5);
const en = greetingOf("en-female", "en", 5);
check(id === "Halo, saya Arunika, rekruter HR. Ini latihan wawancara 5 menit.", `ID greeting keeps "HR": ${id}`);
check(en === "Hi, I'm Eryn, an HR recruiter. This is a 5-minute practice interview.", `EN greeting: ${en}`);
check(greetingOf("id-male", "id", 5).includes("manajer perekrutan") && greetingOf("en-male", "en", 5).includes(", a hiring manager."), "the other interviewers: first letter lowered only");
const L = (e: string, i: string) => i;
for (const code of ["network", "not-allowed", "service-not-allowed", "audio-capture", "no-speech", "aborted", "whatever"]) {
  const t = dictationErrorText(code, L);
  check(t.length > 30 && !t.includes(code === "whatever" ? "xx" : code) && !/error|network$/i.test(t.split(" ")[0]), `${code}: "${t.slice(0, 70)}…"`);
}
check(/Chrome atau Microsoft Edge/.test(dictationErrorText("network", L)) && /izin|Izinkan/i.test(dictationErrorText("not-allowed", L)), "network → suggests Chrome/Edge; not-allowed → microphone permission");
const g = globalThis as unknown as { window?: unknown; navigator?: unknown };
const set = (ua: string, extra: Record<string, unknown> = {}, api = true) => {
  g.window = api ? { webkitSpeechRecognition: function () {} } : {};
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: ua, ...extra }, configurable: true });
};
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
set(CHROME);
check(dictationSupport().ok, "Chrome: supported");
set(CHROME + " Edg/130.0.0.0");
check(dictationSupport().ok, "Edge: supported");
set(CHROME, { brave: {} });
check(!dictationSupport().ok && dictationSupport().why === "brave", "Brave: not supported (blocks the speech service)");
set("Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0", {}, false);
check(!dictationSupport().ok && dictationSupport().why === "api", "Firefox: no API");
set("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15");
check(!dictationSupport().ok && dictationSupport().why === "browser", "Safari: not promised");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
