// The weakest answer is chosen by code from the per-answer scores (average of structure, relevance,
// clarity), never from the AI's own pick. Run: npm run test:interview-weakest
import { answerScores, greetingOf, reportCards, type Turn, weakestAnswer } from "@/lib/interview-store";

let fails = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${msg}`);
};
const card = (q: string, s: number, r: number, c: number, weak: string[] = []) =>
  `report = InterviewReportCard(${JSON.stringify(q)}, ${s}, ${r}, ${c}, ["A strong line."], ${JSON.stringify(weak)}, "Better [result].")`;
const turn = (program: string, question: string, answer: string, extra: Partial<Turn> = {}): Turn => ({ program, meta: null, question, kind: "behavioral", answer, ...extra });

// Three turns with different scores. The feedback on an answer comes with the NEXT turn's screen.
const turns: Turn[] = [
  turn('root = Col([InterviewTransition("Let us start."), InterviewQuestionCard("Q1 motivation?", "motivation", 90, "", "cv")])', "Q1 motivation?", "A1 I like this job because it is near my home."),
  turn(`root = Col([report, t, q])\n${card("Q1 motivation?", 35, 45, 40, ["I like this job."])}\nq = InterviewQuestionCard("Q2 customer?", "behavioral", 90, "", "cv")`, "Q2 customer?", "A2 A customer was upset, I listened and solved it in one day."),
  turn(`root = Col([report, t, q])\n${card("Q2 customer?", 90, 85, 95)}\nq = InterviewQuestionCard("Q3 team?", "behavioral", 90, "", "cv")`, "Q3 team?", "A3 We shared the work."),
  turn(`root = Col([report, t])\n${card("Q3 team?", 70, 65, 75, ["We shared the work."])}\nt = InterviewTransition("Thank you.", true)`, "", ""),
];
const sc = answerScores(turns);
check(sc.length === 3 && sc.map((x) => Math.round(x.average)).join() === "40,90,70", `averages per answered turn: ${sc.map((x) => x.average.toFixed(0))}`);
const w = weakestAnswer(turns)!;
check(w.turn === 0 && w.question === "Q1 motivation?" && /near my home/.test(w.answer), `weakest = turn 1 (lowest average ${w.average.toFixed(0)}): ${w.question} / ${w.answer.slice(0, 30)}…`);
check(w.weakSentences[0] === "I like this job." && w.structure === 35 && w.relevance === 45 && w.clarity === 40, "its own scores and weak sentences, not those of another turn");
// the highest-scoring turn is never the weakest, whatever the AI claims
check(weakestAnswer(turns)!.question !== "Q2 customer?", "turn 2 (the highest) is not picked");
// an answer without a report card (the last one, interview ended) is not scored
const ended = turns.slice(0, 3);
const e = answerScores(ended);
check(e.length === 2 && e.every((x) => x.turn < 2) && weakestAnswer(ended)!.turn === 0, "last answer with no feedback yet is left out");
// a "practise again" turn holds feedback on its own answer: it neither scores nor steals the feedback of the turn before it
const withRetry = [...turns, turn(`root = Col([report])\n${card("Q1 motivation?", 5, 5, 5)}`, "Q1 motivation?", "retry answer", { retry: true })];
check(weakestAnswer(withRetry)!.turn === 0 && answerScores(withRetry).length === 3, "retry turns are ignored");
check(weakestAnswer([turn("root = Col([])", "Q?", "a")]) === null, "nothing scored → null (the AI's pick is shown then)");
// tie → the first
const tie = [turn("x", "A?", "a1"), turn(card("A?", 50, 50, 50) + "\nq=1", "B?", "a2"), turn(card("B?", 50, 50, 50), "", "")];
check(weakestAnswer(tie)!.turn === 0, "a tie → the earlier answer");
check(reportCards(`x = InterviewReportCard("Why \\"you\\"?", 1, 2, 3, ["a", "b"], ["c, d"], "z")`)[0]?.question === 'Why "you"?', "quotes inside strings are read");
check(greetingOf("id-male", "id", 5) === "Halo, saya Agus, manajer perekrutan. Ini latihan wawancara 5 menit." && greetingOf("en-male", "en", 10).startsWith("Hi, I'm Mike, a hiring manager."), "fixed greetings");
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
