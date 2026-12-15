import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  // Pages moved to English paths; old links (bookmarks, shared links) still work.
  async redirects() {
    return [
      { source: "/buat", destination: "/story", permanent: true },
      { source: "/cv", destination: "/edit", permanent: true },
      { source: "/desain", destination: "/design", permanent: true },
      { source: "/lowongan", destination: "/jobs", permanent: true },
      { source: "/lowongan/:path*", destination: "/jobs/:path*", permanent: true },
    ];
  },
  // Next 16.3 + Vercel's adapter skips next-server.js.nft.json when standalone
  // is on; Vercel ignores standalone anyway. Keep it for Docker / self-host.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  turbopack: {
    root: process.cwd(),
  },
  experimental: {
    turbopackMinify: false,
  },
};

export default nextConfig;
