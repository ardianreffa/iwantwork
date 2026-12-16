import { ImageResponse } from "next/og";

import { displayFonts, IconPicture } from "@/lib/og/brand-image";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default async function Icon() {
  return new ImageResponse(<IconPicture size={64} />, { ...size, fonts: await displayFonts() });
}
