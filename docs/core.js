// Handwriting reading and results. No screen code, so it can be tested on its own.
import { ORDERS } from "./tests.js";
import { base64, scales } from "./weights.js";

// ---------- Digit network: reads one 28×28 image ----------

const SIZES = [300, 12, 7200, 24, 36864, 96, 1056, 11];
const tensors = (() => {
  const raw = atob(base64);
  let at = 0;
  return SIZES.map((size, k) => {
    const t = new Float32Array(size);
    for (let i = 0; i < size; i++) t[i] = ((raw.charCodeAt(at++) << 24) >> 24) * scales[k];
    return t;
  });
})();

/** 5×5 convolution, ReLU, then 2×2 max pool. */
function layer(x, channels, side, w, b) {
  const m = side - 4, half = m / 2, out = new Float32Array(b.length * half * half), map = new Float32Array(m * m);
  for (let o = 0; o < b.length; o++) {
    map.fill(b[o]);
    for (let c = 0; c < channels; c++) {
      for (let k = 0; k < 25; k++) {
        const v = w[(o * channels + c) * 25 + k], base = c * side * side + Math.floor(k / 5) * side + (k % 5);
        for (let y = 0; y < m; y++) for (let z = 0; z < m; z++) map[y * m + z] += v * x[base + y * side + z];
      }
    }
    for (let y = 0; y < half; y++) for (let z = 0; z < half; z++) {
      const i = 2 * y * m + 2 * z;
      out[(o * half + y) * half + z] = Math.max(0, map[i], map[i + 1], map[i + m], map[i + m + 1]);
    }
  }
  return out;
}

function dense(x, w, b) {
  return Float32Array.from(b, (bias, i) => {
    let sum = bias;
    for (let j = 0; j < x.length; j++) sum += w[i * x.length + j] * x[j];
    return sum;
  });
}

/** The final step, which can be adapted to one child's writing. */
export const STANDARD = { w: tensors[6], b: tensors[7] };
/** Changes when the digit network is retrained, so that anything learned on top of an old one is learned again. */
export const MODEL = scales.join();

/** What the network sees in an image: 96 numbers that the final step turns into chances. */
function features(image) {
  const t = tensors;
  return dense(layer(layer(image, 1, 28, t[0], t[1]), 12, 12, t[2], t[3]), t[4], t[5]).map((v) => Math.max(0, v));
}

/** Chance of each digit 0 to 9, then of it not being one digit at all. */
export function chancesFrom(x, reader) {
  const o = dense(x, reader.w, reader.b), top = Math.max(...o), e = Array.from(o, (v) => Math.exp(v - top)), sum = e.reduce((p, v) => p + v, 0);
  return e.map((v) => v / sum);
}

// ---------- Reading an answer. A stroke is a list of [x, y] points ----------

const MINIMUM_CONFIDENCE = 0.75; // for each digit
const MINIMUM_LEAD = 0.4; // how far the best reading must be ahead of any different one
const LEAST_FIT = -4; // accepts 99% of honest rewrites and about 3% of different numbers, on made-up unclear writing
const NOT_A_DIGIT = 10;

export function bounds(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of s) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, mx: (x0 + x1) / 2, my: (y0 + y1) / 2 };
}

