// Country + Location from the CV (no browser). Usage: npm run test:job-place
import { cityName, placeFromCv } from "../src/lib/job-place";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const t = (city: string, address: string, format: "id" | "intl", country: string, location: string) => {
  const r = placeFromCv({ city, address }, format);
  check(r.country === country && r.location === location, `"${city}" / "${address}" (${format}) → ${r.country}, "${r.location}"${r.country === country && r.location === location ? "" : ` (wanted ${country}, "${location}")`}`);
};
t("Jakarta Selatan", "", "id", "id", "Jakarta");
t("Kota Bandung", "Jl. Merdeka No. 10", "id", "id", "Bandung");
t("Kab. Sleman", "Yogyakarta", "id", "id", "Sleman");
t("Bandung", "Jl. Merdeka No. 10, Bandung", "intl", "id", "Bandung");
t("Quezon City", "", "intl", "ph", "Quezon City");
t("Cebu", "Cebu City, Philippines", "intl", "ph", "Cebu");
t("Kuala Lumpur", "", "intl", "my", "Kuala Lumpur");
t("George Town, Penang", "", "intl", "my", "George Town");
t("Singapore", "", "intl", "sg", "Singapore");
t("Jurong East", "", "intl", "sg", "Singapore");
t("Austin, TX", "", "intl", "us", "Austin");
t("", "", "id", "id", "");
t("", "", "intl", "id", "");
t("Springfield", "12 Main St, USA", "intl", "us", "Springfield");
t("Bekasi", "Indonesia", "intl", "id", "Bekasi");
check(cityName("Jakarta Utara, DKI Jakarta") === "Jakarta", "cityName keeps the part before the comma, without the district direction");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
