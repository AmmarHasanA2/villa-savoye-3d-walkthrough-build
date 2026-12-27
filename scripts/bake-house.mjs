// npm run light: builds the house once, traces its light in native code, and writes src/house.data.js, which the page unpacks.
// Needs rustc and python3 with Pillow and numpy. Nothing of this is needed to build or open the page itself.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPlan } from '../src/blueprint.js';
import { buildModel } from '../src/geometry.js';
import { CHANNELS, lamps as lampList } from '../src/furniture.js';
import { ALBEDO, MATS, finest, merge, texels } from './atlas.mjs';

const W = +(process.env.LIGHT_SIZE ?? 2048), H = W, RAYS = process.argv[2] ?? '512', // LIGHT_SIZE=1024 and few rays: a draft in a minute
  dir = process.env.BAKE_DIR ?? join(tmpdir(), 'villa-bake'), here = (p) => fileURLToPath(new URL(p, import.meta.url)); mkdirSync(dir, { recursive: true });
export const SUN_AZ = 12, SUN_EL = [2, 12, 30, 60];
const plan = readPlan(JSON.parse(readFileSync(here('../villa_savoye_blueprint.json')))), model = buildModel(plan, { cells: 'joints' }), m = merge(model), [a, tenths] = finest(m, W, H), cm = tenths / 10;
const hi = texels(m, a, W, H, 1), lo = texels(m, a, W, H, 2); console.log(`${m.i.length / 3} triangles, ${a.charts.length} patches at ${cm.toFixed(1)} cm per texel, ${hi.n} texels`);
const nt = m.i.length / 3, tri = new Float32Array(nt * 9), tuv = new Float32Array(nt * 6), mat = new Uint32Array(nt), site = new Uint8Array(nt); for (const r of m.ranges) for (let t = r.from / 3; t < (r.from + r.count) / 3; t++) site[t] = r.role === 'site' ? 1 : r.role === 'lamp' || (r.mat === 'globe' && m.uv[2 * m.i[3 * t] + 1] > 2.9) || /^(door|hand|turn|take|water|rain|ruin)/.test(r.group) ? 2 : 0;
for (let t = 0; t < nt; t++) { mat[t] = m.mat[m.i[3 * t]] + (site[t] === 1 ? 100 : 0); for (let k = 0; k < 3; k++) { const v = m.i[3 * t + k]; for (let j = 0; j < 3; j++) tri[t * 9 + k * 3 + j] = m.p[3 * v + j]; tuv[t * 6 + 2 * k] = a.uv[2 * v]; tuv[t * 6 + 2 * k + 1] = a.uv[2 * v + 1]; } }
const keep = [...Array(nt).keys()].filter((t) => site[t] !== 2), pick = (s, n) => { const o = new s.constructor(keep.length * n); keep.forEach((t, k) => o.set(s.subarray(t * n, t * n + n), k * n)); return o; }; // lamp globes give light but do not block it; doors stand where they can be moved from
const soup = (g) => { const p = g.attributes.position.array, o = new Float32Array(g.index.count * 3); g.index.array.forEach((v, k) => o.set([p[3 * v], p[3 * v + 1], p[3 * v + 2]], 3 * k)); return o; }, caps = soup(model.caps);
const lamps = new Float32Array(lampList(plan).flatMap((l) => [l.at[0], l.at[2], -l.at[1], l.r, l.len, l.ch, l.power, l.kind])), suns = new Float32Array(SUN_EL.flatMap((e) => Array.from({ length: SUN_AZ }, (_, k) => { const A = (k / SUN_AZ) * 2 * Math.PI, E = (e * Math.PI) / 180; return [Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E)]; })).flat()), alb = new Float32Array(MATS.flatMap((k) => ALBEDO[k]));
const chartMat = [...a.charts.map((c) => m.mat[c.vs[0]]), ...a.points.map((p) => m.mat[p.vs[0]])], loMat = new Uint32Array(lo.n); lo.idx.forEach((q, k) => { loMat[k] = chartMat[lo.own[q]]; });
const parts = [new Uint32Array([keep.length, caps.length / 9, lamps.length / 8, suns.length / 3, MATS.length, hi.n, lo.n, W, CHANNELS.length]), pick(tri, 9), pick(tuv, 6), pick(mat, 1), caps, lamps, suns, alb, hi.idx, hi.buf, lo.idx, lo.buf, loMat]; writeFileSync(join(dir, 'in.bin'), Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))));
execFileSync('rustc', ['--edition', '2021', '-C', 'opt-level=3', '-C', 'target-cpu=native', '-A', 'warnings', here('../tools/baker.rs'), '-o', join(dir, 'baker')], { stdio: 'inherit' }); execFileSync(join(dir, 'baker'), [join(dir, 'in.bin'), join(dir, 'out.bin'), RAYS], { stdio: 'inherit' });
writeFileSync(join(dir, 'own.bin'), Buffer.concat([hi.idx, lo.idx, hi.own, lo.own].map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)))); { const q = new Float32Array(hi.n * 7), cm = chartMat; for (let k = 0; k < hi.n; k++) { q.set(hi.buf.subarray(k * 14, k * 14 + 3), k * 7); q.set(hi.buf.subarray(k * 14 + 4, k * 14 + 7), k * 7 + 3); q[k * 7 + 6] = cm[hi.own[hi.idx[k]]]; } writeFileSync(join(dir, 'place.bin'), Buffer.from(q.buffer)); }
writeFileSync(join(dir, 'meta.json'), JSON.stringify({ W, H, nh: hi.n, nb: lo.n, ns: suns.length / 3, ch: CHANNELS, tenths }));
execFileSync('python3', [here('pack-light.py'), dir, ...(+RAYS < 200 ? ['--draft'] : [])], { stdio: 'inherit' }); execFileSync(process.execPath, [here('pack-house.mjs'), dir], { stdio: 'inherit' });
