import { MODEL, allCorrect, bounds, couldBe, feedback, markOf, mostMissed, needsCheck, practiceTotals, progressOf, readAnswer, readingOf, readingStats, realStrokes, scoreOf, targetMet, timeText, titleOf } from "./core.js";
import { COPY_SETS, MINIMUM_SAMPLES, learn } from "./learn.js";
import * as store from "./store.js";
import { ORDERS, mixedQuestions, ordersFor, parseTestFile, questionsFor, shuffled } from "./tests.js";

const app = document.getElementById("app");
const COLUMNS = 3, rowsFor = (n) => Math.max(3, Math.ceil(n / COLUMNS));
let results = [], children = [], samples = [], builtIn = [], added = [], error = "", notice = "", offline = false, update = null, allowFinger = false, stop = () => {};

/** Opened test files replace a built-in test with the same id. */
const skills = () => [...builtIn.filter((b) => !added.some((a) => a.id === b.id)), ...added];

// Mixed mastery: one test that revises every mastered skill. Its id cannot clash with a test file's, which has no "_".
const MIXED = { id: "mixed_mastery", title: "Mixed mastery", orders: ["random"], targetSeconds: 60 }, SKILLS_NEEDED = 3;
const allTests = () => [...(masteredBy(current()).length >= SKILLS_NEEDED ? [MIXED] : []), ...skills()];

/** Earning a star in random order masters a skill. A parent's own choice, kept as { test id: true or false }, comes first. */
const choicesKey = (child) => `skills-${child?.id ?? "everyone"}`;
const choicesFor = (child) => JSON.parse(localStorage[choicesKey(child)] ?? "{}");
const starredBy = (child) => new Set(resultsFor(child).filter((r) => r.order === "random" && targetMet(r)).map((r) => r.testId));
function masteredBy(child) {
  const starred = starredBy(child), choices = choicesFor(child);
  return skills().filter((t) => choices[t.id] ?? starred.has(t.id));
}

/** Makes an element: h("p", { class: "x" }, "text", child). */
function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style") for (const [p, s] of Object.entries(v)) e.style.setProperty(p, s);
    else if (typeof v === "boolean") e.toggleAttribute(k, v);
    else e.setAttribute(k, v);
  }
  e.append(...children.filter((c) => c != null && c !== false));
  return e;
}

function show(...children) {
  stop();
  stop = () => {};
  unlocked = false;
  app.replaceChildren(...(error ? [h("div", { class: "error", role: "alert" }, error)] : []), ...children);
  scrollTo(0, 0);
}

