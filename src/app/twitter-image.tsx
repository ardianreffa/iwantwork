import { ImageResponse } from "next/og";

import { displayFonts, SharePicture } from "@/lib/og/brand-image";

export const alt = "iwantwork: Your CV, then your job. Every answer is a screen, not a chat.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(<SharePicture />, { ...size, fonts: await displayFonts() });
}
