/**
 * Job search on the server: JSearch (RapidAPI) + Jooble. Keys stay here (.env.local).
 * The browser sends only keywords, country and location — never name, email or phone.
 * Identical searches are cached for 6 hours to save quota; JSearch asks for 1 page only.
 */
import { NextResponse } from "next/server";

import { type Job, type JobCountry, type JobSearchResult, mergeJobs, plain } from "@/lib/jobs";
import { redactContactPatterns } from "@/lib/pii";

export const runtime = "nodejs";

const TTL = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; result: JobSearchResult }>();
/** Calls made to each API since the server started (for the test report; never sent to the browser with keys). */
const usage = { jsearch: 0, jooble: 0 };

type Notice = JobSearchResult["notices"][number];
class SourceError extends Error {
  constructor(public kind: Notice["kind"]) {
    super(kind);
  }
}

const clean = (s: unknown, max: number) =>
  typeof s === "string" ? redactContactPatterns(s).replace(/\[[A-Z_]+\]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";

async function jsearch(query: string, country: JobCountry, signal: AbortSignal): Promise<Job[]> {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) throw new SourceError("not_configured");
  // RapidAPI removed /search; /search-v2 returns { data: { jobs, cursor } }. One page only.
  const url = new URL("https://jsearch.p.rapidapi.com/search-v2");
  url.searchParams.set("query", query);
  url.searchParams.set("country", country);
  usage.jsearch++;
  const res = await fetch(url, { headers: { "x-rapidapi-key": key, "x-rapidapi-host": "jsearch.p.rapidapi.com" }, signal });
  if (res.status === 429 || res.status === 403) throw new SourceError("quota");
  if (!res.ok) throw new SourceError("failed");
  const data = (await res.json()) as { data?: { jobs?: Record<string, unknown>[] } | Record<string, unknown>[] };
  const list = Array.isArray(data.data) ? data.data : (data.data?.jobs ?? []);
  return list.map((j): Job => {
    const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string) : "");
    const n = (k: string) => (typeof j[k] === "number" ? (j[k] as number) : null);
    const min = n("job_min_salary");
    const max = n("job_max_salary");
    const salary =
      min || max
        ? `${s("job_salary_currency") || ""} ${[min, max].filter(Boolean).map((v) => v!.toLocaleString("en-US")).join(" – ")}${
            s("job_salary_period") ? ` / ${s("job_salary_period").toLowerCase()}` : ""
          }`.trim()
        : s("job_salary_string") || s("job_salary") || "";
    const description = plain(s("job_description")).slice(0, 6000);
    return {
      id: `js-${s("job_id")}`,
      title: s("job_title"),
      company: s("employer_name"),
      location: s("job_location") || [s("job_city"), s("job_state"), s("job_country")].filter(Boolean).join(", "),
      postedAt: s("job_posted_at_datetime_utc"),
      platform: s("job_publisher") || "JSearch",
      sources: ["jsearch"],
      salary,
      description,
      link: s("job_apply_link") || s("job_google_link"),
      hasEmail: /[\w.+-]+@[\w-]+\.[\w.]+/.test(description) || !!s("job_apply_link"),
    };
  });
}

async function jooble(keywords: string, location: string, country: JobCountry, signal: AbortSignal): Promise<Job[]> {
  const key = process.env.JOOBLE_API_KEY;
  if (!key) throw new SourceError("not_configured");
  // This Jooble key works on jooble.org (USA). id.jooble.org needs a key registered for Indonesia.
  if (country !== "us") throw new SourceError("not_available");
  const host = "https://jooble.org";
  usage.jooble++;
  const res = await fetch(`${host}/api/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keywords, location, page: "1", ResultOnPage: "20" }),
    signal,
  });
  if (res.status === 429 || res.status === 403) throw new SourceError("quota");
  if (!res.ok) throw new SourceError("failed");
  const data = (await res.json()) as { jobs?: Record<string, unknown>[] };
  return (data.jobs ?? []).map((j): Job => {
    const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string) : typeof j[k] === "number" ? String(j[k]) : "");
    const description = plain(s("snippet"));
    return {
      id: `jb-${s("id")}`,
      title: plain(s("title")),
      company: s("company"),
      location: s("location"),
      postedAt: s("updated").slice(0, 10),
      platform: s("source") || "Jooble",
      sources: ["jooble"],
      salary: s("salary"),
      description,
      link: s("link"),
      hasEmail: true, // Jooble links to the original posting / its apply page
    };
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const keywords = (Array.isArray(body.keywords) ? body.keywords : [])
    .map((k) => clean(k, 40))
    .filter(Boolean)
    .slice(0, 3);
  const country: JobCountry = body.country === "us" ? "us" : "id";
  const location = clean(body.location, 60);
  if (!keywords.length) return NextResponse.json({ error: { message: "keywords wajib diisi" } }, { status: 400 });

  const cacheKey = JSON.stringify([keywords.map((k) => k.toLowerCase()), country, location.toLowerCase()]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ ...hit.result, cached: true });

  const q = keywords.join(" ");
  const where = location || (country === "id" ? "Indonesia" : "USA");
  const signal = AbortSignal.timeout(15000);
  const [a, b] = await Promise.allSettled([jsearch(`${q} jobs in ${where}`, country, signal), jooble(q, location, country, signal)]);
  const notices: Notice[] = [];
  const lists: Job[][] = [];
  for (const [source, r] of [
    ["jsearch", a],
    ["jooble", b],
  ] as const) {
    if (r.status === "fulfilled") lists.push(r.value);
    else notices.push({ source, kind: r.reason instanceof SourceError ? r.reason.kind : "failed" });
  }
  const result: JobSearchResult = { jobs: mergeJobs(lists).filter((j) => j.title && j.link), notices };
  // Only cache complete answers, so a temporary failure can be retried.
  if (!notices.some((n) => n.kind === "failed" || n.kind === "quota")) cache.set(cacheKey, { at: Date.now(), result });
  console.log(`[jobs] ${country} "${q}" -> ${result.jobs.length} jobs, notices=${JSON.stringify(notices)}, calls so far=${JSON.stringify(usage)}`);
  return NextResponse.json(result);
}
