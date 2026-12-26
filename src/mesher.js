// Small solid mesher working in blueprint axes (x east, y north, z up, metres).
// Every primitive is a closed solid, so a section plane can cap it cleanly.
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';

export class Mesher {
  // cuts(axis, lo, hi, box): sorted coordinates where a face must be split so light can change across it; null = never split
  constructor(cuts = null) { this.p = []; this.n = []; this.uv = []; this.i = []; this.cuts = cuts; this.skipZ = null; }
  get triangles() { return this.i.length / 3; }

  vert(p, n, u, v) { this.p.push(p[0], p[2], -p[1]); this.n.push(n[0], n[2], -n[1]); this.uv.push(u, v); return this.p.length / 3 - 1; }

  // UVs are plain metres, projected along the dominant axis, so textures keep real-world scale everywhere.
  boxUV(p, n, rot) {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const [u, v] = az >= ax && az >= ay ? [p[0], p[1]] : ay >= ax ? [p[0], p[2]] : [p[1], p[2]];
    return rot ? [v, u] : [u, v];
  }

  quad(a, b, c, d, rot = false) {
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - b[0], d[1] - b[1], d[2] - b[2]]; // diagonals: still valid when two corners coincide
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n); if (l < 1e-10) return;
    n = n.map((k) => k / l);
    if (this.hidden([a, b, c, d])) return;
    if (this.cuts) return this.tessellate([[a, b, c], [a, c, d]], n, rot);
    const k = [a, b, c, d].map((q) => this.vert(q, n, ...this.boxUV(q, n, rot)));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }

  box(x0, y0, z0, x1, y1, z1) {
    if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6 || z1 - z0 < 1e-6) return;
    this.extrudeX([[y0, z0], [y1, z0], [y1, z1], [y0, z1]], x0, x1);
  }

  // Horizontal faces at these heights are buried in another solid and are left out of the visible mesh.
  hidden(q) { return !!this.skipZ && this.skipZ.some((z) => q.every((p) => Math.abs(p[2] - z) < 1e-6)); }

  // Splits flat triangles along world planes. Vertices are shared inside a cell strip but not across a hard cut
  // (a wall line), so the two sides of a partition can carry different light.
  tessellate(tris, n, rot) {
    const d = Math.abs(n[2]) >= Math.abs(n[0]) && Math.abs(n[2]) >= Math.abs(n[1]) ? 2 : Math.abs(n[1]) >= Math.abs(n[0]) ? 1 : 0, axes = [0, 1, 2].filter((k) => k !== d);
    const box = [0, 1, 2].map((k) => tris.reduce((b, t) => [Math.min(b[0], ...t.map((v) => v[k])), Math.max(b[1], ...t.map((v) => v[k]))], [Infinity, -Infinity]));
    const cut = axes.map((k) => this.cuts(k, box)), seen = new Map();
    const slice = (poly, k, lo, hi) => { for (const [v, s] of [[lo, 1], [hi, -1]]) { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[k] - v) * s, db = (b[k] - v) * s; if (da >= -1e-9) out.push(a); if ((da > 1e-9 && db < -1e-9) || (da < -1e-9 && db > 1e-9)) { const t = da / (da - db), q = a.map((c, j) => c + (b[j] - c) * t); q[k] = v; out.push(q); } } poly = out; if (poly.length < 3) return null; } return poly; };
    for (const tri of tris) {
      let strips = [[tri, 0]];
      for (let a = 0; a < 2; a++) { const next = []; for (const [poly, id] of strips) { const mn = Math.min(...poly.map((v) => v[axes[a]])), mx = Math.max(...poly.map((v) => v[axes[a]])); let hard = 0; for (let j = 0; j + 1 < cut[a].length; j++) { const [lo, isHard] = cut[a][j], hi = cut[a][j + 1][0]; if (isHard) hard++; if (hi <= mn + 1e-9 || lo >= mx - 1e-9) continue; const q = slice(poly, axes[a], lo, hi); if (q) next.push([q, id * 200 + hard]); } } strips = next; }
      for (const [poly, id] of strips) {
        const ix = poly.map((q) => { const key = `${Math.round(q[0] * 1e4)},${Math.round(q[1] * 1e4)},${Math.round(q[2] * 1e4)},${id}`; let v = seen.get(key); if (v === undefined) seen.set(key, (v = this.vert(q, n, ...this.boxUV(q, n, rot)))); return v; });
        for (let k = 1; k + 1 < ix.length; k++) if (ix[0] !== ix[k] && ix[k] !== ix[k + 1] && ix[0] !== ix[k + 1]) this.i.push(ix[0], ix[k], ix[k + 1]);
      }
    }
  }

  // Planar polygon with holes; `lift` maps 2D points to 3D, `n` is the outward normal.
  poly(pts, holes, lift, n, flip, rot) {
    const v2 = (l) => l.map(([x, y]) => new Vector2(x, y));
    const tris = ShapeUtils.triangulateShape(v2(pts), holes.map(v2));
    const all = [...pts, ...holes.flat()];
    if (this.hidden(all.map(lift))) return;
    if (this.cuts) return this.tessellate(tris.map((t) => (flip ? [t[0], t[2], t[1]] : t).map((k) => lift(all[k]))), n, rot);
    const base = all.map((q) => { const P = lift(q); return this.vert(P, n, ...this.boxUV(P, n, rot)); });
    for (const [a, b, c] of tris) flip ? this.i.push(base[a], base[c], base[b]) : this.i.push(base[a], base[b], base[c]);
  }

  // Plan polygon (counter-clockwise) raised from z0 to z1. Holes are clockwise.
  prism(pts, z0, z1, holes = [], rot = false) {
    pts = ccw(pts); holes = holes.map((h) => ccw(h).reverse());
    this.poly(pts, holes, ([x, y]) => [x, y, z1], [0, 0, 1], false, rot);
    this.poly(pts, holes, ([x, y]) => [x, y, z0], [0, 0, -1], true, rot);
    for (const loop of [pts, ...holes]) loop.forEach((a, k) => { const b = loop[(k + 1) % loop.length]; this.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1]); });
  }

  // Profile in the (y, z) plane pushed along x: ramps, parapets, cheeks, the bath chaise.
  extrudeX(prof, x0, x1, holes = []) {
    prof = ccw(prof); holes = holes.map((h) => ccw(h).reverse());
    this.poly(prof, holes, ([y, z]) => [x1, y, z], [1, 0, 0], false);
    this.poly(prof, holes, ([y, z]) => [x0, y, z], [-1, 0, 0], true);
    for (const loop of [prof, ...holes]) loop.forEach((a, k) => { const b = loop[(k + 1) % loop.length]; this.quad([x1, ...a], [x0, ...a], [x0, ...b], [x1, ...b]); });
  }

  // Profile in the (x, z) plane pushed along y.
  extrudeY(prof, y0, y1, holes = []) {
    prof = ccw(prof); holes = holes.map((h) => ccw(h).reverse());
    this.poly(prof, holes, ([x, z]) => [x, y0, z], [0, -1, 0], false);
    this.poly(prof, holes, ([x, z]) => [x, y1, z], [0, 1, 0], true);
    for (const loop of [prof, ...holes]) loop.forEach((a, k) => { const b = loop[(k + 1) % loop.length]; this.quad([a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]]); });
  }

  // Curved wall: ring sector with smooth normals. Angles in degrees, counter-clockwise from east.
  arcWall(cx, cy, r0, r1, a0, a1, z0, z1, step = 3, through = []) {
    // `through`: angles that must be division points, so arcs stacked on each other share their facets
    const stops = [a0, ...through.filter((a) => a > a0 + 1e-6 && a < a1 - 1e-6).sort((a, b) => a - b), a1], ang = [a0]; for (let j = 0; j + 1 < stops.length; j++) { const n = Math.max(1, Math.ceil((stops[j + 1] - stops[j]) / step)); for (let i = 1; i <= n; i++) ang.push(stops[j] + ((stops[j + 1] - stops[j]) * i) / n); }
    const N = ang.length - 1, full = a1 - a0 >= 359.999;
    for (let k = 0; k < N; k++) {
      const A = [k, k + 1].map((j) => { const t = (ang[j] * Math.PI) / 180; return [Math.cos(t), Math.sin(t), t]; });
      const P = (j, r, z) => [cx + r * A[j][0], cy + r * A[j][1], z];
      for (const [r, s] of [[r1, 1], [r0, -1]]) {
        if (r < 1e-6) continue;
        const v = [0, 1].map((j) => [z0, z1].map((z) => this.vert(P(j, r, z), [s * A[j][0], s * A[j][1], 0], A[j][2] * r1, z)));
        s > 0 ? this.i.push(v[0][0], v[1][0], v[1][1], v[0][0], v[1][1], v[0][1]) : this.i.push(v[0][0], v[1][1], v[1][0], v[0][0], v[0][1], v[1][1]);
      }
      this.quad(P(0, r0, z1), P(0, r1, z1), P(1, r1, z1), P(1, r0, z1));
      this.quad(P(0, r1, z0), P(0, r0, z0), P(1, r0, z0), P(1, r1, z0));
      if (!full && k === 0) this.quad(P(0, r0, z0), P(0, r1, z0), P(0, r1, z1), P(0, r0, z1));
      if (!full && k === N - 1) this.quad(P(1, r1, z0), P(1, r0, z0), P(1, r0, z1), P(1, r1, z1));
    }
  }

  // Round pipe along a polyline, with mitred joints and flat ends.
  pipe(path, r, seg = 8) {
    const sub = (a, b) => a.map((v, k) => v - b[k]), len = (v) => Math.hypot(...v), unit = (v) => { const l = len(v) || 1; return v.map((k) => k / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let run = 0, prev = null;
    path.forEach((c, k) => {
      const din = k ? unit(sub(c, path[k - 1])) : null, dout = k < path.length - 1 ? unit(sub(path[k + 1], c)) : null;
      const t = unit(din && dout ? din.map((v, j) => v + dout[j]) : din || dout);
      const side = unit(Math.abs(t[2]) > 0.95 ? cross(t, [1, 0, 0]) : cross(t, [0, 0, 1])), up = cross(side, t);
      if (k) run += len(sub(c, path[k - 1]));
      const ring = [];
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * 2 * Math.PI, n = side.map((v, j) => v * Math.cos(a) + up[j] * Math.sin(a));
        ring.push(this.vert(c.map((v, j) => v + n[j] * r), n, run, (s / seg) * 2 * Math.PI * r));
      }
      if (prev) for (let s = 0; s < seg; s++) this.i.push(prev[s], ring[s], ring[s + 1], prev[s], ring[s + 1], prev[s + 1]);
      if (!prev || k === path.length - 1) {
        const nn = prev ? t : t.map((v) => -v), cap = [];
        for (let s = 0; s < seg; s++) { const a = (s / seg) * 2 * Math.PI; cap.push(this.vert(c.map((v, j) => v + r * (side[j] * Math.cos(a) + up[j] * Math.sin(a))), nn, 0, 0)); }
        for (let s = 1; s < seg - 1; s++) prev ? this.i.push(cap[0], cap[s + 1], cap[s]) : this.i.push(cap[0], cap[s], cap[s + 1]);
      }
      prev = ring;
    });
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    return g;
  }
}

