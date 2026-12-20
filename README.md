# iwantwork

**▶ Try it live:** https://iwantwork.vercel.app · **🎥 Demo video:** https://youtu.be/xLT-_4Z4sZQ · **𝕏 Post:** https://x.com/ardianreffa/status/2134612040480158019

**An AI job-seeker partner for Southeast Asia, where every answer is a screen, not a chat bubble.**

Built for the OpenUI buildathon *Burn The Chat* (Application track). English and Bahasa Indonesia.

## The problem

Millions of first-time and early-career job seekers in Southeast Asia apply with no CV, or with
a CV that hides what they can do. Career advice tools are chat boxes that hand back long text,
invent achievements, and forget the user between visits. Job boards show hundreds of posts with
no sense of which ones fit.

iwantwork turns the whole path into one flow:

1. **Story**: tell your story in your own words (typed or dictated).
2. **Edit**: get a CV built only from what you said, with `[blanks]` where facts are missing.
3. **Design**: pick an ATS-safe template and download a PDF.
4. **Jobs**: search real vacancies (JSearch, Jooble) and see how well each one fits your CV.
5. **Interview**: practise a timed mock interview for a real vacancy, with a spoken interviewer.

## What OpenUI does here

The AI does not answer in text. It writes **OpenUI Lang**, and the browser renders it while it
streams, using a component library made for job seeking.

- **Component library** (`src/lib/library.ts`, `src/components/genui/`): 41 custom components
  on top of the OpenUI base library, for example `JobMatchCard`, `SkillRadar`, `GapList`,
  `CvDraft`, `RewriteOption`, `ApplicationPack`, `InterviewQuestionCard`,
  `InterviewReportCard`, `CvCheck`, `MissingInfoForm`, `TopMatches`, `PrepBrief`, `NextSteps`
  and `HonestNote`.
