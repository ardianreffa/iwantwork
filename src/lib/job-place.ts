/**
 * The job search's Country and Location, filled in from the CV: the profile's city / address text
 * ("Jakarta Selatan" → Indonesia, "Jakarta"; "Quezon City" → Philippines) and, with nothing to go
 * on, the CV format (Indonesia & Asia → Indonesia). Nothing here leaves the browser.
 */
import type { JobCountry } from "./jobs";

const COUNTRY_WORDS: [JobCountry, RegExp][] = [
  ["id", /\b(indonesia|ri)\b/],
  ["ph", /\b(philippines|pilipinas|filipinas)\b/],
  ["my", /\bmalaysia\b/],
  ["sg", /\b(singapore|singapura)\b/],
  ["us", /\b(usa|u\.s\.a?\.?|united states|amerika)\b/],
];
// well-known places (lower case); the country words above win when they are written
const PLACES: Record<Exclude<JobCountry, "id">, string[]> = {
  ph: ["manila", "quezon", "makati", "cebu", "davao", "taguig", "pasig", "mandaluyong", "pasay", "caloocan", "cagayan de oro", "iloilo", "baguio", "angeles", "bacolod", "zamboanga", "metro manila", "mandaue", "paranaque", "las pinas"],
  my: ["kuala lumpur", "penang", "george town", "johor", "petaling jaya", "shah alam", "selangor", "putrajaya", "cyberjaya", "subang", "klang", "ipoh", "malacca", "melaka", "kota kinabalu", "kuching", "seremban", "cheras"],
  sg: ["singapore", "jurong", "tampines", "woodlands", "orchard", "changi", "bedok", "yishun"],
  us: ["new york", "los angeles", "chicago", "houston", "san francisco", "seattle", "austin", "boston", "miami", "dallas", "atlanta", "denver", "washington", "california", "texas", "florida", "san diego", "phoenix", "philadelphia", "portland", "san jose"],
};
const ID_PLACES = ["jakarta", "bandung", "surabaya", "yogyakarta", "jogja", "semarang", "medan", "bekasi", "tangerang", "depok", "bogor", "malang", "denpasar", "bali", "makassar", "palembang", "batam", "solo", "surakarta", "balikpapan", "pontianak", "manado", "padang", "pekanbaru", "banjarmasin", "samarinda", "cirebon", "serang", "sidoarjo", "lampung"];

const has = (text: string, word: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);

/** "Jakarta Selatan" → "Jakarta"; "Kota Bandung" → "Bandung"; only the first part before a comma. */
export function cityName(raw: string) {
  const first = raw.split(",")[0].replace(/\s+/g, " ").trim();
  return first
    .replace(/^(kota|kab\.?|kabupaten)\s+/i, "")
    .replace(/\s+(selatan|utara|barat|timur|pusat|raya)$/i, "")
    .slice(0, 60);
}

export function placeFromCv(p: { city?: string; address?: string }, format: "id" | "intl"): { country: JobCountry; location: string } {
  const city = (p.city ?? "").trim();
  const text = `${city} ${p.address ?? ""}`.toLowerCase();
  let country: JobCountry | null = null;
  for (const [c, re] of COUNTRY_WORDS) if (re.test(text)) country = c;
  // the city field comes first, then the rest of the address
  const lookIn = (s: string) => {
    const t = s.toLowerCase();
    for (const [c, list] of Object.entries(PLACES) as [JobCountry, string[]][]) if (list.some((w) => has(t, w))) return c;
    return ID_PLACES.some((w) => has(t, w)) ? ("id" as const) : null;
  };
  country = country ?? lookIn(city) ?? lookIn(p.address ?? "");
  if (!country) country = format === "id" ? "id" : "id"; // no hint at all: the app's home market
  // Singapore is a city-state: the location is just "Singapore"
  const location = country === "sg" ? "Singapore" : cityName(city);
  return { country, location };
}
