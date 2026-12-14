/**
 * Web versions of the four display-font candidates (Google Fonts via next/font: downloaded at
 * build time and served from this app, OFL licence).
 * For a licensed TWK Everett, use next/font/local here instead (see src/lib/display-font.ts).
 */
import { Host_Grotesk, Instrument_Sans, Inter_Tight, Schibsted_Grotesk } from "next/font/google";

// next/font needs literal options here (it reads them at build time).
export const font1 = Inter_Tight({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], display: "swap", preload: false, variable: "--font-display-1" });
export const font2 = Host_Grotesk({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], display: "swap", preload: false, variable: "--font-display-2" });
export const font3 = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], display: "swap", preload: false, variable: "--font-display-3" });
export const font4 = Instrument_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], display: "swap", preload: false, variable: "--font-display-4" });

export const displayFonts = { 1: font1, 2: font2, 3: font3, 4: font4 } as const;
/** Class names that define all four CSS variables. */
export const displayFontVars = [font1, font2, font3, font4].map((f) => f.variable).join(" ");
