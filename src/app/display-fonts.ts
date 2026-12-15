/**
 * Web version of the display font (Host Grotesk, OFL), self-hosted from public/fonts/display
 * (no network needed at build time). See src/lib/display-font.ts.
 */
import localFont from "next/font/local";

// next/font needs literal options here (it reads them at build time).
export const displayFont = localFont({
  src: [
    { path: "../../public/fonts/display/HostGrotesk_400Regular.ttf", weight: "400" },
    { path: "../../public/fonts/display/HostGrotesk_500Medium.ttf", weight: "500" },
    { path: "../../public/fonts/display/HostGrotesk_700Bold.ttf", weight: "700" },
  ],
  display: "swap",
  variable: "--font-display",
});
