// Computes daylight and lamplight for every surface vertex and writes src/light.data.js.
// Each vertex sends 256 rays over its hemisphere; bounces are then solved over the recorded hits. Runs on all cores.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { cpus } from 'node:os';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { readPlan } from '../src/blueprint.js';
import { buildModel } from '../src/geometry.js';
import { applyLight, decodeLight, litInstances, litParts, roomLight } from '../src/lightmap.js';

const RAYS = 256, LAMP = 2.2, ALBEDO = { stucco: 0.78, terrazzo: 0.55, pavers: 0.38, concrete: 0.31, oak: 0.29, cobalt: 0.13, ceramic: 0.72, gravel: 0.31, frame: 0.05, steel: 0.45, grass: 0.18, porcelain: 0.75 };
const plan = readPlan(JSON.parse(readFileSync(new URL('../villa_savoye_blueprint.json', import.meta.url)))), model = buildModel(plan);

// samples: position, normal, and a point inside the same light cell to pull the origin away from edges
const parts = litParts(model), P = [], N = [], C = [], alb = [];
const occ = { p: [], i: [], a: [], owner: [] }; // occluders: every lit part plus columns; owner = sample index or -1
for (const k of parts) {
  const g = model.geometries[k], p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, base = P.length / 3, cen = new Float64Array(p.count * 3), w = new Float64Array(p.count), [mat, role] = k.split('|');
  for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]], c = [0, 1, 2].map((a) => (p.array[v[0] * 3 + a] + p.array[v[1] * 3 + a] + p.array[v[2] * 3 + a]) / 3); for (const q of v) { w[q]++; for (let a = 0; a < 3; a++) cen[q * 3 + a] += c[a]; } }
  for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(cen[i * 3] / w[i], cen[i * 3 + 1] / w[i], cen[i * 3 + 2] / w[i]); alb.push(ALBEDO[mat]); }
  if (role === 'rail' || role === 'frame') continue; // too thin to matter as blockers
  const site = role === 'site'; for (let i = 0; i < p.count; i++) { occ.p.push(p.getX(i), p.getY(i), p.getZ(i)); occ.owner.push(site ? -2 : base + i); }
  const ob = occ.p.length / 3 - p.count; for (const q of ix) occ.i.push(ob + q);
}
const meshSamples = P.length / 3;
{ const g = model.geometries['grass|site'], b = occ.p.length / 3; occ.p.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) occ.owner.push(-2); for (const q of g.index.array) occ.i.push(b + q); }
for (const c of model.instances.columns) { const b = occ.p.length / 3; for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI; for (const z of [c.z0, c.z1]) { occ.p.push(c.x + c.r * Math.cos(a), z, -(c.y + c.r * Math.sin(a))); occ.owner.push(-1); } } for (let k = 0; k < 12; k++) { const a = b + 2 * k, d = b + 2 * ((k + 1) % 12); occ.i.push(a, d, d + 1, a, d + 1, a + 1); } }
// instanced parts: average over eight horizontal directions at two heights
const inst = []; for (const k of litInstances) for (const c of model.instances[k]) for (const h of [0.2, 0.8]) { const z0 = c.z0 ?? c.z - (c.h ?? c.sz) / 2, z1 = c.z1 ?? c.z + (c.h ?? c.sz) / 2; inst.push([c.x, z0 + (z1 - z0) * h, -c.y, (c.r ?? Math.max(c.sx, c.sy) / 2) + 0.012]); }
const total = meshSamples + inst.length;

// How many solids contain a point: every surface crossed on the way out counts +1 when leaving, -1 when entering.
const solids = () => { const b = new MeshBVH(model.caps, { indirect: true }), r = new Ray(), dir = new Vector3(0.3713, 0.7391, 0.5617).normalize(); return (x, y, z) => { r.origin.set(x, y, z); r.direction.copy(dir); let n = 0; for (const h of b.raycast(r, DoubleSide)) n += Math.sign(h.face.normal.dot(dir)); return n > 0; }; };

