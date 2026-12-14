"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";

/** OpenUI screens in the iwantwork style: Geist, near-black ink, one electric-blue accent. */
const LIGHT = {
  intelligentFont: "var(--font-sans)",
  intelligentMono: "var(--font-mono)",
  intelligentInk: "#0a0a0b",
  intelligentMuted: "#5d6068",
  intelligentFaint: "#8b8f98",
  intelligentBorder: "#e8e9ec",
  intelligentBorderStrong: "#dcdee3",
  intelligentSurface: "#ffffff",
  intelligentCanvas: "#ffffff",
  intelligentInfo: "#298dff",
  intelligentInfoSoft: "#eaf3ff",
  intelligentFocus: "#298dff",
};

export function IwwTheme({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider mode="light" lightTheme={LIGHT}>
      {children}
    </ThemeProvider>
  );
}
