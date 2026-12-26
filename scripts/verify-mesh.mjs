// Two faults that pictures from one computer can hide.  node scripts/verify-mesh.mjs [seams|engines]
//   seams    a corner touching the middle of a neighbour's edge lets single pixels of sky through
//   engines  sin and cos may differ in the last binary digit between browsers; the vertex list must not, or the baked light would not fit
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readPlan } from '../src/blueprint.js';
import { buildModel } from '../src/geometry.js';
const PART = process.argv[2] ?? 'all', on = (p) => PART === 'all' || PART === p, plan = () => readPlan(JSON.parse(readFileSync(new URL('../villa_savoye_blueprint.json', import.meta.url)))); let fails = 0;
const check = (ok, m) => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${m}`); };

if (on('seams')) {
  const parts = Object.entries(buildModel(plan(), { cells: 'joints' }).geometries), CELL = 0.25, key = (...c) => c.map((v) => Math.floor(v / CELL)).join(), grid = new Map(), names = []; let edges = 0; const bad = new Set(); let worst = 0;
  const at = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)], sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const [n, g] of parts) { const seen = new Set(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = at(p, i), k = v.join(); if (seen.has(k)) continue; seen.add(k); const c = key(...v); (grid.get(c) ?? grid.set(c, []).get(c)).push([...v, n]); } }
  for (const [n, g] of parts) { const p = g.attributes.position, ix = g.index.array, pair = new Set(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) pair.add(`${at(p, ix[t + e])}|${at(p, ix[t + (e + 1) % 3])}`);
    for (let t = 0; t < ix.length; t += 3) { const q = [0, 1, 2].map((e) => at(p, ix[t + e])); if (Math.hypot(...cross(sub(q[1], q[0]), sub(q[2], q[0]))) < 1e-9) continue;
    for (let e = 0; e < 3; e++) { const A = q[e], B = q[(e + 1) % 3], D = sub(B, A), L = Math.hypot(...D); if (L < 2e-3) continue; edges++; if (pair.has(`${B}|${A}`)) continue; // shared whole with a neighbour: nothing can show through
      const steps = Math.ceil((L / CELL) * 2) + 1, cells = new Set(); for (let s = 0; s <= steps; s++) for (const dx of [-1e-3, 1e-3]) for (const dy of [-1e-3, 1e-3]) for (const dz of [-1e-3, 1e-3]) cells.add(key(A[0] + (D[0] * s) / steps + dx, A[1] + (D[1] * s) / steps + dy, A[2] + (D[2] * s) / steps + dz));
      for (const c of cells) for (const v of grid.get(c) ?? []) { if (v[3] !== n) continue; const w = sub(v, A), u = (w[0] * D[0] + w[1] * D[1] + w[2] * D[2]) / L / L; if (u * L < 1e-3 || (1 - u) * L < 1e-3) continue; const d = Math.hypot(...[0, 1, 2].map((k) => w[k] - D[k] * u)); if (d < 1e-4) { bad.add(v.join()); worst = Math.max(worst, d); names.push(n); } } } } }
  check(!bad.size, `${edges} edges: ${bad.size} open seams${bad.size ? ` (widest ${(worst * 1000).toFixed(4)} mm, in ${[...new Set(names)].join(', ')})` : ''}`);
}
if (on('engines')) {
  const print = () => { const h = createHash('sha1'); let n = 0; for (const [k, g] of Object.entries(buildModel(plan(), { cells: 'joints' }).geometries)) { n += g.attributes.position.count; h.update(`${k}${g.attributes.position.count},${Array.from(g.index.array).join()}`); } return `${n} ${h.digest('hex')}`; }, ref = print(), f = {}, b = new Float64Array(1), u = new BigInt64Array(b.buffer); let k = 7, same = 0;
  for (const n of ['sin', 'cos', 'tan', 'acos', 'asin', 'atan', 'atan2', 'hypot']) { f[n] = Math[n]; Math[n] = (...a) => { const v = f[n](...a); if (!v || !isFinite(v) || Math.abs(v) === 1) return v; b[0] = v; k = (k * 48271) % 2147483647; u[0] += BigInt((k % 3) - 1); return b[0]; }; }
  for (let r = 0; r < 4; r++) if (print() === ref) same++; Object.assign(Math, f); check(same === 4, `${same} of 4 simulated browsers build the same ${ref.split(' ')[0]} vertices in the same order`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