function run(from, W, D, back) { // every W-th sample, so all cores get the same mix of easy and hard ones
  const to = total, at = (i) => ((i - from) / W) * RAYS;
  const buried = solids();
  const [V, , A, E] = D;
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(occ.p), 3)); g.setIndex(occ.i);
  const bvh = new MeshBVH(g), ix = g.index.array, pos = g.attributes.position.array, ray = new Ray(), o = ray.origin, d = ray.direction, dirs = [];
  for (let k = 0; k < RAYS; k++) { let r = 0, f = 0.5; for (let j = k; j; j >>= 1, f /= 2) if (j & 1) r += f; const u = (k + 0.5) / RAYS, a = r * 2 * Math.PI, s = Math.sqrt(u); dirs.push([s * Math.cos(a), s * Math.sin(a), Math.sqrt(1 - u)]); }
  const hits = new Int32Array(Math.ceil((to - from) / W) * RAYS).fill(-1), T = new Vector3(), S = new Vector3(), n = new Vector3(), c = new Vector3();
  const frame = (nx, ny, nz) => { n.set(nx, ny, nz); T.set(Math.abs(ny) > 0.9 ? 1 : 0, Math.abs(ny) > 0.9 ? 0 : 1, 0).cross(n).normalize(); S.crossVectors(n, T); };
  for (let i = from; i < to; i += W) {
    let open = 0, hid = 0;
    for (let k = 0; k < RAYS; k++) {
      if (i < meshSamples) { if (!k) { const j = i * 3; frame(N[j], N[j + 1], N[j + 2]); c.set(C[j] - P[j], C[j + 1] - P[j + 1], C[j + 2] - P[j + 2]); const l = c.length(); c.multiplyScalar(l > 1e-6 ? Math.min(0.09, l * 0.5) / l : 0); c.add(o.set(P[j], P[j + 1], P[j + 2])).addScaledVector(n, 0.006); hid = buried(c.x, c.y, c.z) ? 1 : 0; if (hid) break; } o.copy(c); }
      else { const q = inst[i - meshSamples], a = ((k % 8) / 8) * 2 * Math.PI; frame(Math.cos(a), 0, Math.sin(a)); o.set(q[0] + n.x * q[3], q[1], q[2] + n.z * q[3]); }
      const e = dirs[k]; d.set(T.x * e[0] + S.x * e[1] + n.x * e[2], T.y * e[0] + S.y * e[1] + n.y * e[2], T.z * e[0] + S.z * e[1] + n.z * e[2]);
      let h = bvh.raycastFirst(ray, DoubleSide); for (let gone = 0; h && i < meshSamples && occ.owner[ix[h.faceIndex * 3]] === -1 && gone + h.distance < 0.7; h = bvh.raycastFirst(ray, DoubleSide)) { gone += h.distance + 0.002; o.addScaledVector(d, h.distance + 0.002); } // a column right beside the point is looked past: its contact shadow is finer than the vertices can carry and would smear
      if (!h) { open++; continue; }
      const own = occ.owner[ix[h.faceIndex * 3]]; if (own === -2) { open++; continue; } // lawn and drive outside count as open ground
      // nearest corner of the hit triangle stands in for the hit point
      let best = -1, bd = Infinity; for (let v = 0; v < 3; v++) { const w = ix[h.faceIndex * 3 + v], dd = (pos[w * 3] - h.point.x) ** 2 + (pos[w * 3 + 1] - h.point.y) ** 2 + (pos[w * 3 + 2] - h.point.z) ** 2; if (dd < bd) { bd = dd; best = w; } }
      hits[at(i) + k] = own === -1 ? -1000000 : occ.owner[best];
    }
    V[i] = open / RAYS; back[i] = hid; if (hid) continue; // inside another solid: takes its light from a visible neighbour later
    if (i < meshSamples) o.copy(c); // the ray loop may have moved the origin past a column
    const at0 = o.clone();
    // lamps: inverse square law with a clear line to the globe
    for (const l of plan.lamps) for (let side = 0; side < (i < meshSamples ? 1 : 8); side++) { if (i >= meshSamples) { const q = inst[i - meshSamples], a = (side / 8) * 2 * Math.PI; n.set(Math.cos(a), 0, Math.sin(a)); o.set(q[0] + n.x * q[3], q[1], q[2] + n.z * q[3]); } c.set(l.x, l.z - 0.22, -l.y).sub(o); const r = c.length(); if (r > 11 || c.dot(n) <= 0) continue; d.copy(c).divideScalar(r); let block = bvh.raycastFirst(ray, DoubleSide, 0, r); if (i < meshSamples) { for (let gone = 0; block && occ.owner[ix[block.faceIndex * 3]] === -1 && gone + block.distance < 0.7; block = bvh.raycastFirst(ray, DoubleSide, 0, r - gone)) { gone += block.distance + 0.002; o.addScaledVector(d, block.distance + 0.002); } o.copy(at0); } if (block) continue; const cos = d.dot(n) / (i < meshSamples ? 1 : 4); (l.always ? A : E)[i] += (LAMP * cos) / Math.max(0.12, r * r); }
  }
  const direct = [V, null, A, E];
  // one bounce: each surface seen gives back its albedo times the light it holds
  return (cur, out, c) => { const src = c ? direct[c] : V; for (let i = from; i < to; i += W) { let s = 0; for (let k = 0; k < RAYS; k++) { const h = hits[at(i) + k]; if (h === -1) continue; if (h < 0) { if (!c) s += 0.1; continue; } s += alb[h] * (src[h] + cur[h]); } out[i] = s / RAYS; } };
}