// Makes a set of meshes watertight to the pixel. Corners that should coincide are given bit-identical positions, and
// wherever a corner touches the middle of someone else's edge, that edge is split there. Without this the graphics chip
// rounds the two sides of a joint differently and single pixels of sky show through it (T-junction cracks).
export function stitch(meshes, tol = 2e-4) {
  const CELL = 0.25, W = 2e-3, xs = [], near = new Map(), grid = new Map(), pack = (a, b, c) => (a + 65536) * 17179869184 + (b + 65536) * 131072 + (c + 65536), add = (map, k, v) => { const l = map.get(k); l ? l.push(v) : map.set(k, [v]); };
  const around = (x, y, z, size, fn, pad = tol) => { const f = Math.floor, x1 = f((x + pad) / size), y0 = f((y - pad) / size), y1 = f((y + pad) / size), z0 = f((z - pad) / size), z1 = f((z + pad) / size); for (let a = f((x - pad) / size); a <= x1; a++) for (let b = y0; b <= y1; b++) for (let c = z0; c <= z1; c++) fn(pack(a, b, c)); };
  const ids = meshes.map((g) => { const id = new Int32Array(g.p.length / 3); for (let v = 0; v < id.length; v++) {
    const x = Math.fround(g.p[v * 3]), y = Math.fround(g.p[v * 3 + 1]), z = Math.fround(g.p[v * 3 + 2]); let hit = -1;
    around(x, y, z, W, (k) => { if (hit < 0) for (const q of near.get(k) ?? []) if (Math.abs(xs[q * 3] - x) < tol && Math.abs(xs[q * 3 + 1] - y) < tol && Math.abs(xs[q * 3 + 2] - z) < tol) { hit = q; break; } });
    if (hit < 0) { hit = xs.length / 3; xs.push(x, y, z); for (const [map, size] of [[near, W], [grid, CELL]]) add(map, pack(Math.floor(x / size), Math.floor(y / size), Math.floor(z / size)), hit); }
    id[v] = hit; for (let k = 0; k < 3; k++) g.p[v * 3 + k] = xs[hit * 3 + k];
  } return id; });
  const N = xs.length / 3, onEdge = new Map(), stamp = new Int32Array(N).fill(-1); let turn = 0;
  // corners lying strictly inside the edge a-b, ordered from the lower id to the higher
  const inside = (a, b) => {
    const [i, j] = a < b ? [a, b] : [b, a], key = i * N + j; let list = onEdge.get(key); if (list !== undefined) return list; list = null; turn++;
    const A = [xs[i * 3], xs[i * 3 + 1], xs[i * 3 + 2]], D = [xs[j * 3] - A[0], xs[j * 3 + 1] - A[1], xs[j * 3 + 2] - A[2]], L2 = D[0] * D[0] + D[1] * D[1] + D[2] * D[2], L = Math.sqrt(L2), n = Math.ceil((4 * L) / CELL), done = new Set();
    if (L > 4 * tol) for (let s = 0; s <= n; s++) around(A[0] + (D[0] * s) / n, A[1] + (D[1] * s) / n, A[2] + (D[2] * s) / n, CELL, (k) => { if (done.has(k)) return; done.add(k); for (const q of grid.get(k) ?? []) { if (stamp[q] === turn || q === i || q === j) continue; stamp[q] = turn; const ex = xs[q * 3] - A[0], ey = xs[q * 3 + 1] - A[1], ez = xs[q * 3 + 2] - A[2], u = (ex * D[0] + ey * D[1] + ez * D[2]) / L2; if (u * L < 2 * tol || (1 - u) * L < 2 * tol) continue; if (Math.abs(ex - D[0] * u) < tol && Math.abs(ey - D[1] * u) < tol && Math.abs(ez - D[2] * u) < tol) (list ??= []).push([u, q, Math.max(Math.abs(ex - D[0] * u), Math.abs(ey - D[1] * u), Math.abs(ez - D[2] * u))]); } }, L / n / 2 + tol);
    list?.sort((x, y) => x[0] - y[0]); onEdge.set(key, list); return list;
  };
  meshes.forEach((g, m) => {
    const id = Array.from(ids[m]), made = new Map(); let out, exact = false;
    const chain = (a, b) => { // the points on one side of a triangle, in its own direction, as vertices of this mesh
      const ia = id[a], ib = id[b], l = inside(ia, ib)?.filter((e) => !exact || e[2] < 2e-6); if (!l?.length) return []; const fwd = ia < ib, r = l.map(([u, q]) => { const t = fwd ? u : 1 - u, key = `${Math.min(a, b)},${Math.max(a, b)},${q}`; let v = made.get(key); if (v === undefined) { v = id.length; id.push(q); made.set(key, v); for (let k = 0; k < 3; k++) { g.p.push(xs[q * 3 + k]); g.n.push(g.n[a * 3 + k] + (g.n[b * 3 + k] - g.n[a * 3 + k]) * t); } for (let k = 0; k < 2; k++) g.uv.push(g.uv[a * 2 + k] + (g.uv[b * 2 + k] - g.uv[a * 2 + k]) * t); } return v; }); return fwd ? r : r.reverse();
    };
    const cut = (a, b, c, ab, bc, ca) => { // halve the busiest side until none has points left on it
      if (ab.length < bc.length || ab.length < ca.length) return bc.length >= ca.length ? cut(b, c, a, bc, ca, ab) : cut(c, a, b, ca, ab, bc);
      if (!ab.length) return void out.push(a, b, c); const h = ab.length >> 1, v = ab[h]; cut(a, v, c, ab.slice(0, h), [], ca); cut(v, b, c, ab.slice(h + 1), bc, []);
    };
    const flat = (a, b, c) => inside(id[a], id[b])?.some((e) => e[1] === id[c]) ?? false; // a sliver whose third corner lies on its own edge: its neighbours are split there, so it can go
    let list = g.i; for (let round = 0; round < 5; round++) { // new inner edges can themselves run through a corner, so go round again; the last rounds only split, and only at corners exactly on an edge
      exact = round > 2;
      out = []; for (let t = 0; t < list.length; t += 3) { const a = list[t], b = list[t + 1], c = list[t + 2]; if (id[a] === id[b] || id[b] === id[c] || id[c] === id[a]) continue; if (flat(a, b, c) || flat(b, c, a) || flat(c, a, b)) { if (!exact) continue; } cut(a, b, c, chain(a, b), chain(b, c), chain(c, a)); }
      list = out;
    }
    // corners no triangle uses any more are left out
    const at = new Int32Array(id.length).fill(-1), P = [], N3 = [], UV = []; let n = 0;
    g.i = list.map((v) => { if (at[v] < 0) { at[v] = n++; P.push(g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2]); N3.push(g.n[v * 3], g.n[v * 3 + 1], g.n[v * 3 + 2]); UV.push(g.uv[v * 2], g.uv[v * 2 + 1]); } return at[v]; });
    g.p = P; g.n = N3; g.uv = UV;
  });
}

export const area2 = (p) => p.reduce((s, a, k) => { const b = p[(k + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
export const ccw = (p) => (area2(p) < 0 ? [...p].reverse() : [...p]); // always a copy: callers reverse the result
export const rectPts = (r) => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
export const circle = (x, y, r, n = 48) => Array.from({ length: n }, (_, k) => [x + r * Math.cos((k / n) * 2 * Math.PI), y + r * Math.sin((k / n) * 2 * Math.PI)]);
