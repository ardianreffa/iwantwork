/**
 * The app's AI endpoint. Stateless: nothing is stored on the server.
 * The browser sends anonymised text; the prompt for each task is fixed in src/lib/ai-tasks.ts.
 * Task "ask" may use one real tool: searchJobs (the same cached search as the jobs page).
 */
import { tool } from "ai";
import { z } from "zod";

import { mockFor, mockMode } from "@/lib/ai-mock";
import { getAICandidates } from "@/lib/ai-provider";
import { guard } from "@/lib/guard";
import { buildPrompt, maxTokensFor, parseTaskInput } from "@/lib/ai-tasks";
import { cleanSearch, searchJobs } from "@/lib/job-search-server";
import { streamOpenUI } from "@/lib/stream-openui";

export const runtime = "nodejs";
/** Vercel function time limit in seconds. AI screens (including every mock interview turn) stream for a while; 300 s is the Vercel Hobby maximum with Fluid compute. */
export const maxDuration = 300;

/** AI requests since the server started (logged for the test report). */
const calls = { total: 0, ask: 0 };

const tools = {
  searchJobs: tool({
    description:
      "Search real job vacancies (JSearch / Jooble). Use only when the user asks to find or search jobs. keywords: 1-3 short job titles or skills (e.g. 'admin', 'customer service'); country: 'id' (Indonesia) or 'us'; location: a city, or empty.",
    inputSchema: z.object({
      keywords: z.array(z.string()).min(1).max(3),
      country: z.enum(["id", "us"]).default("id"),
      location: z.string().default(""),
    }),
    execute: async (input) => {
      const search = cleanSearch(input as Record<string, unknown>);
      if (!search) return { jobs: [], notices: ["no keywords"] };
      const result = await searchJobs(search, "ai");
      const jobs = result.jobs.slice(0, 8);
      return {
        // For the model: short facts only. Missing salary is written as "not stated".
        jobs: jobs.map((j) => ({
          id: j.id,
          title: j.title,
          company: j.company || "not stated",
          location: j.location || "not stated",
          salary: j.salary || "not stated",
          source: j.platform,
          posted: j.postedAt ? j.postedAt.slice(0, 10) : "not stated",
          snippet: j.description.slice(0, 280),
        })),
        notices: result.notices.map((n) => `${n.source}: ${n.kind}`),
        // Full records for the browser (stripped from the model's view by stream-openui).
        forBrowser: jobs.map((j) => ({ ...j, description: j.description.slice(0, 3000) })),
      };
    },
    // The model sees everything except the browser copy.
    toModelOutput: ({ output }) => ({ type: "json", value: { jobs: output.jobs, notices: output.notices } }),
  }),
};

export async function POST(req: Request) {
  const g = await guard(req, "ai");
  if ("refuse" in g) return g.refuse;
  const input = parseTaskInput(safeJson(g.body));
  if (typeof input === "string") return Response.json({ error: { message: input } }, { status: 400 });

  try {
    calls.total++;
    if (input.task === "ask") calls.ask++;
    const mock = mockMode();
    console.log(`[ai] ${input.task}${input.task === "ask" ? ` (${input.page})` : ""}${mock ? ` [MOCK ${mock}]` : ""} — AI calls so far: ${JSON.stringify(calls)}`);
    return streamOpenUI(getAICandidates(), buildPrompt(input), req.signal, input.task === "ask" ? tools : undefined, mock ? mockFor(input) : undefined, maxTokensFor(input.task));
  } catch (error) {
    return Response.json({ error: { message: (error as Error).message } }, { status: 500 });
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