if (!isMainThread) {
  const { from, W, D, back, cur, next } = workerData, step = run(from, W, D, back); parentPort.postMessage('ready');
  parentPort.on('message', (c) => { if (c === 'end') process.exit(0); step(cur, next, c); parentPort.postMessage('ok'); });
} else {
  const t0 = performance.now(), sab = () => new Float32Array(new SharedArrayBuffer(total * 4)), D = [sab(), sab(), sab(), sab()], back = sab(), cur = sab(), next = sab(), W = Math.max(1, cpus().length);
  const ws = Array.from({ length: W }, (_, k) => new Worker(new URL(import.meta.url), { workerData: { from: k, W, D, back, cur, next } }));
  for (const w of ws) w.on('error', (e) => { throw e; });
  const all = () => Promise.all(ws.map((w) => new Promise((r) => w.once('message', r)))); await all(); const t1 = performance.now();
  // vertices buried in another solid take the mean of their visible neighbours, so no dark blotches creep out from under walls
  const nb = Array.from({ length: meshSamples }, () => []); { let b = 0; for (const k of parts) { const g = model.geometries[k], ix = g.index.array; for (let t = 0; t < ix.length; t += 3) for (let a = 0; a < 3; a++) nb[b + ix[t + a]].push(b + ix[t + ((a + 1) % 3)], b + ix[t + ((a + 2) % 3)]); b += g.attributes.position.count; } }
  const heal = (F) => { for (let pass = 0; pass < 6; pass++) for (let i = 0; i < meshSamples; i++) if (back[i]) { let s = 0, w = 0; for (const j of nb[i]) if (!back[j]) { s += F[j]; w++; } if (w) F[i] = s / w; } for (const [i, j] of far) F[i] = F[j]; };
  // vertices with nothing but buried neighbours borrow from the closest visible one, facing the same way if possible
  const far = []; { const near = new Uint8Array(back.subarray(0, meshSamples)); for (let pass = 0; pass < 6; pass++) for (let i = 0; i < meshSamples; i++) if (near[i] && nb[i].some((j) => !back[j])) near[i] = 0; const open = []; for (let i = 0; i < meshSamples; i++) if (!back[i]) open.push(i);
    for (let i = 0; i < meshSamples; i++) if (near[i]) { let best = -1, bd = 1.5; for (const j of open) { const dx = P[3 * i] - P[3 * j]; if (dx >= bd || dx <= -bd) continue; const dy = P[3 * i + 1] - P[3 * j + 1]; if (dy >= bd || dy <= -bd) continue; const dz = P[3 * i + 2] - P[3 * j + 2]; if (dz >= bd || dz <= -bd) continue; const d = Math.hypot(dx, dy, dz) + (N[3 * i] * N[3 * j] + N[3 * i + 1] * N[3 * j + 1] + N[3 * i + 2] * N[3 * j + 2] > 0.9 ? 0 : 0.6); if (d < bd) { bd = d; best = j; } } if (best >= 0) far.push([i, best]); } }
  for (const c of [0, 2, 3]) heal(D[c]);
  for (const c of [0, 2, 3]) { // daylight, permanent lamps, evening lamps
    cur.fill(0); for (let bounce = 0; bounce < 6; bounce++) { const p = all(); for (const w of ws) w.postMessage(c); await p; cur.set(next); heal(cur); }
    if (c) for (let i = 0; i < total; i++) D[c][i] += cur[i]; else D[1].set(cur);
  }
  for (const w of ws) w.postMessage('end');
  for (const f of D) if (!f.every(Number.isFinite)) throw new Error('light contains a value that is not a number');
  for (const c of [2, 3]) if (!(Math.max(...[0].concat(Array.from({ length: 64 }, (_, k) => D[c].subarray(Math.floor((k * total) / 64), Math.floor(((k + 1) * total) / 64)).reduce((a, b) => Math.max(a, b), 0)))) > 0.05)) throw new Error('the lamps give no light');
  const q = new Uint8Array(total * 4), step = [4, 4, 6, 6]; for (let c = 0; c < 4; c++) for (let i = 0; i < total; i++) q[c * total + i] = Math.min(252, Math.round((255 * Math.sqrt(Math.min(1, Math.max(0, D[c][i])))) / step[c]) * step[c]);
  const z8 = new Uint8Array(q); for (let c = 0; c < 4; c++) for (let i = total - 1; i > 0; i--) z8[c * total + i] = (q[c * total + i] - q[c * total + i - 1]) & 255;
  // faces that lie completely inside other solids: same plane, joined corner to corner, every triangle buried
  const buried = solids(), bits = []; let dropped = 0; for (const [key, g] of Object.entries(model.geometries)) {
    const ix = g.index.array, p = g.attributes.position.array, n = g.attributes.normal.array, T = ix.length / 3, up = new Map(), find = (k) => { let r = k; while (up.get(r) !== r) r = up.get(r); while (up.get(k) !== r) { const q = up.get(k); up.set(k, r); k = q; } return r; }, name = (v) => [0, 1, 2].map((a) => Math.round(p[3 * v + a] * 1e4)).concat([0, 1, 2].map((a) => Math.round(n[3 * v + a] * 100))).join();
    const own = [], shut = new Map(); for (let t = 0; t < T; t++) { const k = [0, 1, 2].map((a) => name(ix[3 * t + a])); for (const q of k) if (!up.has(q)) up.set(q, q); up.set(find(k[0]), find(k[1])); up.set(find(k[1]), find(k[2])); own.push(k[0]); }
    for (let t = 0; t < T; t++) { const v = [0, 1, 2].map((a) => ix[3 * t + a]), c = [0, 1, 2].map((a) => (p[3 * v[0] + a] + p[3 * v[1] + a] + p[3 * v[2] + a]) / 3), f = find(own[t]), solid = /wall|slab|ramp|finish/.test(key); let all = solid; for (let q = 0; q < 4 && all; q++) { const w = q ? 0.8 : 0, o = q ? v[q - 1] : v[0], at = [0, 1, 2].map((a) => c[a] + (p[3 * o + a] - c[a]) * w + n[3 * v[0] + a] * 0.004); all = buried(...at); } shut.set(f, (shut.get(f) ?? true) && all); }
    for (let t = 0; t < T; t++) { const h = shut.get(find(own[t])); bits.push(h ? 1 : 0); if (h) dropped++; } }
  const mask = new Uint8Array(Math.ceil(bits.length / 8)); bits.forEach((b, i) => { if (b) mask[i >> 3] |= 1 << (i & 7); });
  const file = new Uint8Array(4 + z8.length + mask.length); new DataView(file.buffer).setUint32(0, total); file.set(z8, 4); file.set(mask, 4 + z8.length);
  const z = deflateRawSync(file, { level: 9 }), b64 = z.toString('base64'); writeFileSync(new URL('../src/light.data.js', import.meta.url), `// Generated by scripts/bake-light.mjs. Do not edit.\nexport default '${b64}';\n`);
  const back2 = await decodeLight(b64); if (back2.n !== total || !back2.q.every((v, i) => v === q[i]) || !applyLight(model, back2)) throw new Error('packed light does not decode to what was computed');
  console.log(`${total} samples x ${RAYS} rays in ${((performance.now() - t0) / 1000).toFixed(1)} s (rays ${((t1 - t0) / 1000).toFixed(1)} s), ${(z.length / 1024).toFixed(1)} KB packed, decodes exactly; ${dropped} of ${bits.length} triangles are buried and dropped`);
  const pc = (v) => `${(v * 100).toFixed(1).padStart(6)} %`; console.log(`light on the floor by room:${' '.repeat(15)}open sky  bounced  lamps(day)  lamps(evening)`);
  for (const [id, l] of Object.entries(roomLight(model, plan))) console.log(`  ${plan.rooms[id].name.padEnd(38)}${pc(l.V)} ${pc(l.B)}   ${pc(l.A)}    ${pc(l.E)}`);
}
