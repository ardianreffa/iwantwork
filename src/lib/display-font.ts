/**
 * The display font: logo and big headings, on the web and in CV PDFs.
 *
 * To switch to another candidate, change DISPLAY_CHOICE (1-4, see /font).
 * To use a licensed TWK Everett later: put its files in public/fonts/display/ as
 * TWKEverett_400Regular.ttf, TWKEverett_500Medium.ttf, TWKEverett_700Bold.ttf (+ .woff2 for the web
 * if you have them), add it below as choice 5 with `local: true`, and set DISPLAY_CHOICE = 5.
 */
export const DISPLAY_FONTS = {
  1: { name: "Inter Tight", file: "InterTight" },
  2: { name: "Host Grotesk", file: "HostGrotesk" },
  3: { name: "Schibsted Grotesk", file: "SchibstedGrotesk" },
  4: { name: "Instrument Sans", file: "InstrumentSans" },
} as const;

export type DisplayChoice = keyof typeof DISPLAY_FONTS;
export const DISPLAY_CHOICE: DisplayChoice = 1;
export const DISPLAY = DISPLAY_FONTS[DISPLAY_CHOICE];
