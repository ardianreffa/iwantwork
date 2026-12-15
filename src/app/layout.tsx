import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";

import { DISPLAY_CHOICE } from "@/lib/display-font";

import { displayFontVars } from "./display-fonts";
import "./globals.css";
import "./app.css";

export const metadata: Metadata = {
  title: "iwantwork",
  description: "Partner AI untuk pencari kerja di Asia Tenggara",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} ${displayFontVars}`}
      style={{ ["--font-display" as string]: `var(--font-display-${DISPLAY_CHOICE})` }}>
      <body>
        {/* Laptop only: on small screens only this message shows (see app.css). */}
        <div className="mobile-block">
          <h1>Buka di laptop</h1>
          <p>iwantwork dirancang untuk layar laptop.</p>
          <p style={{ marginTop: 16 }}>
            <strong>Open on a laptop.</strong> iwantwork is designed for laptop screens.
          </p>
        </div>
        <div className="app-root">{children}</div>
      </body>
    </html>
  );
}
