// Adapts the final step of the handwriting reading to one child, from numbers we know they wrote.
// Runs on the iPad. No screen code, so it can be tested on its own.
import { STANDARD, digitChances, digitViews, layouts, readAnswer, realStrokes } from "./core.js";

export const MINIMUM_SAMPLES = 20; // numbers needed before learning is tried
/** Numbers to copy, a set at a time. Together they use every digit about ten times, with some pairs that are easily confused. */
export const COPY_SETS = [
  [11, 66, 110, 82, 39, 42, 98, 65, 56, 40, 70, 90], [88, 17, 132, 53, 85, 30, 79, 46, 80, 63, 45, 20],
  [77, 99, 121, 73, 52, 75, 64, 35, 58, 19, 68, 60], [44, 33, 108, 67, 54, 84, 36, 49, 29, 21, 57, 23],
];
const FOLDS = 4, INPUTS = 96, OUTPUTS = 11, NOT_A_DIGIT = 10;
export const TUNING = { hold: 0.001, steps: 80 };

/** Finds the digits of a known number in its strokes. Returns [{ x, digit }], or none if they cannot be told apart. */
export function examplesFrom(all, number) {
  const strokes = realStrokes(all), digits = [...String(number)].map(Number);
  let best = null;
  for (const { groups, score } of layouts(strokes)) {
    if (groups.length !== digits.length || score < -3) continue;
    const views = groups.map(digitViews), fit = score + views.reduce((sum, v, i) => sum + Math.log(digitChances(v)[digits[i]] + 0.02), 0);
    if (!best || fit > best.fit) best = { fit, views };
  }
  if (!best) return [];
  const out = best.views.flatMap((v, i) => v.map((x) => ({ x, digit: digits[i] })));
  // The whole number is an example of something that is not one digit, which keeps close digits apart.
  if (digits.length > 1) out.push(...digitViews(strokes).map((x) => ({ x, digit: NOT_A_DIGIT })));
  return out;
}

/** Fits the final step to the examples while holding it near the standard one, so a few samples cannot upset it. */
export function fit(examples, { hold, steps } = TUNING) {
  const n = examples.length, wide = INPUTS + 1, start = new Float32Array(OUTPUTS * wide);
  for (let o = 0; o < OUTPUTS; o++) { start.set(STANDARD.w.subarray(o * INPUTS, (o + 1) * INPUTS), o * wide); start[o * wide + INPUTS] = STANDARD.b[o]; }
  const xs = new Float32Array(n * wide).fill(1);
  examples.forEach((e, k) => xs.set(e.x, k * wide));
  const size = xs.reduce((sum, v) => sum + v * v, 0) / Math.max(n, 1), keep = hold * size, rate = 1 / (0.5 * size + keep);
  const p = start.slice(), ahead = start.slice(), slope = new Float32Array(p.length), c = new Float64Array(OUTPUTS);
  for (let step = 0; n && step < steps; step++) {
    for (let i = 0; i < p.length; i++) slope[i] = keep * (ahead[i] - start[i]);
    for (let k = 0; k < n; k++) {
      const from = k * wide;
      let top = -Infinity, sum = 0;
      for (let o = 0; o < OUTPUTS; o++) {
        let v = 0;
        for (let i = 0; i < wide; i++) v += ahead[o * wide + i] * xs[from + i];
        c[o] = v;
        top = Math.max(top, v);
      }
      for (let o = 0; o < OUTPUTS; o++) sum += c[o] = Math.exp(c[o] - top);
      for (let o = 0; o < OUTPUTS; o++) {
        const e = (c[o] / sum - (o === examples[k].digit ? 1 : 0)) / n;
        if (Math.abs(e) > 1e-7) for (let i = 0; i < wide; i++) slope[o * wide + i] += e * xs[from + i];
      }
    }
    for (let i = 0; i < p.length; i++) { const next = ahead[i] - rate * slope[i]; ahead[i] = next + (step / (step + 3)) * (next - p[i]); p[i] = next; }
  }
  const w = new Float32Array(OUTPUTS * INPUTS), b = new Float32Array(OUTPUTS);
  for (let o = 0; o < OUTPUTS; o++) { w.set(p.subarray(o * wide, o * wide + INPUTS), o * INPUTS); b[o] = p[o * wide + INPUTS]; }
  return { w, b };
}

/** Learns from samples [{ number, strokes }]. Every sample is read by a version that never saw it, and the personal
 *  reading is only used if that beats the standard one without more misreads. `pause` lets the screen update. */
export async function learn(samples, pause = async () => {}, tuning = TUNING) {
  const all = [];
  for (const s of samples) {
    all.push({ number: s.number, strokes: s.strokes, examples: examplesFrom(s.strokes, s.number), seen: new Map() });
    if (all.length % 5 === 0) await pause();
  }
  const standard = { right: 0, misread: 0 }, personal = { right: 0, misread: 0 };
  const count = (tally, s, reader) => { const r = readAnswer(s.strokes, reader, s.seen); if (r.sure) r.value === s.number ? tally.right++ : tally.misread++; };
  for (let fold = 0; fold < FOLDS; fold++) {
    const reader = fit(all.filter((_, i) => i % FOLDS !== fold).flatMap((s) => s.examples), tuning);
    await pause();
    for (const s of all.filter((_, i) => i % FOLDS === fold)) { count(standard, s, STANDARD); count(personal, s, reader); }
    await pause();
  }
  const better = all.length >= MINIMUM_SAMPLES && personal.right > standard.right && personal.misread <= standard.misread;
  return { samples: all.length, standard, personal, reader: better ? fit(all.flatMap((s) => s.examples), tuning) : null };
}
