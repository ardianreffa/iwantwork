/**
 * Web versions of the four display-font candidates, self-hosted from public/fonts/display
 * (OFL TTFs, no network needed at build time). For a licensed TWK Everett, add the same block
 * with its files (see src/lib/display-font.ts).
 */
import localFont from "next/font/local";

// next/font needs literal options here (it reads them at build time).
export const font1 = localFont({
  src: [
    { path: "../../public/fonts/display/InterTight_400Regular.ttf", weight: "400" },
    { path: "../../public/fonts/display/InterTight_500Medium.ttf", weight: "500" },
    { path: "../../public/fonts/display/InterTight_700Bold.ttf", weight: "700" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-display-1",
});
export const font2 = localFont({
  src: [
    { path: "../../public/fonts/display/HostGrotesk_400Regular.ttf", weight: "400" },
    { path: "../../public/fonts/display/HostGrotesk_500Medium.ttf", weight: "500" },
    { path: "../../public/fonts/display/HostGrotesk_700Bold.ttf", weight: "700" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-display-2",
});
export const font3 = localFont({
  src: [
    { path: "../../public/fonts/display/SchibstedGrotesk_400Regular.ttf", weight: "400" },
    { path: "../../public/fonts/display/SchibstedGrotesk_500Medium.ttf", weight: "500" },
    { path: "../../public/fonts/display/SchibstedGrotesk_700Bold.ttf", weight: "700" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-display-3",
});
export const font4 = localFont({
  src: [
    { path: "../../public/fonts/display/InstrumentSans_400Regular.ttf", weight: "400" },
    { path: "../../public/fonts/display/InstrumentSans_500Medium.ttf", weight: "500" },
    { path: "../../public/fonts/display/InstrumentSans_700Bold.ttf", weight: "700" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-display-4",
});

export const displayFonts = { 1: font1, 2: font2, 3: font3, 4: font4 } as const;
/** Class names that define all four CSS variables. */
export const displayFontVars = [font1, font2, font3, font4].map((f) => f.variable).join(" ");
