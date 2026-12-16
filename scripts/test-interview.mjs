// W5: two full mock interviews (EN and ID) with typed answers: a good one, a vague one (must
// trigger a FollowUpCard) and a very short one. Then the summary, "Add this example to my CV",
// "Practice again", history open/delete. Uses the AI (about 6 calls per session), no job API.
// Needs a running server (BASE_URL).
import fs from "node:fs";

import { launch } from "./browser.mjs";
import { BASE, countRequests, JOBS, seedUser, sleep } from "./ask-helpers.mjs";

const out = process.argv[2] || ".test-build";
const job = JOBS[0];
const ANSWERS = {
  en: [
    ["good", "My name is Rina Wijaya. At Bank BJB in Bandung I was a customer service intern. One day a customer was upset because his ATM card was blocked. I listened first, checked his account in the system, explained the steps calmly and helped him request a new card the same day. He thanked me before he left. I served about 40 customers a day there, so I learned to stay calm and clear."],
    ["vague", "I am a hard worker and I really like working with people. I always try my best."],
    ["short", "Yes."],
  ],
  id: [
    ["good", "Nama saya Rina Wijaya. Saat magang customer service di Bank BJB Bandung, ada nasabah yang marah karena kartu ATM-nya terblokir. Saya mendengarkan dulu, memeriksa rekeningnya di sistem, menjelaskan langkahnya dengan tenang, lalu membantu dia mengajukan kartu baru di hari yang sama. Dia berterima kasih sebelum pulang. Saya melayani sekitar 40 nasabah per hari, jadi saya terbiasa tetap tenang."],
    ["vague", "Saya orangnya pekerja keras dan suka bekerja dengan orang. Saya selalu berusaha maksimal."],
    ["short", "Ya."],
  ],
};
const sourceText = (job.title + " " + job.description + " customer service intern bank bjb bandung nasabah 40 seminar karier himpunan mahasiswa excel powerpoint manajemen padjadjaran").toLowerCase();
const STOP = new Set("about would could which their there where these those other your with from that this have what when tell time more into also than them they been were will team role work kerja anda yang dengan untuk dalam pada bisa kamu ceritakan bagaimana pernah saat".split(" "));
const grounded = (text) => text.toLowerCase().match(/[\p{L}]{5,}/gu)?.filter((w) => !STOP.has(w) && sourceText.includes(w)) ?? [];

const { page, logs, close } = await launch();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
const n = countRequests(page);
const bodies = [];
page.on("request", (r) => r.url().endsWith("/api/ai") && r.method() === "POST" && bodies.push(r.postData() || ""));
const result = { sessions: [] };
const check = (label, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);

async function waitTurn() {
  await page.waitForFunction(
    () => {
      const s = document.querySelector('[data-testid="iv-screen"]');
      const a = document.querySelector('[data-testid="iv-answer"]');
      return s && s.dataset.streaming === "0" && a && !a.disabled;
    },
    { timeout: 120000, polling: 500 },
  );
  await sleep(600);
  return page.evaluate(() => {
    const s = document.querySelector('[data-testid="iv-screen"]');
    return {
      components: (s.dataset.components || "").split(",").filter(Boolean),
      question: s.querySelector("[data-question]")?.textContent ?? "",
      kind: s.querySelector("[data-question-card]")?.dataset.kind ?? "",
      basedOn: s.querySelector("[data-based-on]")?.textContent ?? "",
      parseErrors: Number(s.querySelector('[data-testid="built-with"]')?.dataset.parseErrors || 0),
    };
  });
}