/** Adds points so that neighbours are at most 2 apart. */
function filled(stroke) {
  const out = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const [ax, ay] = stroke[i - 1], [bx, by] = stroke[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/** Two tall strokes standing beside each other without touching are two digits, however close or slanted. */
function standApart(a, b, tallest) {
  const p = bounds([a]), q = bounds([b]), shared = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
  return Math.min(p.h, q.h) >= 0.64 * tallest && shared >= 0.8 * Math.min(p.h, q.h) && !touching([a], [b], 0.05 * tallest);
}

function touching(a, b, reach) {
  const p = bounds(a), q = bounds(b), r = reach + 0.5;
  if (p.x0 - r >= q.x1 || q.x0 - r >= p.x1 || p.y0 - r >= q.y1 || q.y0 - r >= p.y1) return false;
  const pts = b.flatMap(filled);
  return a.flatMap(filled).some(([x, y]) => pts.some(([u, v]) => Math.hypot(x - u, y - v) <= reach));
}

/** Joins strokes that overlap or touch. Used as one suggestion, and alone when there are many strokes. */
function joinTouching(strokes) {
  const groups = strokes.map((s) => [s]);
  const tallest = Math.max(0, ...groups.map((g) => bounds(g).h));
  const reach = Math.max(3, 0.06 * tallest);

  // Strokes that sit above/below each other, or touch, belong to the same digit (4, 5, crossed 7).
  const together = (a, b) => {
    const p = bounds(a), q = bounds(b), pw = Math.max(p.w, 4), qw = Math.max(q.w, 4);
    const shared = Math.min(p.mx + pw / 2, q.mx + qw / 2) - Math.max(p.mx - pw / 2, q.mx - qw / 2);
    return shared > 0.35 * Math.min(pw, qw) || touching(a, b, reach);
  };
  const mergeOne = () => {
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      if (together(groups[i], groups[j])) { groups[i].push(...groups.splice(j, 1)[0]); return true; }
    }
    return false;
  };
  while (mergeOne());

  // A lone flat bar is the top of a 5 or the cross of a 7: join it to its nearest digit.
  const tall = Math.max(0, ...groups.map((g) => bounds(g).h));
  while (groups.length > 1) {
    const i = groups.findIndex((g) => { const b = bounds(g); return b.h < 0.25 * tall && b.w > b.h; });
    if (i < 0) break;
    const bar = groups.splice(i, 1)[0], b = bounds(bar);
    const gap = (g) => { const q = bounds(g); return Math.max(q.x0 - b.x1, b.x0 - q.x1); };
    groups.reduce((best, g) => (gap(g) < gap(best) ? g : best)).push(...bar);
  }
  return groups.sort((a, b) => bounds(a).mx - bounds(b).mx);
}

function draw(strokes, radius, dx, dy) {
  const image = new Float32Array(784), reach = radius + 1;
  for (const s of strokes) for (let i = 0; i < s.length; i++) {
    const a = s[Math.max(0, i - 1)], b = s[i];
    const ax = a[0] + dx, ay = a[1] + dy, bx = b[0] + dx, by = b[1] + dy, vx = bx - ax, vy = by - ay, len = vx * vx + vy * vy;
    const x0 = Math.max(0, Math.trunc(Math.min(ax, bx) - reach)), x1 = Math.min(27, Math.trunc(Math.max(ax, bx) + reach));
    const y0 = Math.max(0, Math.trunc(Math.min(ay, by) - reach)), y1 = Math.min(27, Math.trunc(Math.max(ay, by) + reach));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x - ax, py = y - ay, t = len > 0 ? Math.min(1, Math.max(0, (px * vx + py * vy) / len)) : 0;
      const v = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(px - t * vx, py - t * vy)));
      if (v > image[y * 28 + x]) image[y * 28 + x] = v;
    }
  }
  return image;
}

/** Longest side scaled to about 20 px, then centred by weight in a 28×28 image. */
export function rasterise(strokes, radius, degrees) {
  const c = Math.cos((degrees * Math.PI) / 180), s = Math.sin((degrees * Math.PI) / 180);
  const turned = strokes.map((k) => k.map(([x, y]) => [c * x - s * y, s * x + c * y]));
  const b = bounds(turned), scale = (20 - 2 * radius) / Math.max(b.w, b.h, 1);
  const fitted = turned.map((k) => k.map(([x, y]) => [(x - b.mx) * scale + 13.5, (y - b.my) * scale + 13.5]));
  const first = draw(fitted, radius, 0, 0);
  let m = 0, mx = 0, my = 0;
  first.forEach((v, i) => { m += v; mx += v * (i % 28); my += v * Math.floor(i / 28); });
  return m > 0 ? draw(fitted, radius, 13.5 - mx / m, 13.5 - my / m) : first;
}

/** Slightly different pen widths and tilts, so one odd view cannot decide. */
export const digitViews = (strokes) => [[1.1, 0], [1.5, 0], [1.2, 8], [1.2, -8]].map(([radius, degrees]) => features(rasterise(strokes, radius, degrees)));

export function digitChances(views, reader = STANDARD) {
  const sum = new Array(11).fill(0);
  for (const x of views) chancesFrom(x, reader).forEach((v, i) => { sum[i] += v / views.length; });
  return sum;
}

/** Every way of cutting the strokes, in the sequence they were written, into 1 to 4 digits. */
function* cuts(n, from = 0, left = 4) {
  if (from === n) yield [];
  else if (left) for (let to = from + 1; to <= n; to++) for (const rest of cuts(n, to, left - 1)) yield [[from, to], ...rest];
}