- **Action chains**: buttons inside an AI screen (`NextSteps`, "Practice this", "Use this
  sentence") open the next AI screen, so a session is a chain of screens rather than a thread
  of messages.
- **Ask iwantwork**: a panel on every page. It knows which page you are on and can call one real
  tool, `searchJobs`.
- **Today**: "What should I do today?" builds a different overview for each situation (no CV
  yet, CV but no saved jobs, saved jobs, interview practice done).
- **Proactive AI**: each step opens with a screen the user did not have to ask for: the missing
  facts for the CV as a form, a CV check, template advice, the top matches among the found
  jobs, and a prep brief before an interview. Counts and data come from code; the AI writes the
  labels and advice.
- **Mock interview**: every turn is an AI screen (feedback on the last answer + the next
  question), ending with a report card and CV suggestions.
- **"How this screen was built"**: every AI screen can show the model and provider, the tools it
  called, the models that refused, whether it came from the browser's cache, and the time taken.

## Honesty guards

- The AI may only use facts from the user's own data and the vacancy. Missing facts become
  `[blanks]` in the user's language, never invented numbers.
- An honesty check (`src/lib/honesty.ts`) highlights words and numbers in AI sentences that the
  user never wrote ("Not in your data. Is this true?").
- AI text never enters the CV until the user presses **Use**.
- Match scores and counts are computed in code, not guessed by the model. Missing salaries and
  locations are shown as "not stated".
- Interviewers are illustrated, clearly labelled as fictional AI interviewers.
- Next steps that need a CV are removed in code when the user has none (`src/lib/next-steps.ts`).

## Privacy

See the in-app page `/privacy` for the full text. In short:

- All user data lives only in the browser (localStorage). There is no database and no account.
  Users can download a backup file or delete everything.
- Before anything is sent to the AI, name, phone, email and address are replaced in the browser
  by tokens (`[NAMA]`, `[HP]`, `[EMAIL]`, `[ALAMAT]`) and put back afterwards.
- AI runs on Nebius Token Factory with Zero Data Retention; OpenUI Gateway is the backup.
- Job APIs receive only keywords, country and location. ElevenLabs receives only the
  interviewer's text. Chrome dictation sends audio to Google (optional; typing always works).
  The camera is a mirror only: nothing is recorded or uploaded.
- Server logs contain counts only, no user text.

## Abuse protection

`src/lib/guard.ts` protects `/api/ai`, `/api/jobs` and `/api/tts` without a database:

- requests must come from the app's own pages (Origin / `Sec-Fetch-Site`),
- body size caps (AI 300 KB, jobs and voice 4 KB),
- per-visitor (IP) limits per minute and per day, plus a daily cap per server instance, kept in
  memory. Defaults: AI 15/min and 200/day, jobs 10/min and 60/day, voice 30/min and 300/day.
  They can be changed with the `LIMIT_*` variables below.

When a limit is reached the user sees a friendly EN/ID message, and the interviewer falls back
to the browser's own voice.

## Run it locally

Requirements: Node.js 24 or newer, npm.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

`npm run dev` first runs `npm run generate`, which writes `src/generated/spec.json` from the
component library. Production: `npm run build && npm start`.

Without any keys the app still opens; AI screens, job search and the ElevenLabs voice need their
keys. `AI_MOCK=ok` (in `.env.local` or on the command line) answers AI requests with saved
fixtures for testing without spending quota.

### Environment variables

Names only; values go in `.env.local` (never committed) or in your host's settings.

| Variable | Needed | What it is |
| --- | --- | --- |
| `NEBIUS_API_KEY` | yes (or `THESYS_API_KEY`) | Nebius Token Factory key |
| `THESYS_API_KEY` | recommended | OpenUI Gateway key (backup AI) |
| `AI_PRIMARY` | optional | `nebius` or `openui`: which provider is tried first (default `openui`) |
| `AI_PROVIDER` | optional | `openui` (default) or `nebius` for Nebius only |
| `OPENUI_MODEL` | optional | first OpenUI model (default `google/gemini-3.6-flash-free`) |
| `OPENUI_FALLBACK_MODELS` | optional | comma-separated OpenUI models to try next |
| `NEBIUS_MODEL` | optional | default `deepseek-ai/DeepSeek-V4.1-Flash-1017` |
| `NEBIUS_BASE_URL` | optional | default `https://api.tokenfactory.nebius.com/v1` |
| `NEBIUS_REASONING` | optional | `default` turns the model's reasoning back on |
| `RAPIDAPI_KEY` | for job search | JSearch on RapidAPI |
| `JOOBLE_API_KEY` | for job search | Jooble |
| `ELEVENLABS_API_KEY` | optional | interviewer voice (Text to Speech permission is enough) |
| `ELEVENLABS_MODEL` | optional | default `eleven_v4_turbo` |
| `ELEVENLABS_SESSION_CHARS`, `ELEVENLABS_DAILY_CHARS` | optional | voice character limits (default 2,500 per session, 20,000 per day) |
| `LIMIT_AI_MINUTE`, `LIMIT_AI_DAY`, `LIMIT_AI_ALL_DAY` | optional | AI request limits |
| `LIMIT_JOBS_MINUTE`, `LIMIT_JOBS_DAY`, `LIMIT_JOBS_ALL_DAY` | optional | job search limits |
| `LIMIT_TTS_MINUTE`, `LIMIT_TTS_DAY`, `LIMIT_TTS_ALL_DAY` | optional | voice request limits |
| `AI_MOCK` | testing only | `ok`, `fallback` or `quota`: fake AI answers |

### Tests

Browser tests live in `scripts/` (Puppeteer against a running app, `BASE_URL` defaults to
`http://localhost:3000`), for example `node scripts/test-proactive.mjs`,
`node scripts/test-quota.mjs`, `node scripts/test-today.mjs`, `node scripts/test-lang.mjs`,
`npm run test:pdf`. Run them with `AI_MOCK=ok` to avoid real AI calls.

## Supported browsers

Best on a laptop with Google Chrome or Microsoft Edge. Voice dictation (the interview's "Speak" option) has two choices: the browser's own dictation (free, Chrome and Edge only, it uses Google's speech service) and ElevenLabs dictation (any browser, recordings of up to 60 seconds sent to ElevenLabs Scribe through our server, not stored). In Brave, Firefox and Safari ElevenLabs dictation is the default. Everything else (CV, design editor, PDF, job search, the spoken interviewer) runs in any modern browser.

## Honest limitations

- Laptop only: small screens show a "please open on a laptop" message.
- Data lives in one browser. Clearing browser data deletes it unless the user downloaded a backup.
- AI screens can be wrong or slow; free models have a shared daily allowance. When every model
  refuses, the app says so and keeps working without AI where it can.
- Job results depend on JSearch and Jooble coverage and their daily quotas; some posts lack
  salary or location.
- Request limits are kept in server memory, so they reset when an instance restarts and two
  instances count separately. They stop casual abuse, not a determined attacker.
- Match scores are keyword-based estimates, not a hiring prediction. Interview scores are an AI
  opinion.
- Browser dictation works in Chrome and Edge and sends audio to Google; ElevenLabs dictation sends the
  recording to ElevenLabs and counts against the session's AI budget.

## Next

- Word-style direct text editing: click, select and restyle text right on the page (today a click
  on the page picks what the toolbar formats: the name, the section headings or the body text).

## Fonts and licences

All bundled fonts use the SIL Open Font License 1.1:

- **Host Grotesk** (logo and headings, web and PDF): `public/fonts/display/OFL-host-grotesk.txt`
- **Noto Sans / Noto Sans Thai / Noto Serif** (PDF text): `public/fonts/OFL.txt`
- **Arimo, Carlito, Tinos** (ATS-safe PDF templates): `public/fonts/ats/`
- **Geist Sans / Geist Mono** (interface text), from the `geist` npm package

The code is released under the [MIT License](LICENSE), © 2026 Ardian Reffa Ramadhan. The fonts keep their own OFL licences above.

## Credits

- [OpenUI](https://www.openui.com) and OpenUI Gateway by Thesys: generative UI language,
  renderer and model gateway
- [Nebius Token Factory](https://nebius.com): AI inference
- [JSearch](https://rapidapi.com) on RapidAPI and [Jooble](https://jooble.org): job vacancies
- [ElevenLabs](https://elevenlabs.io): interviewer voices
- Built with Next.js, React, the Vercel AI SDK, zustand and zod

See [AGENTS.md](AGENTS.md) for notes for coding agents working on this project.
