// Test files: checking them, and turning a test into a set of questions. The format is described in TEST-FILES.md.
export const ORDERS = { inOrder: "In order", random: "Random order" };
export const FORMAT = "maths-practice-tests";
const MAX_QUESTIONS = 24, MAX_ANSWER = 9999, MAX_TEXT = 20;
const OPS = { "+": "+", "-": "−", "−": "−", "x": "×", "*": "×", "×": "×", "/": "÷", "÷": "÷" };
const CALCULATE = { "+": (a, b) => a + b, "−": (a, b) => a - b, "×": (a, b) => a * b, "÷": (a, b) => a / b };

const need = (ok, message) => { if (!ok) throw new Error(message); };
const whole = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
const isRange = (r, high) => Array.isArray(r) && r.length === 2 && r.every((v) => whole(v, 0, high)) && r[0] <= r[1];

/** Every question a section could ask, without duplicates. */
function pool(section) {
  if (section.items) return section.items;
  const { op, left, right, answers, eitherWay } = section, found = new Map();
  const add = (a, b) => {
    const answer = CALCULATE[op](a, b), text = `${a} ${op} ${b} =`;
    if (whole(answer, answers[0], answers[1])) found.set(text, { text, answer });
  };
  for (let a = left[0]; a <= left[1]; a++) for (let b = right[0]; b <= right[1]; b++) {
    add(a, b);
    if (eitherWay) add(b, a);
  }
  return [...found.values()];
}

function checkSection(s, where) {
  need(s && typeof s === "object", `${where} is not filled in.`);
  need(whole(s.count, 1, MAX_QUESTIONS), `${where}: "count" must be a whole number from 1 to ${MAX_QUESTIONS}.`);
  if (s.items) {
    need(Array.isArray(s.items) && s.items.length >= 1 && s.items.length <= 500, `${where}: "items" must list 1 to 500 questions.`);
    const items = s.items.map((q, i) => {
      const text = typeof q?.text === "string" ? q.text.trim() : "";
      need(text.length >= 1 && text.length <= MAX_TEXT, `${where}, item ${i + 1}: "text" must be 1 to ${MAX_TEXT} characters.`);
      need(whole(q.answer, 0, MAX_ANSWER), `${where}, item ${i + 1}: "answer" must be a whole number from 0 to ${MAX_ANSWER}.`);
      return { text, answer: q.answer };
    });
    return { count: s.count, items };
  }
  const op = Object.hasOwn(OPS, s.op) ? OPS[s.op] : null;
  need(op, `${where}: "op" must be +, -, × or ÷, or give a list of "items".`);
  need(isRange(s.left, 999) && isRange(s.right, 999), `${where}: "left" and "right" must each be [smallest, largest], from 0 to 999.`);
  need((s.left[1] - s.left[0] + 1) * (s.right[1] - s.right[0] + 1) <= 100000, `${where}: the number ranges are too wide.`);
  need(s.answers === undefined || isRange(s.answers, MAX_ANSWER), `${where}: "answers" must be [smallest, largest], from 0 to ${MAX_ANSWER}.`);
  need(!s.eitherWay || op === "+" || op === "×", `${where}: "eitherWay" only works with + and ×.`);
  const section = { count: s.count, op, left: s.left, right: s.right, answers: s.answers ?? [0, MAX_ANSWER], eitherWay: s.eitherWay === true };
  need(pool(section).length > 0, `${where}: no questions fit those numbers.`);
  return section;
}

/** Only times tables offer a choice of order. Every other test is random. */
export function ordersFor({ orders, sections }) {
  const table = sections.every((s) => s.op === "×" && (s.left[0] === s.left[1] || s.right[0] === s.right[1]));
  return table ? [...new Set(orders)] : ["random"];
}

/** Checks a test file and returns its tests. Throws an Error with a plain message if anything is wrong. */
export function parseTestFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error("This file is not a test file."); }
  need(file?.format === FORMAT, "This file is not a test file.");
  need(file.version === 1, "This test file needs a newer version of the app.");
  need(Array.isArray(file.tests) && file.tests.length >= 1 && file.tests.length <= 100, "The file must contain 1 to 100 tests.");
  const tests = file.tests.map((t, i) => {
    const title = typeof t?.title === "string" ? t.title.trim() : "", name = title || `Test ${i + 1}`;
    need(title.length >= 1 && title.length <= 40, `${name}: "title" must be 1 to 40 characters.`);
    need(typeof t.id === "string" && /^[a-z0-9-]{1,60}$/.test(t.id), `${name}: "id" must use only small letters, numbers and dashes.`);
    const orders = t.orders ?? ["random"];
    need(Array.isArray(orders) && orders.length >= 1 && orders.every((o) => Object.hasOwn(ORDERS, o)), `${name}: "orders" can contain "inOrder" and "random".`);
    need(t.targetSeconds === undefined || whole(t.targetSeconds, 1, 3600), `${name}: "targetSeconds" must be from 1 to 3600.`);
    need(Array.isArray(t.sections) && t.sections.length >= 1, `${name}: "sections" is missing.`);
    const sections = t.sections.map((s, k) => checkSection(s, `${name}, section ${k + 1}`));
    need(sections.reduce((n, s) => n + s.count, 0) <= MAX_QUESTIONS, `${name}: a test can have at most ${MAX_QUESTIONS} questions.`);
    const prompt = t.prompt ?? file.prompt;
    return { id: t.id, title, orders: ordersFor({ orders, sections }), targetSeconds: t.targetSeconds ?? null, sections, prompt: typeof prompt === "string" ? prompt.slice(0, 2000) : "" };
  });
  need(new Set(tests.map((t) => t.id)).size === tests.length, "Two tests in the file have the same id.");
  return tests;
}

export function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Sections always stay in sequence, so a test can get harder as it goes. "random" shuffles within each one, repeating
 *  questions if needed to reach the count. "inOrder" asks each question at most once, so a times table runs from 1 to 12. */
export function questionsFor(test, order) {
  const out = [];
  for (const section of test.sections) {
    const all = pool(section), picked = [], count = order === "inOrder" ? Math.min(section.count, all.length) : section.count;
    const sample = (n) => shuffled(all.keys()).slice(0, n).sort((a, b) => a - b).map((i) => all[i]);
    while (count - picked.length >= all.length) picked.push(...all);
    picked.push(...sample(count - picked.length));
    let next = picked;
    if (order === "random") {
      const clash = (list) => list.some((q, i) => q.text === (i ? list[i - 1] : out.at(-1))?.text);
      for (let tries = 0; tries < 300; tries++) { next = shuffled(picked); if (!clash(next)) break; }
    }
    out.push(...next);
  }
  return out.map(({ text, answer }) => ({ text, answer }));
}

/** Revision of several tests at once: the questions are shared evenly between them, without repeats, then shuffled. */
export function mixedQuestions(tests, count = 15) {
  const pools = shuffled(tests).map((t) => shuffled(t.sections.flatMap(pool))), picked = new Map();
  while (picked.size < count && pools.some((p) => p.length)) for (const p of pools) {
    while (p.length && picked.has(p.at(-1).text)) p.pop();
    if (p.length && picked.size < count) { const q = p.pop(); picked.set(q.text, { text: q.text, answer: q.answer }); }
  }
  return shuffled([...picked.values()]);
}
