// Writes made-up child handwriting for Tools/train.cpp: 784 pixels then a label for each picture.
// Label 10 means "not one digit": joined digits, pieces of digits and scribbles.
// usage: node make_training.mjs <mnist dir> <out file> <count> <seed>
import { readFileSync, writeFileSync } from "node:fs";
import { bounds, rasterise } from "../docs/core.js";
import { seeded, STYLES, writeDigit, writeNumber } from "./handwriting.mjs";
const [, , mnist, out, count, seed] = process.argv, N = Number(count), random = seeded(Number(seed)), u = (a, b) => a + (b - a) * random();
const x = readFileSync(`${mnist}/train-images-idx3-ubyte`), data = Buffer.alloc(N * 785);

/** Two real handwritten digits pushed together until they touch, then shrunk to one digit's size. */
function joinedPhotos() {
  const pick = () => { const i = 16 + 784 * Math.floor(u(0, 55000)); return x.subarray(i, i + 784); };
  const a = pick(), b = pick(), shift = u(11, 18), lift = u(-6, 6), W = 28 + shift, k = W / u(23, 28), image = new Float32Array(784);
  const at = (p, px, py) => (px >= 0 && py >= 0 && px < 28 && py < 28 ? p[Math.floor(py) * 28 + Math.floor(px)] / 255 : 0);
  for (let i = 0; i < 784; i++) {
    let v = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const px = ((i % 28) + ox - 14) * k + W / 2, py = (Math.floor(i / 28) + oy - 14) * k + 14;
      v += Math.max(at(a, px, py), at(b, px - shift, py - lift)) / 4;
    }
    image[i] = Math.min(1, v * 1.6);
  }
  return image;
}

function notADigit() {
  const kind = random(), radius = u(0.9, 1.7);
  if (kind < 0.3) return joinedPhotos();
  if (kind < 0.8) return rasterise(writeNumber(Math.floor(random() < 0.3 ? u(10, 20) : random() < 0.8 ? u(10, 100) : u(100, 145)), random, { mess: random(), gap: [-16, 8] }), radius, 0);
  if (kind < 0.88) return rasterise([writeDigit(4, () => random() * 0.45, 0.5)[0].slice(0, -1).concat([[u(50, 70), u(48, 64)]])], radius, 0); // the "L" of a 4
  if (kind < 0.93) { const w = u(-14, 14); return rasterise([[[0, 0], [30, w / 2], [60, w]]], radius, 0); } // a flat bar
  return rasterise([Array.from({ length: Math.floor(u(5, 14)) }, () => [u(0, 60), u(0, 80)])], radius, 0); // a scribble
}

for (let i = 0; i < N; i++) {
  const label = i % 4 === 3 ? 10 : Math.floor(random() * 10);
  const image = label === 10 ? notADigit() : rasterise(writeDigit(label, random, random()), u(0.9, 1.7), 0);
  for (let k = 0; k < 784; k++) data[i * 785 + k] = Math.round(image[k] * 255);
  data[i * 785 + 784] = label;
}
writeFileSync(out, data);
