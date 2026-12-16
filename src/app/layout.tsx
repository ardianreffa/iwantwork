import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";

import { displayFont } from "./display-fonts";
import "./globals.css";
import "./app.css";

const description = "iwantwork: your AI job-hunting partner for Southeast Asia. Every answer is a screen, not a chat.";

export const metadata: Metadata = {
  // absolute links for the preview image; on Vercel the production address
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://iwantwork.vercel.app"),
  title: { default: "iwantwork: your CV, then your job", template: "%s · iwantwork" },
  description,
  applicationName: "iwantwork",
  openGraph: { type: "website", siteName: "iwantwork", title: "iwantwork: your CV, then your job", description, url: "/", locale: "en_US" },
  twitter: { card: "summary_large_image", title: "iwantwork: your CV, then your job", description },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} ${displayFont.variable}`}>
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
