// Checks the web app's code. Usage: node Tools/web_tests.mjs
// Learning check: node Tools/web_tests.mjs learning <seed>
// Handwriting check: node Tools/web_tests.mjs writing <untidiness 0 to 1> <seed>
import { readFileSync } from "node:fs";
import { couldBe, feedback, markOf, mostMissed, practiceTotals, progressOf, readAnswer, readingStats, targetMet, timeText, titleOf } from "../docs/core.js";
import { COPY_SETS, learn } from "../docs/learn.js";
import { mixedQuestions, parseTestFile, questionsFor } from "../docs/tests.js";
import { STYLES, seeded, writeNumber } from "./handwriting.mjs";
let failed = 0;
const check = (ok, name) => { console.log(ok ? "PASS" : "FAIL", name); if (!ok) failed++; };

if (process.argv[2] === "writing") {
  const [mess, seed] = process.argv.slice(3).map(Number), pen = seeded(seed), pick = seeded(seed + 1);
  for (const [name, gap, least, most] of [["apart", [4, 22], 0.88, 0.02], ["touching", [-14, 4], 0.85, 0.025]]) {
    let right = 0, misread = 0;
    for (let i = 0; i < 2000; i++) {
      const n = pick() < 0.25 ? Math.floor(pick() * 10) : 10 + Math.floor(pick() * 135), r = readAnswer(writeNumber(n, pen, { mess, gap }));
      if (r.sure) r.value === n ? right++ : misread++;
    }
    check(right / 2000 >= least && misread / 2000 <= most, `untidiness ${mess}, digits ${name}: ${(right / 20).toFixed(1)}% right, ${((2000 - right - misread) / 20).toFixed(1)}% ask parent, ${(misread / 20).toFixed(2)}% misread`);
  }
} else if (process.argv[2] === "learning") {
  // Made-up children who each write every digit in one odd way of their own. Learning from the copied numbers should help.
  const base = structuredClone(STYLES), random = seeded(Number(process.argv[3] ?? 1)), u = (a, b) => a + (b - a) * random(), sum = [0, 0, 0, 0];
  for (let child = 0; child < 4; child++) {
    for (let d = 0; d < 10; d++) {
      const style = base[d][Math.floor(random() * base[d].length)], lean = u(-0.4, 0.4), ax = u(-11, 11), ay = u(-11, 11), p = u(0, 6), q = u(0, 6);
      STYLES[d] = [style.map((s) => s.map(([x, y]) => [x + lean * (50 - y) + ax * Math.sin(y / 16 + p), y + ay * Math.sin(x / 11 + q)]))];
    }
    const write = (number) => ({ number, strokes: writeNumber(number, random, { mess: 0.4, gap: [-6, 16] }) });
    const { reader } = await learn(COPY_SETS.flat().map(write));
    for (let i = 0; i < 300; i++) {
      const s = write(i % 10 ? 10 + Math.floor(random() * 90) : 100 + Math.floor(random() * 45)), seen = new Map();
      [undefined, reader ?? undefined].forEach((version, k) => { const r = readAnswer(s.strokes, version, seen); if (r.sure) sum[2 * k + (r.value === s.number ? 0 : 1)]++; });
    }
  }
  const [right, misread, right2, misread2] = sum.map((v) => v / 12);
  check(right2 > right && misread2 <= misread, `standard ${right.toFixed(1)}% right, ${misread.toFixed(1)}% misread; adapted ${right2.toFixed(1)}% right, ${misread2.toFixed(1)}% misread`);
} else {
  const builtIn = parseTestFile(readFileSync(new URL("../docs/tests.json", import.meta.url), "utf8")), find = (id) => builtIn.find((t) => t.id === id);
  check(builtIn.length === 13, "built-in tests load");
  const numbers = (q) => q.text.match(/\d+/g).map(Number), all = Array.from({ length: 12 }, (_, i) => i + 1).join();
  let ok = true, ordered = true, plus = true;
  for (let i = 0; i < 1000; i++) {
    const q = questionsFor(find("times-table-7"), "random").map((x) => numbers(x)[1]), o = questionsFor(find("times-table-7"), "inOrder").map((x) => numbers(x)[1]);
    ok &&= q.length === 15 && [...new Set(q)].sort((a, b) => a - b).join() === all && q.every((v, n) => v !== q[n - 1]);
    ordered &&= o.join() === all;
    const p = questionsFor(find("plus-to-20"), "random");
    plus &&= p.length === 15 && new Set(p.map((x) => x.text)).size === 15 && p.every((x, n) => {
      const [a, b] = numbers(x), low = Math.min(a, b), high = Math.max(a, b);
      return a + b === x.answer && (n < 8 ? low >= 1 && low <= 9 && high >= 10 && high <= 20 : low >= 11 && high <= 19);
    });
  }
  check(ok, "times tables, random"); check(ordered, "times tables in order ask 1 to 12 once"); check(plus, "plus to 20 follows the worksheet");
  let single = true;
  for (let i = 0; i < 1000; i++) {
    const q = questionsFor(find("single-digit-adding"), "random");
    single &&= q.length === 10 && new Set(q.map((x) => x.text)).size === 10 && q.every((x, n) => {
      const [a, b] = numbers(x);
      return a >= 1 && a <= 9 && b >= 1 && b <= 9 && a + b === x.answer && (n < 6 ? x.answer <= 10 : x.answer > 10);
    });
  }
  check(single, "single digit adding starts easy");
  const file = (test, extra = {}) => JSON.stringify({ format: "maths-practice-tests", version: 1, tests: [{ id: "a", title: "A", ...test }], ...extra });
  const three = ["times-table-2", "plus-to-20", "single-digit-adding"].map(find);
  let mixed = true;
  for (let i = 0; i < 500; i++) {
    const q = mixedQuestions(three), times = q.filter((x) => x.text.includes("×")).length;
    const right = q.every((x) => { const [m, n] = numbers(x); return x.answer === (x.text.includes("×") ? m * n : m + n); });
    mixed &&= q.length === 15 && times === 5 && right && new Set(q.map((x) => x.text)).size === 15;
  }
  const many = mixedQuestions(builtIn), few = mixedQuestions(parseTestFile(file({ sections: [{ count: 3, items: [{ text: "1 + 1 =", answer: 2 }] }] })));
  check(mixed && many.length === 15 && few.length === 1, "mixed test shares questions evenly, without repeats");
  const both = { orders: ["inOrder", "random"] }, ordersOf = (...sections) => parseTestFile(file({ ...both, sections }))[0].orders.length;
  check(ordersOf({ count: 15, op: "×", left: [1, 12], right: [7, 7] }) === 2 && ordersOf({ count: 5, op: "+", left: [1, 9], right: [1, 9] }) === 1
    && ordersOf({ count: 5, op: "×", left: [2, 9], right: [2, 9] }) === 1 && builtIn.every((t) => (t.orders.length === 2) === t.id.startsWith("times-table-")), "only times tables offer a choice of order");
  const named = (testId, order, more) => titleOf({ testId, title: "T", order, ...more });
  check(named("times-table-7", "random") === "T, random order" && named("plus-to-20", "random") === "T" && named("x", "inOrder", { hasOrders: true }) === "T, in order", "only times tables name the order");
  const one = (s) => questionsFor(parseTestFile(file({ sections: [s] }))[0], "random");
  check(one({ count: 20, op: "-", left: [1, 20], right: [1, 20] }).every((q) => q.answer >= 0), "subtraction never goes below zero");
  check(one({ count: 12, op: "/", left: [1, 84], right: [7, 7] }).every((q) => numbers(q)[0] === q.answer * 7), "division always comes out whole");
  check(one({ count: 24, op: "+", left: [1, 9], right: [1, 9], answers: [0, 10] }).every((q) => q.answer <= 10), "answer limits are kept");
  check(one({ count: 2, items: [{ text: "half of 18 =", answer: 9 }, { text: "7² =", answer: 49 }] }).length === 2, "written-out questions work");
  check(one({ count: 5, items: [{ text: "1 + 1 =", answer: 2 }] }).length === 5, "a single question can repeat");
  const bad = ["hello", "null", "[]", '{"format":"other"}', file({}, { version: 2 }), file({}), file({ title: "" }), file({ id: "../x", sections: [{ count: 1, items: [{ text: "1", answer: 1 }] }] }),
    ...[{ count: 0, op: "+", left: [1, 2], right: [1, 2] }, { count: 25, op: "+", left: [1, 9], right: [1, 9] }, { count: 1, op: "constructor", left: [1, 2], right: [1, 2] },
      { count: 1, op: "+", left: [5, 1], right: [1, 2] }, { count: 1, op: "+", left: [0, 999], right: [0, 999] }, { count: 1, op: "-", left: [1, 2], right: [5, 9] },
      { count: 1, op: "-", left: [1, 9], right: [1, 9], eitherWay: true }, { count: 1, items: [{ text: "x", answer: 1.5 }] }, { count: 1, items: [] }, null].map((x) => file({ sections: [x] }))];
  const messages = bad.map((b) => { try { parseTestFile(b); return null; } catch (e) { return e.constructor === Error ? e.message : null; } });
  check(messages.every(Boolean), "every faulty file is refused with a plain message"); if (!messages.every(Boolean)) console.log(messages);
  check(readAnswer([]).blank && readAnswer([[[5, 5], [6, 6]]]).blank, "empty box and stray dot are blank");
  check(!readAnswer([Array.from({ length: 60 }, (_, i) => [(i * 37) % 70, (i * 53) % 60])]).sure, "scribble goes to parent");
  const four = readAnswer([[[0, 1], [2, 46], [41, 47]], [[38, 0], [49, 95]]]);
  check(four.value === 4 && four.sure, "a two-stroke 4 stays one digit");
  const ink = [[[0, 0], [0, 20]]], q = { text: "7 × 6 =", answer: 42 };
  const test = (seconds, { wrong = 0, unsure = 0, date = "2026-01-01T09:00:00Z", order = "random", targetSeconds = 60 } = {}) => ({ testId: "t", title: "T", order, targetSeconds, seconds, date, checked: true,
    answers: Array.from({ length: 15 }, (_, i) => ({ question: q, appRead: i < wrong ? 41 : 42, appWasSure: i < 15 - unsure, parentRead: null, strokes: ink })) });
  check(targetMet(test(60)) && !targetMet(test(60.01)) && !targetMet(test(30, { wrong: 1 })) && !targetMet(test(30, { targetSeconds: null })), "target needs everything right, in time, and to be set");
  const u = test(50, { unsure: 1 }); const before = targetMet(u); u.answers[14].parentRead = 42;
  check(!before && targetMet(u) && readingStats([u]).asked === 1, "target waits for the parent");
  const w = test(50, { wrong: 1 }); w.answers[0].parentRead = 42;
  check(markOf(w.answers[0]) === "correct" && readingStats([w]).misread === 1, "corrected misread is counted");
  const again = (rewrite) => { const r = test(50, { unsure: 1 }); r.answers[14].rewrite = { strokes: ink, appRead: 42, appWasSure: true, alike: true, ...rewrite }; return r; };
  check(targetMet(again()) && markOf(again({ appRead: 41 }).answers[14]) === "wrong", "a clear rewrite is marked");
  check([{ appWasSure: false }, { alike: false }].every((x) => markOf(again(x).answers[14]) === "check"), "an unclear or different rewrite waits for the parent");
  const pen = seeded(5), tally = { honest: 0, swapped: 0, scribble: 0, tried: 0 };
  while (tally.tried < 150) {
    const n = 10 + Math.floor(pen() * 90), other = 10 + ((n + 1 + Math.floor(pen() * 88)) % 90), s = writeNumber(n, pen, { mess: 0.8, gap: [-10, 18] });
    if (readAnswer(s).sure || other === n) continue;
    tally.tried++;
    tally.honest += couldBe(s, n); tally.swapped += couldBe(s, other);
    tally.scribble += couldBe([Array.from({ length: 40 }, () => [pen() * 70, pen() * 60])], n);
  }
  check(tally.honest >= 143 && tally.swapped <= 12 && tally.scribble <= 5, `of 150 unclear answers, rewriting is accepted for ${tally.honest} honest, ${tally.swapped} swapped and ${tally.scribble} scribbled`);
  check([60, 60.01, 125.3, 1.1].map(timeText).join() === "1:00.0,1:00.1,2:05.3,0:01.1", "times shown correctly");
  const day = (n) => `2026-01-0${n}T09:00:00Z`, a = test(90, { wrong: 3, date: day(1) }), b = test(80, { wrong: 1, date: day(2) }), c = test(75, { date: day(3) }), d = test(58, { date: day(4) }), e = test(70, { date: day(5) }), o = test(20, { order: "inOrder", date: day(6) });
  const p = progressOf([c, a, o, e, b, d]);
  check(p.length === 2 && p[0].best === 20 && p[1].best === 58 && p[1].latest === e && p[1].targetFirstMet === day(4) && p[1].attempts.length === 5, "progress is kept for each test and order");
  const list = [a, b, c, d, e], says = (r) => feedback(r, list);
  check(/First attempt/.test(says(a)) && /2 more right/.test(says(b)) && /first time/.test(says(c)) && /New best time! The old best was 1:15.0/.test(says(d)) && /still 0:58.0/.test(says(e)), "feedback after each attempt");
  check(mostMissed(list)[0].missed === 4 && mostMissed(list)[0].tries === 75 && mostMissed([c]).length === 0, "most missed questions");
  const t = practiceTotals([...list, o], new Date("2026-01-09T12:00:00Z")); check(t.attempts === 6 && t.days === 6 && t.thisWeek === 4, "practice totals");
}
console.log(failed ? `${failed} FAILED` : "ALL PASSED"); process.exit(failed ? 1 : 0);