const dateText = (iso, time) => new Date(iso).toLocaleString(undefined, time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
const settings = {
  get test() { return allTests().find((t) => t.id === localStorage.test) ?? allTests().find((t) => t.id === "times-table-7") ?? allTests()[0]; },
  set test(t) { localStorage.test = t.id; },
  get order() { const { orders } = this.test; return orders.includes(localStorage.order) ? localStorage.order : orders[0]; },
  set order(v) { localStorage.order = v; },
};
/** Who is practising. Without any children set up, everything is kept together. */
const current = () => children.find((c) => c.id === localStorage.child) ?? children[0] ?? null;
const childOf = (r) => children.find((c) => c.id === r.childId) ?? null;
const resultsFor = (child) => results.filter((r) => childOf(r) === child);
const choose = (child) => { if (child) localStorage.child = child.id; };
const readerFor = (child) => (child?.reader && child.learned.model === MODEL ? child.reader : undefined);
const pause = () => new Promise((r) => setTimeout(r, 0));
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

async function saveResult(r) {
  try {
    await store.save("results", r);
    error = "";
  } catch (e) {
    error = `This attempt could not be saved on the iPad (${e?.message ?? e}). Use Share to keep a copy.`;
  }
}

// ---------- Parent code ----------

// Kept as { code, set: date, reset: true if the last code was forgotten, from: when a new one may be chosen }.
// It keeps children from changing marks. It is not strong security, so a forgotten code can be replaced after a day.
const DAY = 24 * 60 * 60 * 1000;
let unlocked = false; // true while a parent is changing the results page on screen
const lock = {
  get now() { return JSON.parse(localStorage.parent ?? "{}"); },
  set now(v) { localStorage.parent = JSON.stringify(v); },
};
document.addEventListener("visibilitychange", () => { if (document.hidden) unlocked = false; });

/** Runs `then` once a parent has entered the code, or `otherwise` if they do not. */
function askCode(then, otherwise = () => {}) {
  if (!lock.now.code) return chooseCode(then, otherwise);
  const { from } = lock.now;
  codeDialog("Parent code", "Enter the parent code to go on.", "Continue", (typed) => {
    const { code, set, reset } = lock.now;
    if (typed !== code) return "That is not the code.";
    lock.now = { code, set, reset }; // knowing the code cancels a request to replace it
  }, then, otherwise, !from ? ["Forgot the code?", () => {
    if (confirm("Choose a new parent code? For safety, this can be done 24 hours from now. Results are kept, and the home screen will show that it was asked for.")) lock.now = { ...lock.now, from: Date.now() + DAY };
    otherwise();
    home();
  }] : Date.now() >= from && ["Choose a new code", () => chooseCode(then, otherwise, true)]);
}

function chooseCode(then = () => {}, otherwise = () => {}, reset = false) {
  codeDialog("Choose a parent code", "Use 4 numbers your children will not guess, and not a code you use for anything else. Marks can only be changed with it.", "Save", (typed) => {
    if (!/^\d{4}$/.test(typed)) return "Use exactly 4 numbers.";
    lock.now = { code: typed, set: new Date().toISOString(), reset };
  }, then, otherwise, null, false);
}

/** `check` returns what is wrong with the code typed, if anything. */
function codeDialog(title, words, action, check, then, otherwise, extra, hidden = true) {
  let next = otherwise;
  const input = h("input", { class: hidden ? "code" : "", inputmode: "numeric", maxlength: 4, autocomplete: "off", "aria-label": title }), problem = h("div", { class: "problem", role: "alert" });
  const leave = (then) => { next = then; dialog.close(); };
  const dialog = h("dialog", { onclose: () => { dialog.remove(); next(); } },
    h("form", { onsubmit: (e) => {
      e.preventDefault();
      const wrong = check(input.value.trim());
      if (!wrong) return leave(then);
      problem.textContent = wrong;
      input.value = "";
      input.focus();
    } },
      h("b", {}, title), h("div", {}, words), input, problem,
      h("div", { class: "actions" }, extra && h("button", { type: "button", onclick: () => leave(extra[1]) }, extra[0]),
        h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"), h("button", { class: "main" }, action))));
  document.body.append(dialog);
  dialog.showModal();
}

function codeSection() {
  const { code, set, reset, from } = lock.now;
  return section("For a parent",
    h("div", { class: "row" }, h("span", {}, code ? `Parent code chosen ${dateText(set, true)}${reset ? ", after the old one was forgotten" : ""}.` : "Choose a code, so only you can change marks."),
      h("button", { class: "end", onclick: () => (code ? askCode(() => chooseCode(home)) : chooseCode(home)) }, code ? "Change code" : "Choose a code")),
    ...(from ? [h("div", { class: "row star" }, h("span", {}, `Someone asked to replace the parent code. ${Date.now() < from ? `That will be possible from ${dateText(from, true)}.` : "That is possible now."}`),
      h("button", { class: "end", onclick: () => askCode(home) }, Date.now() < from ? "Keep my code" : "Enter or replace code"))] : []));
}

// ---------- Home ----------

function attemptRow(r, name, back) {
  const waiting = needsCheck(r);
  return h("button", { class: "row", onclick: () => resultsPage(r, back) },
    name && h("span", {}, name), h("span", { class: "muted" }, dateText(r.date, true)), waiting > 0 && h("span", { class: "star" }, `${waiting} to check`),
    h("span", { class: "end" }, targetMet(r) && h("span", { class: "star", "aria-label": "Target met" }, "★ "), `${timeText(r.seconds)}   `, h("b", {}, `${scoreOf(r)}/${r.answers.length}`)));
}
const section = (title, ...rows) => rows.length > 0 && h("section", {}, h("h2", {}, title), h("div", { class: "panel" }, ...rows));

function home() {
  const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const child = current(), mine = resultsFor(child), totals = practiceTotals(mine), { test, order } = settings, stats = readingStats(mine);
  const pick = h("select", { id: "test", onchange: () => { settings.test = allTests().find((t) => t.id === pick.value); home(); } },
    ...allTests().map((t) => h("option", { value: t.id, selected: t === test }, t.title)));
  const file = h("input", { type: "file", accept: ".json,application/json", multiple: true, hidden: true, onchange: () => openFiles([...file.files]) });
  const message = notice;
  notice = "";
  const waiting = mine.filter((r) => needsCheck(r) > 0), unassigned = child ? resultsFor(null) : [];

  show(h("div", { class: "home" },
    h("h1", {}, "Maths Practice"),
    h("div", { id: "update" }, updateNote()),
    message && h("p", { class: "note", role: "status" }, message),
    !installed && h("p", { class: "note" }, "On an iPad, tap Share, then Add to Home Screen, and always open it from that icon. It then works offline, and everything stays in one place."),
    h("div", { class: "panel" },
      h("div", { class: "row" }, "Who is practising?", h("span", { class: "end segments" },
        ...children.map((c) => h("button", { "aria-pressed": String(c === child), onclick: () => { choose(c); home(); } }, c.name)),
        h("button", { onclick: () => childDialog() }, children.length ? "Add" : "Add a child"))),
      h("div", { class: "row" }, h("label", { for: "test" }, "Test"), h("span", { class: "end" }, pick)),
      test.orders.length > 1 && h("div", { class: "row" }, "Question order", h("span", { class: "end segments" }, ...test.orders.map((o) =>
        h("button", { "aria-pressed": String(o === order), onclick: () => { settings.order = o; home(); } }, ORDERS[o])))),
      h("div", { class: "row" }, h("label", { for: "finger" }, "Allow writing with a finger"),
        h("input", { id: "finger", class: "end", type: "checkbox", checked: allowFinger, onchange: (e) => { allowFinger = e.target.checked; } }))),
    h("button", { class: "main start", onclick: () => faceDown(test, order) }, "Start"),
    totals.attempts > 0 && h("p", { class: "totals" }, h("b", {}, plural(totals.attempts, "attempt")), ` on ${plural(totals.days, "day")}. `, h("b", {}, String(totals.thisWeek)), " in the last 7 days."),

    (!lock.now.code || lock.now.from) && codeSection(),
    section("For a parent to check", ...waiting.slice(0, 5).map((r) => attemptRow(r, titleOf(r), home))),
    section("Progress", ...progressOf(mine).map((p) => h("button", { class: "row", onclick: () => progressPage(p.key) },
      p.title, h("span", { class: "muted" }, plural(p.attempts.length, "attempt")),
      h("span", { class: "end" }, p.targetFirstMet && h("span", { class: "star", "aria-label": "Target met" }, "★ "), p.best == null ? `Latest ${timeText(p.latest.seconds)}` : `Best ${timeText(p.best)}`, " ›")))),
    section("Latest attempts", ...mine.slice(0, 5).map((r) => attemptRow(r, titleOf(r), home))),

    mixedSection(child),
    child && handwritingSection(child),
    unassigned.length > 0 && section("Attempts without a child", h("div", { class: "row muted" }, "Open one, then choose whose it is."), ...unassigned.map((r) => attemptRow(r, titleOf(r), home)),
      h("div", { class: "row" }, h("button", { class: "end", onclick: () => askCode(() => deleteDialog(null, unassigned)) }, "Delete these attempts"))),

    lock.now.code && !lock.now.from && codeSection(),
    section("Tests", h("div", { class: "row" }, h("span", {}, "Open a test file saved in iCloud Drive or on this iPad"), file, h("button", { class: "end", onclick: () => file.click() }, "Open test file")),
      ...added.map((t) => h("div", { class: "row" }, t.title, t.prompt && h("span", { class: "muted prompt" }, t.prompt), h("button", { class: "end", onclick: () => removeTest(t) }, "Remove")))),
    stats.written > 0 && section("Handwriting reading, from checked attempts",
      ...[["Answers checked", stats.written], ["Read correctly", stats.right], ["Not sure at first", stats.asked], ["Misread without asking", stats.misread]]
        .map(([name, n]) => h("div", { class: "row" }, name, h("b", { class: "end" }, String(n))))),
    mine.length > 0 && h("p", {}, h("button", { onclick: () => share([jsonFile(`maths-results${fileName(child)}`, mine)]) }, "Share all results"), " ",
      h("button", { onclick: () => askCode(() => deleteDialog(child, mine)) }, "Delete all attempts")),
    h("p", { class: "muted", id: "offline" }, offlineText())));
}

/** Offered on the home screen only, so a test is never interrupted. */
const updateNote = () => (update ? h("p", { class: "note" }, "A new version is ready. ", h("button", { class: "main", onclick: () => {
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  update.postMessage("update");
} }, "Update now")) : "");

const offlineText = () => (offline ? "✓ Ready to use offline" : "Not ready for offline use yet. Stay online and reopen the app.");

/** Adds the tests from chosen files. A file with a mistake changes nothing. */
async function openFiles(files) {
  const notes = [];
  for (const f of files) {
    try {
      const tests = parseTestFile(await f.text());
      await store.save("tests", ...tests);
      added = [...added.filter((a) => !tests.some((t) => t.id === a.id)), ...tests].sort((a, b) => a.title.localeCompare(b.title));
      settings.test = tests[0];
      notes.push(`Added from ${f.name}: ${tests.map((t) => t.title).join(", ")}.`);
    } catch (e) {
      notes.push(`${f.name} was not added. ${e?.message ?? e}`);
    }
  }
  notice = notes.join(" ");
  home();
}

async function removeTest(t) {
  if (!confirm(`Remove "${t.title}" from this iPad? Past attempts are kept.`)) return;
  try {
    await store.remove("tests", t.id);
    added = added.filter((a) => a !== t);
  } catch (e) {
    notice = `"${t.title}" could not be removed (${e?.message ?? e}).`;
  }
  home();
}

function faceDown(test, order) {
  show(h("div", { class: "facedown" },
    h("button", { class: "page", onclick: () => runTest(test, order) }, h("strong", {}, test.title), test.orders.length > 1 && ORDERS[order], h("br"), h("br"), "Tap to flip the page and start the timer"),
    h("button", { onclick: home }, "Back")));
}

// ---------- Mixed mastery ----------

function mixedSection(child) {
  const mastered = masteredBy(child), more = SKILLS_NEEDED - mastered.length;
  return section("Mixed mastery",
    h("div", { class: "row" }, h("span", {}, h("b", {}, plural(mastered.length, "skill")), ` mastered. ${more > 0 ? `${more} more to open the mixed test.` : "The mixed test revises them all together."}`),
      h("span", { class: "end segments" }, h("button", { onclick: () => askCode(() => skillsPage(child)) }, "Choose skills"),
        more <= 0 && h("button", { class: "main", onclick: () => faceDown(MIXED, "random") }, "Start mixed test"))));
}

function skillsPage(child) {
  const starred = starredBy(child), mastered = masteredBy(child);
  show(h("div", { class: "home" },
    h("div", { class: "bar" }, h("button", { onclick: home }, "Home")),
    h("h1", {}, child ? `${child.name}'s mastered skills` : "Mastered skills"),
    h("p", { class: "muted" }, "A skill is ticked when a star is earned: everything right within the target time. Times tables need a star in random order. Parent: tick or untick any skill to change what the mixed test includes."),
    h("div", { class: "panel" }, ...skills().map((t) => h("label", { class: "row" }, t.title, starred.has(t.id) && h("span", { class: "star" }, "★ Star earned"),
      h("input", { class: "end", type: "checkbox", checked: mastered.includes(t), onchange: (e) => {
        const choices = choicesFor(child);
        if (e.target.checked === starred.has(t.id)) delete choices[t.id]; else choices[t.id] = e.target.checked;
        localStorage[choicesKey(child)] = JSON.stringify(choices);
      } }))))));
}

// ---------- Progress ----------

const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function svg(tag, props, ...children) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** Time for each attempt, oldest to newest. Filled dots had everything right. The list below it is the table view. */
function timeChart(attempts) {
  const list = attempts.slice(0, 30).reverse(), W = 800, H = 260, L = 52, R = 70, T = 16, B = 34;
  const top = Math.max(...list.map((r) => r.seconds)), step = [5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find((v) => top / v <= 4) ?? Math.ceil(top / 4);
  const max = Math.max(step, Math.ceil(top / step) * step), n = list.length;
  const x = (i) => L + (i * (W - L - R)) / (n - 1), y = (v) => H - B - (v / max) * (H - T - B);
  const chart = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Time for the last ${n} attempts, from ${timeText(list[0].seconds)} to ${timeText(list.at(-1).seconds)}` });
  for (let v = 0; v <= max; v += step) chart.append(
    svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }), svg("text", { x: L - 10, y: y(v) + 5, "text-anchor": "end" }, clockText(v)));
  const guide = svg("line", { y1: T, y2: H - B, class: "guide", visibility: "hidden" });
  chart.append(guide, svg("polyline", { points: list.map((r, i) => `${x(i)},${y(r.seconds)}`).join(" "), class: "line" }),
    ...list.map((r, i) => svg("circle", { cx: x(i), cy: y(r.seconds), r: 6, class: allCorrect(r) ? "dot" : "dot open" })),
    svg("text", { x: L, y: H - 8 }, dateText(list[0].date)), svg("text", { x: W - R, y: H - 8, "text-anchor": "end" }, dateText(list.at(-1).date)),
    svg("text", { x: W - R + 12, y: y(list.at(-1).seconds) + 5, class: "strong" }, timeText(list.at(-1).seconds)));
  const tip = h("div", { class: "tip", hidden: true });
  const move = (e) => {
    const b = chart.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((((e.clientX - b.left) / b.width) * W - L) / ((W - L - R) / (n - 1))))), r = list[i];
    guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.replaceChildren(h("b", {}, timeText(r.seconds)), ` ${scoreOf(r)}/${r.answers.length} right`, h("br"), dateText(r.date, true));
    tip.style.left = `${Math.min(82, Math.max(18, (x(i) / W) * 100))}%`;
  };
  chart.addEventListener("pointermove", move);
  chart.addEventListener("pointerdown", move);
  chart.addEventListener("pointerleave", () => { tip.hidden = true; guide.setAttribute("visibility", "hidden"); });
  return h("div", { class: "chart" }, chart, tip);
}

function progressPage(key) {
  const p = progressOf(resultsFor(current())).find((q) => q.key === key);
  if (!p) return home();
  const back = () => progressPage(key), test = allTests().find((t) => t.id === p.latest.testId && t.orders.includes(p.latest.order)), missed = mostMissed(p.attempts);
  const tile = (name, value) => h("div", { class: "tile" }, h("span", { class: "muted" }, name), h("b", {}, value));
  show(h("div", { class: "home" },
    h("div", { class: "bar" }, h("button", { onclick: home }, "Home"), test && h("button", { class: "main", onclick: () => faceDown(test, p.latest.order) }, "Practise this")),
    h("h1", {}, p.title),
    h("div", { class: "tiles" }, tile("Attempts", String(p.attempts.length)), tile("Best time, all right", p.best == null ? "Not yet" : timeText(p.best)),
      tile("First attempt", timeText(p.attempts.at(-1).seconds)), tile("Latest attempt", timeText(p.latest.seconds))),
    p.targetFirstMet && h("p", { class: "star" }, `★ Target first met ${dateText(p.targetFirstMet)}`),
    h("h2", {}, p.attempts.length > 30 ? "Time for the last 30 attempts" : "Time for each attempt"),
    h("div", { class: "panel" }, p.attempts.length > 1 ? timeChart(p.attempts) : h("div", { class: "row muted" }, "Practise again to see a chart.")),
    p.attempts.length > 1 && h("p", { class: "muted" }, "Lower is faster. Filled dots had everything right; hollow dots did not."),
    section("Most often missed", ...missed.map((q) => h("div", { class: "row" }, h("b", {}, `${q.question.text} ${q.question.answer}`), h("span", { class: "end" }, `Missed ${q.missed} of ${q.tries}`)))),
    section("All attempts", ...p.attempts.map((r) => attemptRow(r, null, back)))));
}

// ---------- The test ----------

/** Draws strokes as smooth lines. `map` turns a stored point into a canvas point. */
function drawInk(c, strokes, width, map) {
  c.lineCap = c.lineJoin = "round";
  c.lineWidth = width;
  c.strokeStyle = "#000";
  for (const s of strokes) {
    const p = s.map(map);
    c.beginPath();
    c.moveTo(...p[0]);
    for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    c.lineTo(...p.at(-1));
    c.stroke();
  }
}

function runTest(test, order) {
  const child = current();
  writingPage(test === MIXED ? mixedQuestions(masteredBy(child)) : questionsFor(test, order), "Marking…", readerFor(child), async (started, seconds, answers) => {
    const result = { id: crypto.randomUUID(), childId: child?.id ?? null, date: new Date(started).toISOString(), testId: test.id, title: test.title, order, hasOrders: test.orders.length > 1, targetSeconds: test.targetSeconds, seconds, checked: false, answers };
    results.unshift(result);
    await saveResult(result);
    navigator.storage?.persist?.().catch(() => {});
    writeAgain(result, child);
  });
}

/** Asks for unclear answers again before any marks are shown. Anything still unclear, or unlike the first try, is left for a parent. */
function writeAgain(result, child) {
  const unclear = result.answers.filter((a) => markOf(a) === "check"), reader = readerFor(child);
  if (!unclear.length) return resultsPage(result);
  writingPage(unclear.map((a) => a.question), "Marking…", reader, async (started, seconds, again) => {
    again.forEach((b, i) => {
      if (b.strokes.length) unclear[i].rewrite = { strokes: b.strokes, appRead: b.appRead, appWasSure: b.appWasSure, alike: b.appRead != null && couldBe(unclear[i].strokes, b.appRead, reader) };
    });
    await saveResult(result);
    resultsPage(result);
  }, unclear.map((a) => a.strokes));
}

/** A page of questions with a box for each answer. Calls `finished` with what was written and how it was read.
 *  With `before`, it is untimed and shows that earlier writing beside each question. */
function writingPage(questions, message, reader, finished, before = null) {
  const ROWS = rowsFor(questions.length), longest = Math.max(...questions.map((q) => q.text.length));
  const pct = (v) => `${v * 100}%`;
  const cell = (i) => ({ x: Math.floor(i / ROWS) / COLUMNS, y: (i % ROWS) / ROWS, w: 1 / COLUMNS, h: 1 / ROWS });
  // Points are stored as fractions of the page, so writing stays in its box when the iPad is rotated.
  let ink = [], current = null, penAt = 0;
  const cleared = questions.map(() => []); // when each box was cleared, in seconds, so lost answers can be traced
  const canvas = h("canvas", { "aria-label": "Writing area" });
  const labels = [];
  const time = before ? h("div", { class: "ask" }, "The timer has stopped. I could not read these, so please write the same numbers again, neatly.") : h("div", { class: "time", role: "timer" }, "0:00");
  const done = h("button", { class: "main done", onclick: tryFinish }, "Done");
  const sheet = h("div", { class: "sheet" },
    ...questions.flatMap((q, i) => {
      const c = cell(i);
      const label = h("div", { class: before ? "question again" : "question", style: { left: pct(c.x), top: pct(c.y), width: pct(c.w * 0.39), height: pct(c.h) } }, h("span", {}, q.text), before && inkPicture([before[i]]));
      labels.push(label);
      return [label, h("div", { class: "box", style: { left: pct(c.x + c.w * 0.42), top: pct(c.y + c.h * 0.1), width: pct(c.w * 0.45), height: pct(c.h * 0.8) } })];
    }),
    canvas,
    ...questions.map((_, i) => {
      const c = cell(i);
      return h("button", { class: "clear", "aria-label": `Clear answer ${i + 1}`, style: { left: pct(c.x + c.w * 0.935), top: pct(c.y + c.h / 2) },
        onclick: (e) => {
          if (e.pointerType === "touch" && Date.now() - penAt < 1000) return; // a palm, not a tap
          const kept = ink.filter((s) => boxOf(s) !== i);
          if (kept.length < ink.length) cleared[i].push((Date.now() - started) / 1000);
          ink = kept;
          redraw();
        } }, "ⓧ");
    }));
  show(h("div", { class: "test" }, h("header", {}, time, done), sheet));

  function boxOf(s) {
    const b = bounds([s.points]);
    const col = Math.min(COLUMNS - 1, Math.max(0, Math.floor(b.mx * COLUMNS))), row = Math.min(ROWS - 1, Math.max(0, Math.floor(b.my * ROWS)));
    return col * ROWS + row;
  }

  const context = canvas.getContext("2d");
  function redraw() {
    const w = canvas.clientWidth, t = canvas.clientHeight, d = devicePixelRatio || 1;
    context.setTransform(d, 0, 0, d, 0, 0);
    context.clearRect(0, 0, w, t);
    drawInk(context, [...ink, ...(current ? [current] : [])].map((s) => s.points), 4, ([x, y]) => [x * w, y * t]);
  }
  function resize() {
    const w = canvas.clientWidth, t = canvas.clientHeight, d = devicePixelRatio || 1;
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(t * d);
    const size = Math.min((w / COLUMNS) * Math.min(0.105, 0.39 / (0.48 * longest)), (t / ROWS) * 0.3);
    labels.forEach((l) => { l.style.fontSize = `${size}px`; });
    redraw();
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(sheet);

  const allowed = (e) => e.pointerType !== "touch" || allowFinger;
  function add(e) {
    const r = canvas.getBoundingClientRect(), several = e.getCoalescedEvents?.() ?? [];
    for (const p of several.length ? several : [e]) {
      const point = [(p.clientX - r.left) / r.width, (p.clientY - r.top) / r.height], last = current.points.at(-1);
      if (!last || last[0] !== point[0] || last[1] !== point[1]) current.points.push(point);
    }
  }
  function endStroke() {
    if (!current) return;
    current.end = Date.now();
    if (current.type === "pen") penAt = current.end;
    ink.push(current);
    current = null;
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!allowed(e) || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    if (current && current.type === "pen" && e.pointerType !== "pen") return; // a palm must not interrupt the Pencil
    endStroke();
    current = { id: e.pointerId, type: e.pointerType, points: [] };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    add(e);
    redraw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (current?.id !== e.pointerId) return;
    add(e);
    redraw();
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (e) => {
    if (current?.id !== e.pointerId) return;
    if (type === "pointerup") add(e);
    endStroke();
    redraw();
  });
  // Stops iPadOS scrolling, magnifying or using Scribble on the page while a child writes.
  for (const type of ["touchstart", "touchmove"]) canvas.addEventListener(type, (e) => e.preventDefault(), { passive: false });

  const started = Date.now();
  const clock = before ? 0 : setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }, 100);
  stop = () => { clearInterval(clock); watcher.disconnect(); };

  /** Checks before finishing with empty boxes, in case Done was touched by accident or an answer was cleared. */
  function tryFinish() {
    if (done.disabled) return;
    const at = Date.now();
    endStroke();
    const w = canvas.clientWidth, t = canvas.clientHeight, written = realStrokes(ink.map((s) => s.points.map(([x, y]) => [x * w, y * t])));
    const empty = questions.length - new Set(written.map((points) => boxOf({ points: points.map(([x, y]) => [x / w, y / t]) }))).size;
    if (!empty) return finish(at);
    const dialog = h("dialog", { onclose: () => dialog.remove() },
      h("b", {}, `${plural(empty, "box", "boxes")} ${empty === 1 ? "is" : "are"} empty`),
      h("p", {}, before ? "Do you want to finish anyway?" : "The timer is still running. If you finish now, your time is when you tapped Done."),
      h("div", { class: "actions" }, h("button", { onclick: () => { dialog.close(); finish(at); } }, "Finish"), h("button", { class: "main", onclick: () => dialog.close() }, "Keep going")));
    document.body.append(dialog);
    dialog.showModal();
  }

  async function finish(at) {
    if (done.disabled) return;
    const seconds = Math.max(0, at - started) / 1000;
    done.disabled = true;
    clearInterval(clock);
    endStroke();
    redraw();
    sheet.append(h("div", { class: "marking", role: "status" }, message));
    await new Promise((r) => setTimeout(r, 30)); // lets the message appear first

    const w = canvas.clientWidth, t = canvas.clientHeight, round = (v) => Math.round(v * 10) / 10;
    const boxes = questions.map(() => []);
    for (const s of ink) boxes[boxOf(s)]?.push(s);
    const answers = questions.map((question, id) => {
      const strokes = boxes[id].map((s) => s.points.map(([x, y]) => [round(x * w), round(y * t)]));
      const r = readAnswer(strokes, reader);
      return {
        id, question, appRead: r.value, appWasSure: r.sure, parentRead: null, strokes: r.blank ? [] : strokes, cleared: cleared[id],
        finishedAt: r.blank ? null : (Math.max(...boxes[id].map((s) => s.end)) - started) / 1000,
      };
    });
    await finished(started, seconds, answers);
  }
}

// ---------- Results ----------

const SYMBOLS = { correct: "✓", wrong: "✗", blank: "–", check: "?" };

function caption(a) {
  if (!a.strokes.length) return "No answer";
  if (a.parentRead != null) return `Parent read ${a.parentRead}`;
  if (a.rewrite) {
    const { appRead, appWasSure, alike } = a.rewrite;
    return appWasSure && alike ? `Rewritten as ${appRead}` : appWasSure ? `Rewritten as ${appRead}. Same number?` : "Rewritten, still not clear";
  }
  if (a.appRead == null) return "Could not read";
  return a.appWasSure ? `Read as ${a.appRead}` : `Not sure. Is it ${a.appRead}?`;
}

/** Draws an answer's handwriting centred in a rectangle. */
function drawAnswer(c, strokes, x, y, w, t) {
  if (!strokes.length) return;
  const b = bounds(strokes), s = Math.min((w - 12) / Math.max(b.w, 1), (t - 12) / Math.max(b.h, 1), 1.5);
  drawInk(c, strokes, 4 * s, ([px, py]) => [(px - b.mx) * s + x + w / 2, (py - b.my) * s + y + t / 2]);
}

/** The first try and, beside it, any rewrite. */
const triesOf = (a) => [a.strokes, ...(a.rewrite ? [a.rewrite.strokes] : [])];
function drawTries(c, tries, x, y, w, t) {
  const each = w / tries.length;
  tries.forEach((strokes, i) => {
    drawAnswer(c, strokes, x + i * each, y, each, t);
    if (i) { c.fillStyle = "#bbb"; c.fillRect(x + i * each, y + 6, 1, t - 12); }
  });
}
function inkPicture(tries) {
  const picture = h("canvas", { width: 440, height: 168, "aria-hidden": "true" }), c = picture.getContext("2d");
  c.scale(2, 2);
  drawTries(c, tries, 0, 0, 220, 84);
  picture.style.objectFit = "contain";
  return picture;
}

function resultsPage(r, back = home) {
  const parent = (then, otherwise) => (unlocked ? then() : askCode(() => { unlocked = true; then(); }, otherwise));
  const change = async (edit) => {
    const open = unlocked;
    edit();
    await saveResult(r);
    resultsPage(r, back);
    unlocked = open; // stays open for a parent until they leave this page
  };
  const test = [...(masteredBy(childOf(r)).length >= SKILLS_NEEDED ? [MIXED] : []), ...skills()].find((t) => t.id === r.testId && t.orders.includes(r.order));
  const waiting = needsCheck(r);
  const cards = r.answers.map((a) => {
    const mark = markOf(a);
    return h("button", { class: "card", style: { "--mark": `var(--${mark})` }, disabled: !a.strokes.length, onclick: () => parent(() => correct(r, a, change)) },
      h("div", {}, h("b", {}, a.question.text), h("span", { class: "symbol", "aria-label": mark }, SYMBOLS[mark])),
      inkPicture(triesOf(a)),
      h("div", {}, h("span", {}, caption(a)), (mark === "wrong" || mark === "blank") && h("span", {}, `Answer ${a.question.answer}`)));
  });
  show(h("div", { class: "results" },
    h("header", {},
      h("button", { onclick: back }, back === home ? "Home" : "Back"), h("b", {}, `${scoreOf(r)} out of ${r.answers.length}`), h("b", {}, timeText(r.seconds)),
      targetMet(r) && h("span", { class: "star" }, "★ Target met"),
      h("span", { class: "end" }, h("button", { onclick: () => shareTest(r) }, "Share"),
        r.checked ? h("span", {}, "✓ Checked") : h("button", { disabled: waiting > 0, onclick: () => parent(() => change(() => { r.checked = true; })) }, "All readings are right"),
        test && h("button", { class: "main", onclick: () => { choose(childOf(r)); faceDown(test, r.order); } }, "Practise again"))),
    h("p", { class: "feedback", role: "status" }, feedback(r, resultsFor(childOf(r)))),
    h("p", { class: "muted" }, `${titleOf(r)}. `, waiting ? "Parent: tap the orange answers to say what was written." : "Parent: compare each reading with the handwriting. Tap any that are wrong."),
    children.length > 0 && h("p", {}, h("label", {}, "Whose attempt is this? ", h("select", { onchange: (e) => parent(() => change(() => { r.childId = e.target.value || null; }), () => { e.target.value = childOf(r)?.id ?? ""; }) },
      h("option", { value: "", selected: !childOf(r) }, "Not chosen"), ...children.map((c) => h("option", { value: c.id, selected: childOf(r) === c }, c.name))))),
    h("div", { class: "cards" }, ...cards)));
}

function correct(r, a, change) {
  const input = h("input", { inputmode: "numeric", autocomplete: "off", "aria-label": "Number written", value: String(a.parentRead ?? readingOf(a) ?? a.appRead ?? "") });
  const save = () => {
    if (!/^\d{1,6}$/.test(input.value.trim())) { input.focus(); return; }
    dialog.close();
    change(() => { a.parentRead = Number(input.value); });
  };
  const dialog = h("dialog", { onclose: () => dialog.remove() },
    h("form", { onsubmit: (e) => { e.preventDefault(); save(); } },
      h("b", {}, "What was written?"),
      h("div", {}, `Enter the number in the handwriting for ${a.question.text.replace(/\s*=$/, "")}, even if it is the wrong answer.${a.rewrite ? " It was written twice. If the two differ, enter the first." : ""}`),
      input,
      h("div", { class: "actions" }, h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"), h("button", { class: "main" }, "Save"))));
  document.body.append(dialog);
  dialog.showModal();
  input.select();
}

/** Deletes one child's attempts, or those without a child. The words must be typed, so a child cannot do it by tapping. */
function deleteDialog(child, attempts) {
  const words = "delete all attempts", whose = child ? `${child.name}'s ` : children.length ? "the attempts without a child: " : "";
  const typed = () => input.value.trim().replace(/\s+/g, " ").toLowerCase() === words;
  const input = h("input", { autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", "aria-label": `Type ${words}`, oninput: () => { go.disabled = !typed(); } });
  const go = h("button", { class: "danger", disabled: true }, "Delete");
  const dialog = h("dialog", { onclose: () => dialog.remove() },
    h("form", { onsubmit: async (e) => {
      e.preventDefault();
      if (!typed() || go.disabled) return;
      go.disabled = true;
      try {
        await store.remove("results", ...attempts.map((r) => r.id));
        results = results.filter((r) => !attempts.includes(r));
        notice = `${plural(attempts.length, "attempt")} deleted.`;
        if (child?.learned) { child.learned.known = Math.min(child.learned.known, known(child).length); await store.save("children", child); }
      } catch (e) { error = `Something could not be deleted or saved (${e?.message ?? e}).`; }
      dialog.close();
      home();
    } },
      h("b", {}, "Delete all attempts?"),
      h("p", {}, `This deletes ${whose}${plural(attempts.length, "attempt")}, with the handwriting and times, from this iPad. It cannot be undone.${child ? " Copied numbers are kept." : ""} Stars go too, so tick any skills to keep under Choose skills. To keep a copy, cancel and use Share first.`),
      h("div", {}, "To go ahead, type ", h("b", {}, words)),
      input,
      h("div", { class: "actions" }, h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"), go)));
  document.body.append(dialog);
  dialog.showModal();
}

// ---------- Children and their handwriting ----------

function childDialog(child) {
  const input = h("input", { maxlength: 20, autocomplete: "off", "aria-label": "Name or nickname", value: child?.name ?? "" });
  const save = async () => {
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    const saved = child ? { ...child, name } : { id: crypto.randomUUID(), name, goes: 0, reader: null, learned: null };
    dialog.close();
    try {
      await store.save("children", saved);
      children = [...children.filter((c) => c !== child), saved].sort((a, b) => a.name.localeCompare(b.name));
      choose(saved);
    } catch (e) { notice = `${name} could not be saved (${e?.message ?? e}).`; }
    home();
  };
  const dialog = h("dialog", { onclose: () => dialog.remove() },
    h("form", { onsubmit: (e) => { e.preventDefault(); save(); } },
      h("b", {}, child ? "Change this child" : "Add a child"),
      h("div", {}, "A nickname is fine. It stays on this iPad, but it is included in the name of files you share."),
      input,
      h("div", { class: "actions" }, child && h("button", { type: "button", onclick: () => { dialog.close(); askCode(() => removeChild(child)); } }, "Remove"),
        h("button", { type: "button", onclick: () => dialog.close() }, "Cancel"), h("button", { class: "main" }, "Save"))));
  document.body.append(dialog);
  dialog.showModal();
}

async function removeChild(child) {
  if (!confirm(`Remove ${child.name} and their copied numbers from this iPad? Their attempts are kept, without a name.`)) return;
  try {
    for (const s of samples.filter((s) => s.childId === child.id)) await store.remove("samples", s.id);
    await store.remove("children", child.id);
    samples = samples.filter((s) => s.childId !== child.id);
    children = children.filter((c) => c !== child);
    localStorage.removeItem(choicesKey(child));
  } catch (e) { notice = `${child.name} could not be removed (${e?.message ?? e}).`; }
  home();
}

function handwritingSection(child) {
  const copied = samples.filter((s) => s.childId === child.id), goal = COPY_SETS.flat().length, l = child.learned;
  const used = readerFor(child);
  const state = !l ? `Copying about ${goal} numbers, over a few days, helps the app read ${child.name}'s writing.`
    : used ? `Using a reading adapted to ${child.name}. On numbers it had not seen, it read ${l.personal.right} of ${l.samples}; the standard one read ${l.standard.right}.`
      : `Using the standard reading, which read ${l.standard.right} of ${l.samples} numbers. Adapting it did not help${l.samples < goal ? " yet" : ""}.`;
  return section(`${child.name}'s handwriting`,
    h("div", { class: "row" }, h("span", {}, h("b", {}, plural(copied.length, "number")), ` copied. Aim for about ${goal}.`), h("button", { class: "end", onclick: () => copyStart(child) }, "Copy these numbers")),
    h("div", { class: "row muted" }, state),
    h("div", { class: "row" }, h("button", { onclick: () => childDialog(child) }, "Change name or remove"),
      copied.length > 0 && h("button", { class: "end", onclick: () => share([jsonFile(`maths-writing${fileName(child)}`, copied)]) }, "Share copied numbers")));
}

function copyStart(child) {
  show(h("div", { class: "facedown" },
    h("button", { class: "page", onclick: () => copyNumbers(child) }, h("strong", {}, "Copy these numbers"), "Write each number the way you would in a test. Nothing is marked.", h("br"), h("br"), "Tap to flip the page"),
    h("button", { onclick: home }, "Back")));
}

function copyNumbers(child) {
  const numbers = shuffled(COPY_SETS[child.goes % COPY_SETS.length]);
  writingPage(numbers.map((n) => ({ text: String(n), answer: n })), "Saving…", readerFor(child), async (started, seconds, answers) => {
    // A number read confidently as something else may be a slip, so a parent has to say it is right before it is learned.
    const made = answers.filter((a) => a.strokes.length).map((a) => ({
      id: crypto.randomUUID(), childId: child.id, date: new Date(started).toISOString(), number: a.question.answer, strokes: a.strokes, use: !a.appWasSure || a.appRead === a.question.answer,
    }));
    if (!made.length) return home();
    try {
      await store.save("samples", ...made);
      samples.push(...made);
      child.goes++;
      await store.save("children", child);
      error = "";
    } catch (e) { error = `These numbers could not be saved on the iPad (${e?.message ?? e}).`; }
    copyCheck(child, made);
  });
}

function copyCheck(child, made) {
  const cards = made.map((s) => {
    return h("button", { class: "card", "aria-pressed": String(s.use), style: { "--mark": `var(--${s.use ? "correct" : "check"})` }, onclick: async () => {
      s.use = !s.use;
      try { await store.save("samples", s); } catch (e) { error = `That change could not be saved (${e?.message ?? e}).`; }
      copyCheck(child, made);
    } }, h("div", {}, h("b", {}, String(s.number)), h("span", { class: "symbol" }, s.use ? "✓" : "–")), inkPicture([s.strokes]), h("div", {}, s.use ? "Use" : "Leave out"));
  });
  const button = h("button", { class: "main", onclick: async () => {
    button.disabled = true;
    button.textContent = "Learning…";
    await teach(child);
    home();
  } }, "Save");
  show(h("div", { class: "results" },
    h("header", {}, h("b", {}, "Thank you!"), h("span", { class: "end" }, button)),
    h("p", { class: "feedback" }, "Parent: is each number written as shown?"),
    h("p", { class: "muted" }, "Tap to leave out slips, such as a different number. Keep untidy ones: they are what the app needs to learn."),
    h("div", { class: "cards" }, ...cards)));
}

/** Everything known to be written by a child: copied numbers, then answers from attempts a parent has checked. Newest first. */
const known = (child) => [
  ...samples.filter((s) => s.childId === child.id && s.use).sort((a, b) => b.date.localeCompare(a.date)),
  ...resultsFor(child).filter((r) => r.checked).flatMap((r) => r.answers).filter((a) => a.strokes.length).map((a) => ({ number: a.parentRead ?? readingOf(a), strokes: a.strokes })).filter((s) => s.number != null),
];

async function teach(child) {
  const all = known(child);
  if (all.length < MINIMUM_SAMPLES) return;
  await new Promise((r) => setTimeout(r, 30)); // lets "Learning…" appear first
  const { reader, ...learned } = await learn(all.slice(0, 150), pause);
  if (!children.includes(child)) return;
  child.reader = reader;
  child.learned = { ...learned, model: MODEL, known: all.length };
  try { await store.save("children", child); } catch (e) { error = `What was learned could not be saved (${e?.message ?? e}).`; }
}

// ---------- Saving copies ----------

const fileName = (child) => (child ? `-${child.name.replace(/[^\p{L}\p{N}]+/gu, "-")}` : "");

const stamp = (r) => {
  const d = new Date(r.date), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${r.testId}${r.order === "inOrder" ? "-in-order" : ""}`;
};
const jsonFile = (name, data) => new File([JSON.stringify(data)], `${name}.json`, { type: "application/json" });

/** The marked page as a picture, matching the results screen. */
function drawMarkedPage(r) {
  const W = 960, cw = 292, ch = 158, gap = 12, top = targetMet(r) ? 168 : 128, ROWS = rowsFor(r.answers.length);
  const canvas = h("canvas", { width: W * 2, height: (top + ROWS * (ch + gap) + 18) * 2 }), c = canvas.getContext("2d");
  const colors = getComputedStyle(document.documentElement), font = "system-ui, sans-serif";
  const text = (s, x, y, f, color = "#111", align = "left") => { c.font = `${f} ${font}`; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y); };
  c.scale(2, 2);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, W, canvas.height);
  text(`${titleOf(r)}: ${scoreOf(r)} out of ${r.answers.length}`, 30, 62, "700 34px");
  text(`${dateText(r.date, true)}, time ${timeText(r.seconds)}`, 30, 100, "20px");
  if (targetMet(r)) text(`★ Target of ${timeText(r.targetSeconds)} met`, 30, 142, "700 24px", "#b85c00");
  r.answers.forEach((a, i) => {
    const mark = markOf(a), color = colors.getPropertyValue(`--${mark}`).trim();
    const x = 30 + Math.floor(i / ROWS) * (cw + gap), y = top + (i % ROWS) * (ch + gap);
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.strokeRect(x, y, cw, ch);
    text(a.question.text, x + 12, y + 26, "700 18px");
    text(SYMBOLS[mark], x + cw - 12, y + 26, "700 20px", color, "right");
    drawTries(c, triesOf(a), x + 12, y + 34, cw - 24, 90);
    text(caption(a), x + 12, y + ch - 12, "16px");
    if (mark === "wrong" || mark === "blank") text(`Answer ${a.question.answer}`, x + cw - 12, y + ch - 12, "16px", "#111", "right");
  });
  return canvas;
}

async function shareTest(r) {
  const picture = await new Promise((resolve) => drawMarkedPage(r).toBlob(resolve, "image/png"));
  await share([new File([picture], `${stamp(r)}.png`, { type: "image/png" }), jsonFile(stamp(r), r)]);
}

async function share(files) {
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (e) {
      if (e.name === "AbortError") return; // they closed the share sheet
    }
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    h("a", { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

// ---------- Start ----------

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((r) => {
    const ready = () => {
      if (!r.waiting || !navigator.serviceWorker.controller) return;
      update = r.waiting;
      document.getElementById("update")?.replaceChildren(updateNote());
    };
    ready();
    r.addEventListener("updatefound", () => r.installing?.addEventListener("statechange", ready));
    // Home Screen apps can stay open for days, so look again whenever this one comes back to the front.
    document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.ready.then(() => {
    offline = true;
    document.getElementById("offline")?.replaceChildren(offlineText());
  });
}
builtIn = parseTestFile(await (await fetch("tests.json")).text());
try {
  results = (await store.loadAll("results")).filter((r) => r.testId).sort((a, b) => b.date.localeCompare(a.date));
  children = (await store.loadAll("children")).sort((a, b) => a.name.localeCompare(b.name));
  samples = await store.loadAll("samples");
  added = (await store.loadAll("tests")).map((t) => ({ ...t, orders: ordersFor(t) })).sort((a, b) => a.title.localeCompare(b.title));
} catch (e) {
  error = `Saved attempts could not be opened (${e?.message ?? e}). New ones may not be saved.`;
}
home();
// Learn again after the digit network changes, or once a parent has checked plenty more answers.
for (const c of [...children]) {
  if (c.learned?.model !== MODEL ? known(c).length >= MINIMUM_SAMPLES : known(c).length >= c.learned.known + 15) await teach(c);
}