/** Ignores stray dots from the Pencil resting on the glass. */
export const realStrokes = (all) => all.filter((s) => { const b = bounds([s]); return Math.max(b.w, b.h) >= 6; });

/** Sensible ways of sorting strokes into digits, left to right, each with a penalty for an unlikely layout. */
export function layouts(strokes) {
  const ways = strokes.length <= 8 ? [...cuts(strokes.length)].map((c) => c.map(([a, b]) => strokes.slice(a, b))) : [];
  const joined = joinTouching(strokes);
  if (joined.length <= 4) ways.push(joined);
  return ways.map((way) => {
    const groups = way.map((g) => ({ g, b: bounds(g) })).sort((p, q) => p.b.mx - q.b.mx);
    const tallest = Math.max(...groups.map((x) => x.b.h));
    let score = 0;
    groups.forEach(({ g, b }, i) => {
      if (g.some((x, m) => g.some((y, n) => n > m && standApart(x, y, tallest)))) score -= 4;
      if (b.h < 0.55 * tallest) score -= 5 * (0.55 - b.h / tallest) + 1; // a small piece is probably part of its neighbour
      if (i) {
        // Digits sit side by side. Pieces on top of each other are one digit.
        const a = groups[i - 1].b, apart = (b.mx - a.mx) / Math.max(4, Math.min(a.w, b.w), 0.3 * tallest);
        if (apart < 0.75 && !(g.length === 1 && groups[i - 1].g.length === 1 && standApart(groups[i - 1].g[0], g[0], tallest))) score -= 6 * (0.75 - apart);
      }
    });
    return { groups: groups.map((x) => x.g), score };
  });
}

/** Never told the expected answer, so it cannot be biased towards it. `seen` can be kept to read the same strokes again quickly. */
export function readAnswer(all, reader = STANDARD, seen = new Map()) {
  const strokes = realStrokes(all);
  if (!strokes.length) return { blank: true, value: null, sure: false };

  const known = new Map();
  const chances = (group) => {
    const key = group.map((s) => strokes.indexOf(s)).sort((a, b) => a - b).join();
    if (!seen.has(key)) seen.set(key, digitViews(group));
    if (!known.has(key)) known.set(key, digitChances(seen.get(key), reader));
    return known.get(key);
  };
  const readings = layouts(strokes).map(({ groups, score }) => {
    let value = 0, weakest = 1;
    for (const g of groups) {
      const c = chances(g), digit = c.indexOf(Math.max(...c.slice(0, NOT_A_DIGIT)));
      value = value * 10 + digit;
      weakest = Math.min(weakest, c[digit]);
      score += Math.log(c[digit] + 1e-6);
    }
    if (groups.length > 1 && value < 10 ** (groups.length - 1)) score -= 2; // numbers do not start with 0
    return { value, score, weakest };
  }).sort((a, b) => b.score - a.score);
  if (!readings.length) return { blank: false, value: null, sure: false };
  const best = readings[0], rival = readings.find((r) => r.value !== best.value);
  const sure = best.weakest >= MINIMUM_CONFIDENCE && best.score > -1.6 && (!rival || best.score - rival.score >= MINIMUM_LEAD);
  return { blank: false, value: best.value, sure };
}

/** How well a number fits the strokes: 0 is perfect, and lower is less likely. */
export function fitOf(all, number, reader = STANDARD) {
  const digits = [...String(number)].map(Number);
  return Math.max(-Infinity, ...layouts(realStrokes(all)).filter(({ groups }) => groups.length === digits.length)
    .map(({ groups, score }) => groups.reduce((sum, g, i) => sum + Math.log(digitChances(digitViews(g), reader)[digits[i]] + 1e-6), score)));
}

/** Whether unclear writing could be this number. Stops a scribble or a different answer being swapped for the right one later. */
export const couldBe = (all, number, reader) => fitOf(all, number, reader) > LEAST_FIT;

// ---------- Results ----------

/** What the app took an answer to be, or null if it is not sure. An unclear answer can be settled by writing it again. */
export function readingOf(a) {
  if (a.appWasSure) return a.appRead;
  return a.rewrite?.appWasSure && a.rewrite.alike ? a.rewrite.appRead : null;
}

