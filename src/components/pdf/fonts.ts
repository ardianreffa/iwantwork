/**
 * PDF fonts: Noto (SIL Open Font License, see public/fonts/OFL.txt). Noto Sans covers Latin
 * incl. Vietnamese; Noto Sans Thai is the fallback for Thai. Files live in public/fonts.
 */
import { Font } from "@react-pdf/renderer";

import { DISPLAY } from "@/lib/display-font";

export const SANS = ["NotoSans", "NotoSansThai"];
export const SERIF = ["NotoSerif", "NotoSansThai"];
/** Display font (logo/heading font, see src/lib/display-font.ts) with Noto as fallback for Vietnamese/Thai. */
export const DISPLAY_PDF = ["Display", "NotoSans", "NotoSansThai"];

let registeredFor: string | null = null;

/** `base` is "/fonts"-style URL in the browser, or a folder path in Node tests. */
export function registerCvFonts(base: string) {
  if (registeredFor === base) return;
  registeredFor = base;
  const f = (name: string) => `${base}/${name}`;
  Font.register({
    family: "NotoSans",
    fonts: [
      { src: f("NotoSans-Regular.ttf"), fontWeight: 400 },
      { src: f("NotoSans-Bold.ttf"), fontWeight: 700 },
      { src: f("NotoSans-Italic.ttf"), fontWeight: 400, fontStyle: "italic" },
    ],
  });
  const d = (w: string) => `${base}/display/${DISPLAY.file}_${w}.ttf`;
  Font.register({
    family: "Display",
    fonts: [
      { src: d("400Regular"), fontWeight: 400 },
      { src: d("500Medium"), fontWeight: 500 },
      { src: d("700Bold"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: "NotoSerif",
    fonts: [
      { src: f("NotoSerif-Regular.ttf"), fontWeight: 400 },
      { src: f("NotoSerif-Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: "NotoSansThai",
    fonts: [
      { src: f("NotoSansThai-Regular.ttf"), fontWeight: 400 },
      { src: f("NotoSansThai-Bold.ttf"), fontWeight: 700 },
      // Thai has no italic: upright letters are used for italic text too.
      { src: f("NotoSansThai-Regular.ttf"), fontWeight: 400, fontStyle: "italic" },
    ],
  });
  // Never break words with a hyphen ("De-veloper", "mag-ang").
  Font.registerHyphenationCallback((word) => [word]);
}
