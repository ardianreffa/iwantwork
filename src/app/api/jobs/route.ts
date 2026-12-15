/**
 * Job search for the search page. The browser sends only keywords, country and location —
 * never name, email or phone. The search itself lives in src/lib/job-search-server.ts.
 */
import { NextResponse } from "next/server";

import { cleanSearch, searchJobs } from "@/lib/job-search-server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const input = cleanSearch((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (!input) return NextResponse.json({ error: { message: "keywords wajib diisi" } }, { status: 400 });
  return NextResponse.json(await searchJobs(input, "page"));
}
