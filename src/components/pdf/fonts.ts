/**
 * PDF fonts: Noto (SIL Open Font License, see public/fonts/OFL.txt). Noto Sans covers Latin
 * incl. Vietnamese; Noto Sans Thai is the fallback for Thai. Files live in public/fonts.
 */
import { Font } from "@react-pdf/renderer";

export const SANS = ["NotoSans", "NotoSansThai"];
export const SERIF = ["NotoSerif", "NotoSansThai"];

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
    ],
  });
  // Never break words with a hyphen ("De-veloper", "mag-ang").
  Font.registerHyphenationCallback((word) => [word]);
}
