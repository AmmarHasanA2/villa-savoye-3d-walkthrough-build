// Lays every lit surface of the house out flat in one picture (the light map) and merges the whole building into one mesh.
// Flat faces and curved walls get a patch at an even number of centimetres per texel. Pipes, bars and posts are too thin
// for that: each ring of corners gets a single texel, read per corner.
import { ALBEDO, MATS } from '../src/finish.js';
import { channel } from '../src/furniture.js';
export { ALBEDO, MATS };
const COARSE = { 'grass|site': 8, 'gravel|site': 3, 'gravel|apron': 1.5, 'gravel|finish': 1.5 }, THIN = /^(frame\|frame|steel\|rail|mullion|edgePost|post|lamp)/;
const FINE = [[0, 6.3, 0, 18.9]]; // floors that hold small things: twice as finely lit
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((k) => k / l); };

export function merge(model) {
  const out = { p: [], n: [], uv: [], mat: [], i: [], ranges: [] }, part = (key, mat, role, fn) => { const from = out.i.length; fn(); out.ranges.push({ key, mat, role, thin: THIN.test(key), from, count: out.i.length - from }); };
  const add = (g, mat, at = (p) => p, turn = (n) => n, uvOf = null) => { const b = out.p.length / 3, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv; for (let v = 0; v < P.count; v++) { const p = at([P.getX(v), P.getY(v), P.getZ(v)]), n = unit(turn([N.getX(v), N.getY(v), N.getZ(v)])); out.p.push(...p.map((c) => Math.fround(Math.round(c * 1e5) / 1e5))); /* the same corner of two solids gets the same number, to the last bit */ out.n.push(...n); out.uv.push(...(uvOf ? uvOf(v) : [T.getX(v), T.getY(v)])); out.mat.push(MATS.indexOf(mat)); } for (const q of g.index.array) out.i.push(b + q); };
  for (const [key, g] of Object.entries(model.geometries)) { const [mat, role, group] = key.split('|'); if (mat !== 'glass') { part(key, mat, role, () => add(g, mat)); out.ranges[out.ranges.length - 1].group = group; } }
  const I = model.instances, U = model.unit, spin = (a, [x, y, z]) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
  part('column', 'stucco', 'column', () => { for (const o of I.columns) { const h = o.z1 - o.z0; add(U.cylinder, 'stucco', ([x, y, z]) => [o.x + x * o.r, (o.z0 + o.z1) / 2 + y * h, z * o.r - o.y], undefined, (v) => [U.cylinder.attributes.uv.getX(v) * 6.28319 * o.r, o.z0 + U.cylinder.attributes.uv.getY(v) * h]); } });
  for (const [k, l] of [['mullion', I.mullions], ['edgePost', I.edgePosts]]) part(k, 'frame', k, () => { for (const o of l) add(U.box, 'frame', (p) => { const q = spin(o.rot, [p[0] * o.sx, p[1] * o.sz, p[2] * o.sy]); return [q[0] + o.x, q[1] + o.z, q[2] - o.y]; }, (n) => spin(o.rot, n)); });
  part('post', 'steel', 'post', () => { for (const o of I.posts) add(U.post, 'steel', ([x, y, z]) => [o.x + x * o.r, o.z + y * o.h, z * o.r - o.y]); });
  part('lamp', 'globe', 'lamp', () => { for (const o of I.lamps) { const r = o.d / 2; add(U.globe, 'globe', ([x, y, z]) => [o.x + x * r, o.z - r + y * r, z * r - o.y], undefined, () => [channel(o.ch), 1]); } });
  return out;
}