/** correct, wrong, blank, or check (a parent needs to look). */
export function markOf(a) {
  if (!a.strokes.length) return "blank";
  if (a.parentRead != null) return a.parentRead === a.question.answer ? "correct" : "wrong";
  const reading = readingOf(a);
  if (reading == null) return "check";
  return reading === a.question.answer ? "correct" : "wrong";
}

export const scoreOf = (r) => r.answers.filter((a) => markOf(a) === "correct").length;
export const needsCheck = (r) => r.answers.filter((a) => markOf(a) === "check").length;
export const allCorrect = (r) => r.answers.length > 0 && scoreOf(r) === r.answers.length;
export const targetMet = (r) => r.targetSeconds != null && allCorrect(r) && r.seconds <= r.targetSeconds;
/** The order is only named for times tables, which have a choice. Attempts saved before `hasOrders` are known by their id. */
export const titleOf = (r) => (r.hasOrders ?? r.testId.startsWith("times-table-") ? `${r.title}, ${ORDERS[r.order].toLowerCase()}` : r.title);

/** Rounded up to a tenth, so a time just over a target never shows as the target. */
export function timeText(seconds) {
  const tenths = Math.ceil(Math.round(seconds * 1000) / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** One entry per test and order, most recently practised first. Best time only counts attempts with everything right. */
export function progressOf(results) {
  const groups = new Map();
  for (const r of [...results].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = `${r.testId}/${r.order}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups].map(([key, attempts]) => {
    const right = attempts.filter(allCorrect).map((r) => r.seconds);
    return {
      key, title: titleOf(attempts[0]), attempts, latest: attempts[0],
      best: right.length ? Math.min(...right) : null,
      targetFirstMet: attempts.filter(targetMet).at(-1)?.date ?? null,
    };
  });
}

/** Questions answered wrongly or left blank most often. */
export function mostMissed(attempts, limit = 5) {
  const seen = new Map();
  for (const a of attempts.flatMap((r) => r.answers)) {
    const mark = markOf(a), q = seen.get(a.question.text) ?? { question: a.question, tries: 0, missed: 0 };
    if (mark === "check") continue;
    q.tries++;
    if (mark !== "correct") q.missed++;
    seen.set(a.question.text, q);
  }
  return [...seen.values()].filter((q) => q.missed).sort((a, b) => b.missed - a.missed || b.missed / b.tries - a.missed / a.tries).slice(0, limit);
}

/** How much practice has been done. Days follow the iPad's own clock. */
export function practiceTotals(results, now = new Date()) {
  const day = (d) => new Date(d).toDateString(), weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  return { attempts: results.length, days: new Set(results.map((r) => day(r.date))).size, thisWeek: results.filter((r) => new Date(r.date) >= weekStart).length };
}

/** One encouraging, truthful line comparing an attempt with the earlier ones at the same test and order. */
export function feedback(r, results) {
  const earlier = results.filter((p) => p.testId === r.testId && p.order === r.order && p.date < r.date).sort((a, b) => b.date.localeCompare(a.date));
  const waiting = needsCheck(r), score = scoreOf(r), last = earlier[0];
  if (waiting) return `${waiting} ${waiting === 1 ? "answer needs" : "answers need"} a parent to check.`;
  if (!last) return "First attempt saved. Now there is a time to beat.";
  const best = Math.min(...earlier.filter(allCorrect).map((p) => p.seconds)), faster = timeText(Math.abs(last.seconds - r.seconds));
  if (allCorrect(r)) {
    if (best === Infinity) return "Everything right for the first time!";
    if (r.seconds < best) return `New best time! The old best was ${timeText(best)}.`;
    return `Everything right again. The best time is still ${timeText(best)}.`;
  }
  const more = score - scoreOf(last);
  if (more > 0) return `${more} more right than last time.`;
  if (more === 0 && r.seconds < last.seconds) return `Same score as last time, and ${faster} faster.`;
  return `Attempt ${earlier.length + 1} saved. Every go is good practice.`;
}

/** How well the handwriting reading did, over attempts a parent has checked. */
export function readingStats(results) {
  const s = { written: 0, right: 0, asked: 0, misread: 0 };
  for (const a of results.filter((r) => r.checked).flatMap((r) => r.answers)) {
    if (!a.strokes.length) continue;
    s.written++;
    if (!a.appWasSure) s.asked++;
    else if (a.parentRead != null && a.parentRead !== a.appRead) s.misread++;
    else s.right++;
  }
  return s;
}
