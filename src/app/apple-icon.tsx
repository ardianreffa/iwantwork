import { ImageResponse } from "next/og";

import { displayFonts, IconPicture } from "@/lib/og/brand-image";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  return new ImageResponse(<IconPicture size={180} />, { ...size, fonts: await displayFonts() });
}
