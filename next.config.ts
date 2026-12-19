import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import type { NextConfig } from "next";

// Saved AI screens are tied to the component library they were written for: a hash of the generated
// library spec is part of every cache entry, so a changed library drops the old copies (use-ai-screen.ts).
const specVersion = (() => {
  try {
    return createHash("md5").update(readFileSync("src/generated/spec.json")).digest("hex").slice(0, 10);
  } catch {
    return "nospec";
  }
})();

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_AI_CACHE_VERSION: specVersion },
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