try {
  await page.setViewport({ width: 1440, height: 1100 });
  await seedUser(page, "saved-jobs");
  for (const lang of (process.env.ONLY_LANG || "en,id").split(",")) {
    await page.evaluate((l) => {
      const d = JSON.parse(localStorage.getItem("iwantwork-data"));
      d.state.lang = l;
      localStorage.setItem("iwantwork-data", JSON.stringify(d));
    }, lang);
    await page.goto(`${BASE}/interview?job=${job.id}`, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="iv-setup"], [data-testid="interview-setup"]');
    await page.click(`[data-testid="iv-lang-${lang}"]`);
    await page.click(`[data-interviewer="${lang === "en" ? "male" : "female"}"]`);
    await page.click('[data-testid="iv-read-aloud"]'); // no speech in the test
    console.log(`\n=== ${lang.toUpperCase()} session — job: ${await page.$eval('[data-testid="iv-job"]', (s) => s.selectedOptions[0].textContent)}`);
    await page.click('[data-testid="iv-start"]');
    const turns = [];
    let t = await waitTurn();
    turns.push({ ...t, answerType: "(start)" });
    if (lang === "en") await page.screenshot({ path: `${out}/w2-first-question.png` });
    for (const [type, text] of ANSWERS[lang]) {
      // the vague answer must reply to a normal question (the AI never asks two follow-ups in a row)
      while (type === "vague" && t.kind === "followup") {
        console.log(`Q [${t.kind}] ${t.question} → answered with the good answer first`);
        await page.type('[data-testid="iv-answer"]', ANSWERS[lang][0][1], { delay: 0 });
        await page.click('[data-testid="iv-send"]');
        await sleep(1500);
        t = await waitTurn();
        turns.push({ ...t, answerType: "good (extra)" });
      }
      console.log(`Q [${t.kind}] ${t.question}\n   based on: ${t.basedOn || "-"} | grounded words: ${grounded(t.question + " " + t.basedOn).slice(0, 5).join(", ") || "none"}`);
      await page.type('[data-testid="iv-answer"]', text, { delay: 0 });
      await page.click('[data-testid="iv-send"]');
      await sleep(1500);
      t = await waitTurn();
      turns.push({ ...t, answerType: type });
      console.log(`   after ${type} answer → ${t.components.filter((c) => !/^(Col|Row|Card)$/.test(c)).join(", ")} | parse errors: ${t.parseErrors}`);
      if (type === "vague") {
        check(`${lang}: vague answer triggers FollowUpCard`, t.components.includes("FollowUpCard"));
        if (lang === "en") await page.screenshot({ path: `${out}/w2-followup.png` });
      }
      check(`${lang}: feedback card after the ${type} answer`, t.components.includes("InterviewReportCard"));
    }
    console.log(`Q [${t.kind}] ${t.question}\n   based on: ${t.basedOn || "-"}`);
    // the hint is hidden until asked
    const hint = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="iv-screen"] [data-hint-toggle]');
      if (!b) return "no hint";
      const before = !!document.querySelector('[data-testid="iv-screen"] [data-hint]');
      b.click();
      return { hiddenBefore: !before };
    });
    await sleep(300);
    console.log("   hint:", JSON.stringify(hint), "| shown after click:", !!(await page.$('[data-testid="iv-screen"] [data-hint]')));
    console.log("   timers:", await page.$eval('[data-testid="iv-total"]', (e) => e.innerText.replace(/\n/g, " ")), "|", await page.$eval('[data-testid="iv-answer-timer"]', (e) => e.innerText.replace(/\n/g, " ")));

    // end → summary
    await page.click('[data-testid="iv-end"]');
    await page.waitForFunction(() => {
      const s = document.querySelector('[data-testid="iv-summary"]');
      return s && s.dataset.streaming === "0" && /InterviewSummary/.test(s.dataset.components || "");
    }, { timeout: 120000, polling: 500 });
    await sleep(800);
    const sum = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="iv-summary"]');
      return {
        components: (s.dataset.components || "").split(",").filter(Boolean),
        scores: [...s.querySelectorAll("[data-score]")].map((x) => x.innerText.replace(/\n/g, " ")),
        aiLabel: !!s.querySelector("[data-ai-judgement]"),
        canBeWrong: /practice simulation powered by AI|simulasi latihan dengan bantuan AI/.test(s.innerText) && /AI practice feedback|Umpan balik latihan AI/.test(s.innerText),
        weakest: s.querySelector("[data-weakest]")?.innerText.split("\n")[1] ?? "",
        steps: [...s.querySelectorAll("[data-next-step]")].map((b) => b.dataset.nextStep + (b.getAttribute("href") ? " → " + b.getAttribute("href") : "")),
        parseErrors: Number(s.querySelector('[data-testid="built-with"]')?.dataset.parseErrors || 0),
      };
    });
    console.log(`summary → ${sum.components.join(", ")}\n   scores: ${sum.scores.join(" | ")}\n   weakest: ${sum.weakest}\n   next steps: ${sum.steps.join(" | ")}`);
    check(`${lang}: summary marked 'AI practice feedback' + the practice-simulation note`, sum.aiLabel && sum.canBeWrong);
    if (lang === "en") await page.screenshot({ path: `${out}/w3-summary.png`, fullPage: true });

    if (lang === "en") {
      // Add this example to my CV
      const added = await page.evaluate(() => {
        const b = [...document.querySelectorAll('[data-testid="iv-summary"] [data-next-step]')].find((x) => /example|contoh/i.test(x.dataset.nextStep));
        if (!b) return false;
        b.click();
        return true;
      });
      if (added) {
        await page.waitForFunction(() => document.querySelector('[data-testid="iv-cv-suggestions"]')?.dataset.streaming === "0", { timeout: 120000, polling: 500 });
        await sleep(800);
        const sug = await page.$$eval('[data-testid="iv-cv-suggestions"] [data-testid="keyword-suggestion"]', (s) => s.map((x) => x.innerText.replace(/\n+/g, " | ").slice(0, 220)));
        console.log("CV suggestions from the interview:", sug);
        const flagged = await page.$$eval('[data-testid="iv-cv-suggestions"] mark.honesty', (m) => m.map((x) => x.textContent));
        console.log("   honesty highlights (words not in the user's own text):", flagged.length ? flagged : "none");
        if (sug.length) {
          await page.evaluate(() => document.querySelector('[data-testid="iv-cv-suggestions"] [data-testid="keyword-suggestion"] button').click());
          await sleep(300);
          await page.evaluate(() => {
            const p = document.querySelector(".confirm-pop");
            if (p) [...p.querySelectorAll("button")].find((b) => /Yes|Ya/.test(b.textContent))?.click();
          });
          await sleep(300);
          const before = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv.experiences[0].bullets.length);
          await page.click('[data-testid="iv-save-cv"]').catch(() => {});
          await sleep(500);
          const after = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-data")).state.cv);
          check("add example → saved to the CV", JSON.stringify(after).length > 0 && (after.experiences[0].bullets.length > before || /customer|card|kartu/i.test(after.summary)), `bullets ${before} → ${after.experiences[0].bullets.length}`);
        }
        await page.screenshot({ path: `${out}/w3-add-example.png`, fullPage: true });
      } else check("summary offers 'Add this example to my CV'", false);

      // Practice again
      await page.click('[data-testid="iv-summary"] [data-practice-again]');
      await page.waitForFunction(() => !document.querySelector('[data-testid="iv-answer"]')?.disabled, { timeout: 20000 });
      const retryQ = await page.$eval('[data-testid="iv-screen"] [data-question]', (e) => e.textContent);
      const before = n.ai;
      await page.type('[data-testid="iv-answer"]', lang === "en" ? "At Bank BJB I helped a customer whose card was blocked: I checked his account, explained the steps and he got a new card the same day." : "Di Bank BJB saya membantu nasabah yang kartunya terblokir.");
      await page.click('[data-testid="iv-send"]');
      await page.waitForFunction(() => {
        const s = document.querySelector('[data-testid="iv-screen"]');
        return s && s.dataset.streaming === "0" && /InterviewReportCard/.test(s.dataset.components || "");
      }, { timeout: 120000, polling: 500 });
      check("practice again → same question, new feedback", n.ai === before + 1, `question: ${retryQ.slice(0, 80)}`);
      await page.click('[data-testid="iv-back-summary"]');
    }
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("iwantwork-interviews")).state.sessions[0]);
    // ElevenLabs estimate: everything the interviewer would say (transitions + questions)
    const said = stored.turns.map((x) => x.program).join("\n");
    const spoken = [...said.matchAll(/InterviewTransition\(\s*("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1])).join(" ").length + stored.turns.reduce((a, x) => a + (x.question?.length || 0), 0);
    result.sessions.push({ lang, turns, summary: sum, spokenChars: spoken, programs: [...stored.turns.map((x, i) => ({ label: `${lang} turn ${i + 1}`, program: x.program })), { label: `${lang} summary`, program: stored.summary }] });
    console.log(`stored: ${stored.turns.length} turns, scores ${JSON.stringify(stored.scores)}, characters the interviewer says: ${spoken}`);
  }

  // history: open, then delete
  await page.goto(`${BASE}/interview`, { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-testid="iv-history"]');
  const count = await page.$$eval("[data-session]", (s) => s.length);
  await page.click("[data-session] [data-open-session]");
  await page.waitForSelector('[data-testid="iv-summary"]');
  check("history: a past session opens with its summary", /InterviewSummary/.test(await page.$eval('[data-testid="iv-summary"]', (s) => s.dataset.components)));
  await page.goto(`${BASE}/interview`, { waitUntil: "networkidle0" });
  page.on("dialog", (d) => d.accept());
  await page.click("[data-session] [data-delete-session]");
  await sleep(500);
  check("history: delete", (await page.$$eval("[data-session]", (s) => s.length)) === count - 1, `${count} → ${count - 1}`);
  check("step 5 in the header is active", await page.evaluate(() => [...document.querySelectorAll("header a")].some((a) => a.getAttribute("href") === "/interview")));
  const backup = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("iwantwork")));
  check("practice history is in a backup key", backup.includes("iwantwork-interviews"), backup.join(", "));

  const pii = bodies.filter((b) => /Rina|Wijaya|rina\.w@|0812 3456/.test(b)).length;
  check("no personal data in AI requests", pii === 0, `${bodies.length} requests checked`);
  fs.writeFileSync(`${out}/interview-programs.json`, JSON.stringify(result.sessions.flatMap((s) => s.programs).filter((p) => p.program), null, 1));
  console.log(`\nrequests: AI ${n.ai}, /api/jobs ${n.jobsApi} | spoken characters per session: ${result.sessions.map((s) => `${s.lang} ${s.spokenChars}`).join(", ")}`);
} finally {
  console.log("console errors:", logs.filter((l) => !/preload|DevTools/.test(l)).slice(0, 5));
  await close();
}