// Finds the patches, packs them, and returns for each corner its place in the picture (in texels) and for each texel a point on the house.
export function unwrap(m, W, H, metres) {
  const nv = m.p.length / 3, uv = new Float32Array(nv * 2), P = (v) => [m.p[3 * v], m.p[3 * v + 1], m.p[3 * v + 2]], N = (v) => [m.n[3 * v], m.n[3 * v + 1], m.n[3 * v + 2]], charts = [], points = [];
  for (const r of m.ranges) {
    const tris = []; for (let t = r.from; t < r.from + r.count; t += 3) tris.push([m.i[t], m.i[t + 1], m.i[t + 2]]);
    const up = new Map(), find = (k) => { let q = k; while (up.get(q) !== q) q = up.get(q); while (up.get(k) !== q) { const w = up.get(k); up.set(k, q); k = w; } return q; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
    const name = (v, withN) => { const p = P(v).map((c) => Math.round(c * 2e3)).join(); return withN ? `${p}|${N(v).map((c) => Math.round(c * 200) + 0).join()}` : p; };
    if (r.role === 'small') { // things too small for a patch: one texel per corner, corners alike in place and direction share it. Sorted so that neighbours in the picture look alike
      const [near, way] = /^ruin/.test(r.group) ? [25, 2] : [400, 4]; /* what lies about in the empty house is not worth as many: corners within 4 cm share one */ const seen = new Map(); for (const v of new Set(tris.flat())) { const k = `${P(v).map((c) => Math.round(c * near)).join()}|${N(v).map((c) => Math.round(c * way)).join()}`; (seen.get(k) ?? seen.set(k, []).get(k)).push(v); } for (const vs of seen.values()) points.push({ vs, c: P(vs[0]), n: N(vs[0]), r: 0 }); continue;
    }
    if (r.thin) { // rings of corners closer than 9 cm to each other share a texel
      const seen = new Set(tris.flat()), groups = new Map(); for (const v of seen) up.set(v, v); const at = new Map(); for (const v of seen) { const k = name(v); at.has(k) ? join(v, at.get(k)) : at.set(k, v); } for (const t of tris) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) if (Math.hypot(...P(a).map((c, k) => c - P(b)[k])) < (r.role === 'lamp' ? 0.4 : 0.09)) join(a, b);
      for (const v of seen) { const g = find(v); (groups.get(g) ?? groups.set(g, []).get(g)).push(v); } for (const vs of groups.values()) { const c = [0, 1, 2].map((k) => vs.reduce((s, v) => s + P(v)[k], 0) / vs.length); points.push({ vs, c, r: Math.max(...vs.map((v) => Math.hypot(...P(v).map((q, k) => q - c[k])))) + 0.012 }); } continue;
    }
    // faces that share an edge with the same normals at both ends belong to one patch
    const edge = new Map(); tris.forEach((t, k) => { up.set(k, k); const nm = t.map((v) => name(v, true)); for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const e = nm[a] < nm[b] ? nm[a] + nm[b] : nm[b] + nm[a]; edge.has(e) ? join(k, edge.get(e)) : edge.set(e, k); } }); const by = new Map(); tris.forEach((t, k) => { for (const v of t) by.has(v) ? join(k, by.get(v)) : by.set(v, k); }); // and so do faces that share a corner: it can lie in one place only
    const groups = new Map(); tris.forEach((t, k) => { const g = find(k); (groups.get(g) ?? groups.set(g, []).get(g)).push(t); });
    for (const list of groups.values()) {
      const vs = [...new Set(list.flat())], n0 = N(vs[0]), flat = vs.every((v) => N(v).every((c, k) => Math.abs(c - n0[k]) < 0.004)), size = metres * (COARSE[r.key] ?? (r.role === 'furn' ? 0.7 : r.role === 'finish' && FINE.some((b) => vs.every((v) => { const p = P(v); return p[0] > b[0] && p[0] < b[1] && -p[2] > b[2] && -p[2] < b[3] && p[1] > 3 && p[1] < 6; })) ? 0.55 : 1)); let f;
      if (flat) { const a = Math.abs(n0[1]) > 0.7 ? unit(cross(n0, Math.abs(n0[2]) < 0.9 && Math.abs(n0[0]) < 1e-4 ? [0, 0, 1] : [0, 0, 1])) : unit(cross([0, 1, 0], n0)), b = cross(n0, a); f = (v) => { const p = P(v); return [p[0] * a[0] + p[1] * a[1] + p[2] * a[2], p[0] * b[0] + p[1] * b[1] + p[2] * b[2]]; }; } else f = (v) => [m.uv[2 * v], m.uv[2 * v + 1]];
      const q = vs.map(f), x0 = Math.min(...q.map((c) => c[0])), x1 = Math.max(...q.map((c) => c[0])), y0 = Math.min(...q.map((c) => c[1])), y1 = Math.max(...q.map((c) => c[1])), w = Math.max(1, (x1 - x0) / size), h = Math.max(1, (y1 - y0) / size), even = (k) => 2 * Math.ceil((k + 4) / 2); // two texels of margin all round; even sizes, so the half-size picture lines up
      charts.push({ vs, list, q, x0, y0, w, h, size, sx: w / Math.max(1e-6, x1 - x0), sy: h / Math.max(1e-6, y1 - y0), bw: even(w), bh: even(h) });
    }
  }
  // skyline packing, tallest first
  for (const c of charts) if (c.bh > c.bw && c.bh > 60) { c.turn = true; [c.bw, c.bh] = [c.bh, c.bw]; } charts.sort((a, b) => b.bh - a.bh || b.bw - a.bw); const sky = [[0, 0, W]]; let used = 0;
  for (const c of charts) {
    let best = null; for (let i = 0; i < sky.length; i++) { const x = sky[i][0]; if (x + c.bw > W) break; let y = 0; for (let j = i; j < sky.length && sky[j][0] < x + c.bw; j++) y = Math.max(y, sky[j][1]); if (!best || y < best[1]) best = [x, y]; } if (!best || best[1] + c.bh > H) return null;
    [c.x, c.y] = best; used = Math.max(used, c.y + c.bh); const e = c.x + c.bw, next = []; for (const [x, y, w] of sky) { if (x + w <= c.x || x >= e) { next.push([x, y, w]); continue; } if (x < c.x) next.push([x, y, c.x - x]); if (x + w > e) next.push([e, y, x + w - e]); } next.push([c.x, c.y + c.bh, c.bw]); next.sort((a, b) => a[0] - b[0]); sky.length = 0; for (const s of next) { const l = sky[sky.length - 1]; l && l[1] === s[1] ? (l[2] += s[2]) : sky.push(s); }
  }
  points.sort((a, b) => (a.r > 0) - (b.r > 0)); // otherwise in the order they are drawn, so that a corner's place is just a running number
  used = Math.ceil(used / 16) * 16; const first = used, rows = Math.ceil(points.length / 64 / (W / 16)) * 16; if (used + rows > H) return null; // single texels, each 2 x 2, fill squares of 8 x 8: corners of one shape lie close together, which the pictures store well
  const thin = new Uint8Array(nv), number = new Int32Array(nv).fill(-1); points.forEach((g, k) => { [g.x, g.y] = pointPlace(k, W, first); for (const v of g.vs) { uv[2 * v] = g.x + 1; uv[2 * v + 1] = g.y + 1; thin[v] = 1; number[v] = k; } });
  for (const c of charts) c.vs.forEach((v, k) => { const a = 2 + (c.q[k][0] - c.x0) * c.sx, b = 2 + (c.q[k][1] - c.y0) * c.sy; uv[2 * v] = c.x + (c.turn ? b : a); uv[2 * v + 1] = c.y + (c.turn ? a : b); });
  return { uv, thin, number, first, charts, points, used: used + rows, fill: charts.reduce((s, c) => s + c.w * c.h, 0) / (W * H) };
}

