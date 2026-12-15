/**
 * Job search for the search page. The browser sends only keywords, country and location —
 * never name, email or phone. The search itself lives in src/lib/job-search-server.ts.
 */
import { NextResponse } from "next/server";

import { guard } from "@/lib/guard";
import { cleanSearch, searchJobs } from "@/lib/job-search-server";

export const runtime = "nodejs";
/** Vercel function time limit in seconds. Two job APIs are asked in turn. */
export const maxDuration = 60;

export async function POST(req: Request) {
  const g = await guard(req, "jobs");
  if ("refuse" in g) return g.refuse;
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(g.body) as Record<string, unknown>;
  } catch {
    /* empty or broken body: cleanSearch refuses it */
  }
  const input = cleanSearch(raw);
  if (!input) return NextResponse.json({ error: { message: "keywords wajib diisi" } }, { status: 400 });
  return NextResponse.json(await searchJobs(input, "page"));
}