// Where the k-th single texel lies; src/house.js works out the same
export const pointPlace = (k, W, first) => { const b = k >> 6; return [(b % (W / 16)) * 16 + (k & 7) * 2, first + Math.floor(b / (W / 16)) * 16 + ((k >> 3) & 7) * 2]; };

// The finest texel size, in tenths of a centimetre, at which everything still fits the picture
export function finest(m, W, H) { let lo = 30, hi = 200, best = null; while (hi - lo > 1) { const c = (lo + hi) >> 1, a = unwrap(m, W, H, c / 1000); if (a) { best = a; hi = c; } else lo = c; } return [best, hi]; }

// One record per texel: where it lies on the house, which way it faces, and how far one texel step reaches. scale 1 or 2 (half-size picture).
export function texels(m, a, W, H, scale) {
  const w = W / scale, h = H / scale, best = new Float32Array(w * h).fill(1e9), own = new Int32Array(w * h).fill(-1), rec = new Float32Array(w * h * 12), REACH = 2.1;
  a.charts.forEach((c, id) => { for (const t of c.list) {
    const u = t.map((v) => [a.uv[2 * v] / scale, a.uv[2 * v + 1] / scale]), [A, B, C] = u, det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(det) < 1e-9) continue;
    const x0 = Math.max(c.x / scale, Math.floor(Math.min(A[0], B[0], C[0]) - REACH)), x1 = Math.min((c.x + c.bw) / scale - 1, Math.ceil(Math.max(A[0], B[0], C[0]) + REACH)), y0 = Math.max(c.y / scale, Math.floor(Math.min(A[1], B[1], C[1]) - REACH)), y1 = Math.min((c.y + c.bh) / scale - 1, Math.ceil(Math.max(A[1], B[1], C[1]) + REACH));
    const p = t.map((v) => [m.p[3 * v], m.p[3 * v + 1], m.p[3 * v + 2]]), n = t.map((v) => [m.n[3 * v], m.n[3 * v + 1], m.n[3 * v + 2]]), at = (l, k) => l[0] * p[0][k] + l[1] * p[1][k] + l[2] * p[2][k];
    const bary = (x, y) => { const b = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / det, g = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / det; return [1 - b - g, b, g]; };
    const o = bary(0, 0), ex = bary(1, 0).map((v, k) => v - o[k]), ey = bary(0, 1).map((v, k) => v - o[k]), du = [0, 1, 2].map((k) => at(ex, k)), dv = [0, 1, 2].map((k) => at(ey, k));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5; let l = bary(X, Y), d = 0; if (Math.min(...l) < 0) { d = 1e9; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const e = [u[j][0] - u[i][0], u[j][1] - u[i][1]], s = Math.min(1, Math.max(0, ((X - u[i][0]) * e[0] + (Y - u[i][1]) * e[1]) / (e[0] ** 2 + e[1] ** 2 || 1))), D = Math.hypot(X - u[i][0] - s * e[0], Y - u[i][1] - s * e[1]); if (D < d) { d = D; l = [0, 0, 0]; l[i] = 1 - s; l[j] = s; } } if (d > REACH) continue; }
      const k = y * w + x; if (d >= best[k]) continue; best[k] = d; own[k] = id; const nn = unit([0, 1, 2].map((j) => l[0] * n[0][j] + l[1] * n[1][j] + l[2] * n[2][j])), c3 = [0, 1, 2].map((j) => (p[0][j] + p[1][j] + p[2][j]) / 3), q = [0, 1, 2].map((j) => at(l, j)), L = Math.hypot(...c3.map((v, j) => v - q[j])) || 1, pull = d > 0 ? Math.min(0.006, L * 0.3) / L : 0, s = d > 0 ? 0 : 1; // texels on the margin repeat the nearest point of the face, a few millimetres inside
      rec.set([...q.map((v, j) => v + (c3[j] - v) * pull), 0, ...nn, 0, 0, 0, 0, 0], k * 12); rec[k * 12 + 3] = s; const e = k * 12; rec[e + 7] = du[0]; rec[e + 8] = du[1]; rec[e + 9] = du[2]; rec[e + 10] = dv[0]; rec[e + 11] = dv[1]; steep[scale] ??= new Float32Array(w * h); steep[scale][k] = dv[2];
    }
  } });
  const list = []; for (let k = 0; k < w * h; k++) if (own[k] >= 0) list.push(k); const n = list.length + a.points.length * (scale === 1 ? 4 : 1), buf = new Float32Array(n * 14), idx = new Uint32Array(n); let o = 0;
  for (const k of list) { idx[o] = k; buf.set(rec.subarray(k * 12, k * 12 + 12), o * 14); buf[o * 14 + 12] = steep[scale][k]; buf[o * 14 + 13] = 0; o++; }
  a.points.forEach((g, id) => { for (const [i, j] of scale === 1 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) { const k = (g.y / scale + j) * w + g.x / scale + i; own[k] = a.charts.length + id; idx[o] = k; buf.set([...g.c, 0, ...(g.n ?? [0, 1, 0]), 0, 0, 0, 0, 0, 0, g.r], o * 14); o++; } }); // last number > 0: a thin part of that radius
  return { idx, buf, own, w, h, n };
}
const steep = {};
