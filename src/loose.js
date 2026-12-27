// Small things that can be picked up, put down and thrown: how they fall, bounce, roll, stack, float and come to rest.
// Pure maths on the finished mesh, no browser needed, so the same code is tested in Node. Three.js axes: y up, z = -north.
import { Matrix4, Quaternion, Vector3 } from 'three';

const G = 9.81, STEP = 1 / 120, CELL = 0.25, LO = [-1, -0.3, -21], N = [100, 42, 90], UP = new Vector3(0, 1, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
const LEVEL = -0.012; // the meadow, wherever nothing else is

// What a thing is made of. heavy: kg per cubic metre of the space it takes up, air inside included. jump: how much of the speed it keeps when it bounces.
// grip: friction. roll: how fast rolling dies away, per second. glide: share of its weight that the air carries
const STUFF = { clay: [950, 0.22, 0.45, 1.6], glass: [900, 0.25, 0.35, 1.2], tin: [260, 0.22, 0.4, 1.4], iron: [1500, 0.08, 0.5, 2.5], wood: [320, 0.3, 0.5, 1.6], book: [650, 0.06, 0.6, 3], soft: [120, 0.05, 0.8, 4], fruit: [900, 0.3, 0.55, 1.1], rubber: [80, 0.7, 0.8, 0.3] };

// Everything that stands still, sorted into boxes of 25 cm, so that a falling cup looks only at the few triangles round it
export class Solids {
  constructor(h) {
    this.h = h; this.n = h.pos.length / 3; this.D = new DataView(h.rest); this.ready = false; const T = [], g = h.glass; // corners of every triangle; panes come after the house
    h.spans.forEach(([from, count, b, name], k) => { if (k === 0 || /^(take|door|hand|turn|water|rain|ruin|cloth)/.test(name ?? '')) return; const o = h.base[b]; for (let i = from; i < from + count; i++) T.push(h.ix[i] + o); }); this.panes = T.length / 3; for (const i of g[2]) T.push(this.n + i);
    this.T = Uint32Array.from(T); this.stamp = new Uint32Array(T.length / 3); this.now = 0; this.found = [];
  }
  at(v, o, k) { const n = this.n, p = v < n ? this.h.pos : this.h.glass[0], i = 3 * (v < n ? v : v - n); o[k] = p[i]; o[k + 1] = p[i + 1]; o[k + 2] = p[i + 2]; }
  tri(t, o) { for (let k = 0; k < 3; k++) this.at(this.T[3 * t + k], o, 3 * k); return o; }
  *build(piece = 6000) {
    const q = new Float32Array(9), count = this.T.length / 3, first = new Uint32Array(N[0] * N[1] * N[2] + 1), span = (t, f) => { this.tri(t, q); const a = [0, 0, 0], b = [0, 0, 0]; for (let k = 0; k < 3; k++) { a[k] = Math.max(0, Math.floor((Math.min(q[k], q[k + 3], q[k + 6]) - LO[k] - 1e-3) / CELL)); b[k] = Math.min(N[k] - 1, Math.floor((Math.max(q[k], q[k + 3], q[k + 6]) - LO[k] + 1e-3) / CELL)); } for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) f((z * N[1] + y) * N[0] + x); };
    for (let t = 0; t < count; t++) { span(t, (c) => { first[c + 1]++; }); if (t % piece === piece - 1) yield; } for (let c = 0; c < first.length - 1; c++) first[c + 1] += first[c]; const fill = first.slice(), list = new Uint32Array(first[first.length - 1]); yield;
    for (let t = 0; t < count; t++) { span(t, (c) => { list[fill[c]++] = t; }); if (t % piece === piece - 1) yield; } this.first = first; this.list = list; this.ready = true;
  }
  // the triangles that may touch a box, each once
  near(x0, y0, z0, x1, y1, z1) {
    const out = this.found; out.length = 0; if (!this.ready) return out; const s = ++this.now, a = [x0, y0, z0].map((v, k) => Math.max(0, Math.floor((v - LO[k]) / CELL))), b = [x1, y1, z1].map((v, k) => Math.min(N[k] - 1, Math.floor((v - LO[k]) / CELL)));
    for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) { const c = (z * N[1] + y) * N[0] + x; for (let i = this.first[c]; i < this.first[c + 1]; i++) { const t = this.list[i]; if (this.stamp[t] !== s) { this.stamp[t] = s; out.push(t); } } } return out;
  }
  // The first thing a straight look meets: how far off (d), which way its face looks (n, towards the eye), which triangle and where on it (t, u, v). The meadow counts, too
  // clear: looks through window panes
  ray(o, d, far, clear = false) {
    let best = far, hit = null; const q = (this.q ??= new Float32Array(9)), O = [o.x, o.y, o.z], V = [d.x, d.y, d.z]; if (V[1] < -1e-6) { const s = (LEVEL - O[1]) / V[1]; if (s > 0 && s < best) { best = s; hit = { d: s, n: [0, 1, 0], t: -1 }; } }
    if (!this.ready) return hit; let in0 = 0, out = best; for (let k = 0; k < 3; k++) { const i = 1 / (Math.abs(V[k]) < 1e-9 ? 1e-9 : V[k]), a = (LO[k] - O[k]) * i, b = (LO[k] + N[k] * CELL - O[k]) * i; in0 = Math.max(in0, Math.min(a, b)); out = Math.min(out, Math.max(a, b)); } if (in0 > out) return hit;
    const s = ++this.now, c = [0, 1, 2].map((k) => clamp(Math.floor((O[k] + V[k] * (in0 + 1e-5) - LO[k]) / CELL), 0, N[k] - 1)), go = V.map((v) => (v > 0 ? 1 : -1)), wide = V.map((v) => CELL / Math.max(1e-9, Math.abs(v))), next = [0, 1, 2].map((k) => (Math.abs(V[k]) < 1e-9 ? 1e9 : (LO[k] + (c[k] + (go[k] > 0 ? 1 : 0)) * CELL - O[k]) / V[k]));
    for (;;) {
      const m = (c[2] * N[1] + c[1]) * N[0] + c[0]; for (let i = this.first[m]; i < this.first[m + 1]; i++) { const t = this.list[i]; if (this.stamp[t] === s || (clear && t >= this.panes)) continue; this.stamp[t] = s; this.tri(t, q);
        const ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], bx = q[6] - q[0], by = q[7] - q[1], bz = q[8] - q[2], px = V[1] * bz - V[2] * by, py = V[2] * bx - V[0] * bz, pz = V[0] * by - V[1] * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-12) continue; const e = 1 / det, sx = O[0] - q[0], sy = O[1] - q[1], sz = O[2] - q[2], u = (sx * px + sy * py + sz * pz) * e; if (u < -1e-6 || u > 1.000001) continue; const rx = sy * az - sz * ay, ry = sz * ax - sx * az, rz = sx * ay - sy * ax, v = (V[0] * rx + V[1] * ry + V[2] * rz) * e; if (v < -1e-6 || u + v > 1.000001) continue; const w = (bx * rx + by * ry + bz * rz) * e; if (w < 1e-4 || w >= best) continue;
        best = w; const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz) || 1, f = nx * V[0] + ny * V[1] + nz * V[2] > 0 ? -1 / l : 1 / l; hit = { d: w, n: [nx * f, ny * f, nz * f], t, u, v }; }
      const k = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2; if (next[k] > Math.min(best, out)) return hit; c[k] += go[k]; if (c[k] < 0 || c[k] >= N[k]) return hit; next[k] += wide[k];
    }
  }
  // where the light that falls on this spot is written down: its place in the light picture, or null (meadow, panes)
  light(h) { if (!h || h.t < 0) return null; const c = [0, 1, 2].map((k) => this.T[3 * h.t + k]); if (c[0] >= this.n) return null; const L = (v, k) => this.D.getUint16(v * 16 + 8 + 2 * k, true) / 65535, w = [1 - h.u - h.v, h.u, h.v]; if (this.D.getUint8(c[0] * 16 + 5)) return [L(c[0], 0), L(c[0], 1)]; return [0, 1].map((k) => c.reduce((s, v, i) => s + w[i] * L(v, k), 0)); }
}

// One thing. p: its middle, R: how it is turned, v and w: how fast it moves and turns.
// state: 'home' (where it belongs, never touched), 'rest', 'free' (falling, rolling), 'held', 'way' (on its way to the hand, to a place or home)
class Body {
  constructor(t) {
    this.t = t; this.name = `take:${t.id}`; const S = t.size, [heavy, jump, grip, roll] = STUFF[t.stuff]; Object.assign(this, { jump, grip, roll, float: heavy < 1000 && !/clay|glass/.test(t.stuff), heavy }); this.c = t.p.clone(); this.p = t.p; this.at = this.c.clone(); /* its place at home: the duck's drifts with the water */ this.v = new Vector3(); this.w = new Vector3(); this.state = 'home'; this.calm = 0;
    // the shape: 0 ball, 1 round, 2 square. half: half its width, height and depth
    this.kind = S.length === 1 ? 0 : S.length - 1; this.hole = t.id === 'tyre' ? S[0] - S[1] : -1; this.half = this.kind === 0 ? [S[0], S[0], S[0]] : this.kind === 1 ? [S[0], S[1] / 2, S[0]] : [S[0] / 2, S[2] / 2, S[1] / 2]; this.r = t.r; const [a, b, c] = this.half, m = heavy * (this.kind === 0 ? (4 / 3) * Math.PI * a ** 3 : this.kind === 1 ? Math.PI * a * a * 2 * b : 8 * a * b * c); this.m = m;
    this.I = this.kind === 0 ? [0.5 * m * a * a, 0.5 * m * a * a, 0.5 * m * a * a] : this.kind === 1 ? [m * (a * a / 4 + b * b / 3), 0.5 * m * a * a, m * (a * a / 4 + b * b / 3)] : [(m * (b * b + c * c)) / 3, (m * (a * a + c * c)) / 3, (m * (a * a + b * b)) / 3];
    this.F = new Quaternion().setFromAxisAngle(UP, t.front + Math.PI / 2); if (t.up) this.F.premultiply(new Quaternion().setFromUnitVectors(UP, new Vector3(t.up[0], t.up[2], -t.up[1]))); this.back = this.F.clone().invert(); this.R = this.F.clone(); this.as = this.F.clone();
    // It touches the world with small balls set along its edges: enough of them that nothing pokes through, few enough for a phone
    const P = (this.balls = []); if (this.kind === 0) { this.s = a; P.push([0, 0, 0]); } else if (this.kind === 1) { const s = (this.s = Math.min(a * 0.3, b * 0.6, 0.03)), n = a > 0.2 ? 20 : 12, top = (t.top ?? 1) * a; for (const [y, r] of [[s - b, a - s], [b - s, Math.max(0, top - s)], ...(b > a * 1.3 ? [[b * 0.1, a - s]] : [])]) for (let k = 0; k < n; k++) { const f = (k / n) * 6.2832; P.push([r * Math.cos(f), y, r * Math.sin(f)]); } } else { const e = Math.min(b, a * 0.4, c * 0.4, 0.02), s = (this.s = b > 1.6 * e ? e : Math.min(b, a, c)), along = (l) => { const k = Math.max(2, Math.ceil((2 * (l - s)) / 0.09)); return Array.from({ length: k + 1 }, (_, i) => -(l - s) + (2 * (l - s) * i) / k); }, X = along(a), Z = along(c); for (const y of b > s ? [s - b, b - s] : [0]) for (const x of X) for (const z of Z) if (x === X[0] || x === X.at(-1) || z === Z[0] || z === Z.at(-1) || (Math.abs(x) < 0.05 && Math.abs(z) < 0.05)) P.push([x, y, z]); }
    this.rel = this.balls.map(() => new Vector3()); this.lit = null; this.pad = NONE; this.heard = 0; this.mark = 0; this.stood = new Vector3(); this.lay = new Quaternion();
  }
  // the matrix that takes the corners from where they were made to where the thing is now
  matrix(M) { const q = Q.copy(this.R).multiply(this.back); return M.makeRotationFromQuaternion(q).setPosition(this.p.x, this.p.y, this.p.z).multiply(M2.makeTranslation(-this.c.x, -this.c.y, -this.c.z)); }
  place() { for (let i = 0; i < this.balls.length; i++) { const b = this.balls[i]; this.rel[i].set(b[0], b[1], b[2]).applyQuaternion(this.R); } }
  // what a push at r, seen from the middle, does to the turning
  spin(o, r, j) { o.copy(r).cross(j).applyQuaternion(Q.copy(this.R).invert()); o.x /= this.I[0]; o.y /= this.I[1]; o.z /= this.I[2]; return o.applyQuaternion(this.R); }
  // half its extent along a direction u
  wide(u) { const q = a1.copy(u).applyQuaternion(Q.copy(this.R).invert()), [a, b, c] = this.half; return this.kind === 0 ? a : this.kind === 1 ? a * Math.hypot(q.x, q.z) + b * Math.abs(q.y) : a * Math.abs(q.x) + b * Math.abs(q.y) + c * Math.abs(q.z); }
  // how far a point is from the skin of this thing (inside: less than nothing), and which way is out
  skin(x, n) {
    const q = n.copy(x).sub(this.p); if (this.kind === 0) { const d = q.length(); q.divideScalar(d || 1); return d - this.half[0]; } q.applyQuaternion(Q.copy(this.R).invert()); const [a, b, c] = this.half; let d;
    if (this.kind === 1) { const l = Math.hypot(q.x, q.z), i = this.hole - l > l - a ? -1 : 1 /* a tyre has an inner side as well */, e = i < 0 ? this.hole - l : l - a, f = Math.abs(q.y) - b, s = Math.sign(q.y) || 1, x = l ? (i * q.x) / l : 1, z = l ? (i * q.z) / l : 0; if (e <= 0 && f <= 0) { if (e > f) { q.set(x, 0, z); d = e; } else { q.set(0, s, 0); d = f; } } else { const E = Math.max(0, e), F = Math.max(0, f); d = Math.hypot(E, F); q.set((x * E) / d, (s * F) / d, (z * E) / d); } }
    else { const e = [Math.abs(q.x) - a, Math.abs(q.y) - b, Math.abs(q.z) - c], s = [Math.sign(q.x) || 1, Math.sign(q.y) || 1, Math.sign(q.z) || 1], k = e[0] > e[1] ? (e[0] > e[2] ? 0 : 2) : e[1] > e[2] ? 1 : 2; if (e[k] <= 0) { q.set(k === 0 ? s[0] : 0, k === 1 ? s[1] : 0, k === 2 ? s[2] : 0); d = e[k]; } else { const E = e.map((v) => Math.max(0, v)); d = Math.hypot(...E); q.set((s[0] * E[0]) / d, (s[1] * E[1]) / d, (s[2] * E[2]) / d); } }
    q.applyQuaternion(this.R); return d;
  }
}
// The leaf of a door is a flat box that stands still for as long as it is looked at. M: where it has swung to
class Leaf extends Body {
  constructor(name, lo, hi) { super({ id: name, stuff: 'wood', size: [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]], p: new Vector3(...lo).add(new Vector3(...hi)).multiplyScalar(0.5), front: -Math.PI / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 }); this.leaf = true; this.name = name; this.balls = []; this.rel = []; this.jump = 0.2; }
  swing(M) { if (M) { this.p.copy(this.c).applyMatrix4(M); this.R.setFromRotationMatrix(M); } else { this.p.copy(this.c); this.R.copy(this.F); } }
  ray(o, d, far) { const q = Q.copy(this.R).invert(), p = a3.copy(o).sub(this.p).applyQuaternion(q), v = a4.copy(d).applyQuaternion(q); let t0 = 0, t1 = far; for (const [k, h] of [['x', this.half[0]], ['y', this.half[1]], ['z', this.half[2]]]) { if (Math.abs(v[k]) < 1e-9) { if (Math.abs(p[k]) > h) return far; continue; } const a = (-h - p[k]) / v[k], b = (h - p[k]) / v[k]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } return t0 <= t1 && t0 > 0 ? t0 : far; }
}
// Where the balls P of a thing at (cx, cy, cz) touch the n faces in X: into HIT, five numbers each (which ball, the way out, how deep). The one loop that has to be fast: numbers only, in a function of its own
const HIT = new Float64Array(5 * 600);
function meet(X, n, P, cx, cy, cz, r, s, deepest) {
  const S1 = s + 0.001 /* a millimetre early: so what lies still keeps touching */, m = P.length; let hits = 0;
  for (let f = 0, end = n * 20; f < end; f += 20) {
    const x = cx - X[f], y = cy - X[f + 1], z = cz - X[f + 2]; let nx = X[f + 9], ny = X[f + 10], nz = X[f + 11], side = x * nx + y * ny + z * nz; if (side > r || side < -r) continue; if (side < 0) { nx = -nx; ny = -ny; nz = -nz; side = -side; } // the face looks towards the middle of the thing: whatever has got to its far side is pushed back
    const gx = cx - X[f + 16], gy = cy - X[f + 17], gz = cz - X[f + 18], w = X[f + 19] + S1 - deepest, far = w + r; if (gx * gx + gy * gy + gz * gz > far * far) continue;
    for (let i = 0; i < m; i += 3) {
      const qx = P[i], qy = P[i + 1], qz = P[i + 2], d = side + qx * nx + qy * ny + qz * nz; if (d > S1 || d < deepest) continue; const ox = gx + qx, oy = gy + qy, oz = gz + qz; if (ox * ox + oy * oy + oz * oz > w * w) continue;
      const px = x + qx, py = y + qy, pz = z + qz, ax = X[f + 3], ay = X[f + 4], az = X[f + 5], bx = X[f + 6], by = X[f + 7], bz = X[f + 8], d11 = X[f + 12], d12 = X[f + 13], d22 = X[f + 14], den = X[f + 15], e1 = px * ax + py * ay + pz * az, e2 = px * bx + py * by + pz * bz, u = (d22 * e1 - d12 * e2) / den, v = (d11 * e2 - d12 * e1) / den; let hx = nx, hy = ny, hz = nz, deep = s - d;
      if (u < 0 || v < 0 || u + v > 1) { // beside the face: its nearest edge or corner
        if (d < 0) continue; let best = S1 * S1; deep = -1;
        for (let k = 0; k < 3; k++) { const o = k === 2 ? 1 : 0, ex = k === 0 ? ax : k === 1 ? bx : bx - ax, ey = k === 0 ? ay : k === 1 ? by : by - ay, ez = k === 0 ? az : k === 1 ? bz : bz - az, tx = px - o * ax, ty = py - o * ay, tz = pz - o * az, l = ex * ex + ey * ey + ez * ez, t = l > 0 ? Math.min(1, Math.max(0, (tx * ex + ty * ey + tz * ez) / l)) : 0, vx = tx - t * ex, vy = ty - t * ey, vz = tz - t * ez, q = vx * vx + vy * vy + vz * vz; if (q < best && q > 1e-12) { best = q; const h = 1 / Math.sqrt(q); hx = vx * h; hy = vy * h; hz = vz * h; deep = s - q * h; } }
        if (deep === -1) continue;
      }
      if (hits < 600) { const o = 5 * hits++; HIT[o] = i / 3; HIT[o + 1] = hx; HIT[o + 2] = hy; HIT[o + 3] = hz; HIT[o + 4] = deep; }
    }
  } return hits;
}
// middle and radius of a ball round a face
const ring = (q) => { const x = (q[0] + q[3] + q[6]) / 3, y = (q[1] + q[4] + q[7]) / 3, z = (q[2] + q[5] + q[8]) / 3; return [x, y, z, Math.sqrt(Math.max((q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2, (q[3] - x) ** 2 + (q[4] - y) ** 2 + (q[5] - z) ** 2, (q[6] - x) ** 2 + (q[7] - y) ** 2 + (q[8] - z) ** 2))]; };
const Q = new Quaternion(), DOWN = new Vector3(0, -1, 0), NONE = new Float32Array(0), M2 = new Matrix4(), a1 = new Vector3(), a2 = new Vector3(), a3 = new Vector3(), a4 = new Vector3(), a5 = new Vector3(), tri = new Float32Array(9);

export class Loose {
  // things: those of kind 'take' (p: middle, three.js axes). knock(body, speed): something hit something
  constructor(house, things, knock = () => {}, solid = new Solids(house)) { this.solid = solid; this.bodies = things.map((t) => new Body(t)); this.by = Object.fromEntries(this.bodies.map((b) => [b.t.id, b])); this.held = null; this.knock = knock; this.left = 0; this.t = 0; this.pool = null; this.changed = new Set(this.bodies); this.moved = false; this.leaves = []; }
  get out() { return this.bodies.some((b) => b.state !== 'home'); }

  doors(list) { this.leaves = list.map(([name, lo, hi]) => new Leaf(name, lo, hi)); }
  swing(name, M) { const l = this.leaves.find((q) => q.name === name); if (!l) return; l.swing(M); for (const b of this.bodies) if (b.state === 'rest' && l.skin(b.p, a3) < b.r) this.wake(b); }

  // ---- light and shadow -------------------------------------------------------------------------------
  // What a place does to a thing, and the thing to the place. Every part of the house has its light written down. A thing that has been carried off takes the light of what lies under it
  // for its upper side, and of what hangs over it for its lower side: that is where that light goes. lit: [under it before, now], [over it before, now], [share of its own light, how far each change has come]
  shade(b, dt = 0, sun = null) {
    const S = this.solid; if (!S.ready) return; const D = S.ray(b.p, DOWN, 12), out = []; if (b.state === 'home') b.lit = null; else { const L = (b.lit ??= { a: null, b: null, k: [1, 1, 1] }), U = S.ray(b.p, UP, 12, true), near = clamp(1 - b.p.distanceTo(b.at) / 0.5, 0, 1) * clamp(2 * Math.abs(b.R.dot(b.as)) - 1, 0, 1); L.k[0] = near;
      for (const [n, h, k] of [['a', D, 1], ['b', U, 2]]) { const p = S.light(h) ?? [-1, -1], q = L[n]; if (!q) { L[n] = [...p, ...p]; continue; } L.k[k] = Math.min(1, L.k[k] + dt * 5); if (Math.abs(p[0] - q[2]) + Math.abs(p[1] - q[3]) > 0.004) { if (L.k[k] > 0.5) { q[0] = q[2]; q[1] = q[3]; L.k[k] = 0; } } q[2] = p[0]; q[3] = p[1]; } }
    // Close to a thing less of the light from all round arrives. Seen from the table, the thing is a wall of its own height: at distance d it hides the share asin(R/(R+d))/π · (1 − d/√(d²+H²))
    const tall = b.wide(UP), lift = D ? D.d - tall : 9; if (lift < 1.2) { const X = new Vector3(), Y = new Vector3(), upright = b.kind === 1 && Math.abs(a2.copy(UP).applyQuaternion(Q.copy(b.R).invert()).y) > 0.9; if (b.kind === 0 || upright) X.set(1, 0, 0); else { let most = -1; for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { a2.set(...e).applyQuaternion(b.R); a2.y = 0; const l = a2.length(); if (l > most) { most = l; X.copy(a2).divideScalar(l || 1); } } } Y.crossVectors(UP, X); const w = b.wide(X), v = b.wide(Y), H = 2 * tall, reach = clamp(1.5 * H + Math.max(0, lift), 0.04, 0.35); this.drape(out, b.p, DOWN, D.d, X, Y, w + reach, v + reach, [w, v, b.kind === 0 || upright ? Math.min(w, v) : 0.004, H, Math.max(0, lift)]); }
    // Its shadow in the sun while it moves; once it lies still it is part of the shadow picture like everything else
    if (sun && /free|held|way/.test(b.state) && !S.ray(b.p, a5.copy(sun), 40, true)) { const down = a5.copy(sun).negate(), h = S.ray(b.p, down, 12, true); if (h) { const X = new Vector3().crossVectors(UP, down).normalize(), Y = new Vector3().crossVectors(down, X), w = b.wide(X), v = b.wide(Y), soft = 0.006 + h.d * 0.0093; this.drape(out, b.p, down.clone(), h.d, X, Y, w + soft, v + soft, [w, v, soft, -1, 0]); } }
    b.pad = Float32Array.from(out);
  }
  // Lays a square across whatever there is round the place that a look from p along d meets at distance far, cut to the edges of what it lies on: ten numbers per corner
  drape(out, p, d, far, X, Y, w, v, K) {
    const s = d === DOWN ? Math.max(w, v) : Math.max(w, v) * 1.6, q = a2.copy(p).addScaledVector(d, far), x = q.x, y = q.y, z = q.z, sunny = K[3] < 0, tris = [...this.solid.near(x - s, y - (sunny ? s : 0.06), z - s, x + s, y + (sunny ? s : 0.05), z + s)]; let count = 0;
    for (const t of tris) { if (t >= this.solid.panes) continue; this.solid.tri(t, tri); const nx = (tri[4] - tri[1]) * (tri[8] - tri[2]) - (tri[5] - tri[2]) * (tri[7] - tri[1]), ny = (tri[5] - tri[2]) * (tri[6] - tri[0]) - (tri[3] - tri[0]) * (tri[8] - tri[2]), nz = (tri[3] - tri[0]) * (tri[7] - tri[1]) - (tri[4] - tri[1]) * (tri[6] - tri[0]), l = Math.hypot(nx, ny, nz); if (l < 1e-9 || Math.abs(nx * d.x + ny * d.y + nz * d.z) < 0.3 * l) continue; const f = (nx * d.x + ny * d.y + nz * d.z > 0 ? -0.0008 : 0.0008) / l;
      let P = [0, 3, 6].map((k) => { const ex = tri[k] - p.x, ey = tri[k + 1] - p.y, ez = tri[k + 2] - p.z; return [tri[k] + nx * f, tri[k + 1] + ny * f, tri[k + 2] + nz * f, ex * X.x + ey * X.y + ez * X.z, ex * Y.x + ey * Y.y + ez * Y.z, ex * d.x + ey * d.y + ez * d.z - far]; });
      const lo = sunny ? -0.3 : -0.045, hi = sunny ? 0.3 : 0.055; for (const [k, g, m] of [[3, 1, w], [3, -1, w], [4, 1, v], [4, -1, v], [5, 1, hi], [5, -1, -lo]]) { const R = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = m - g * a[k], db = m - g * b[k]; if (da >= 0) R.push(a); if (da * db < 0) { const e = da / (da - db); R.push(a.map((c, j) => c + e * (b[j] - c))); } } P = R; if (P.length < 3) break; }
      if (P.length < 3) continue; if (++count > 220) return; for (let i = 1; i < P.length - 1; i++) for (const c of [P[0], P[i], P[i + 1]]) out.push(c[0], c[1], c[2], c[3], c[4], ...K); }
    if (!sunny && d === DOWN && y < LEVEL + 0.02) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) out.push(x + X.x * w * a + Y.x * v * b, LEVEL + 0.001, z + X.z * w * a + Y.z * v * b, a * w, b * v, ...K);
  }

  // ---- hand -------------------------------------------------------------------------------------------
  take(b, cam) { if (this.held) this.home(this.held); this.release(b); this.held = b; this.go(b, null); b.state = 'way'; b.turn = cam.quaternion.clone().invert().multiply(b.R); this.moved = true; }
  // whatever lay on it or leaned against it falls
  release(b) { for (const o of this.bodies) if (o !== b && /home|rest/.test(o.state) && o.p.distanceTo(b.p) < o.r + b.r + 0.03 && o.p.y > b.p.y - 0.02 && !(o.t.id === 'duck')) this.wake(o); }
  wake(b) { if (b.state === 'free') return; b.state = 'free'; b.calm = 0; b.mark = 0; b.v.set(0, 0, 0); b.w.set(0, 0, 0); this.moved = true; }
  go(b, to) { b.from = b.p.clone(); b.rot = b.R.clone(); b.way = 0; b.to = to; b.mark = 0; }
  // Where the hand is: in front of the eyes, to the right and a little low, clear of the buttons, so near that the thing is seen well, but never inside a wall
  reach(b, cam) { const t = Math.tan((cam.fov * Math.PI) / 360), D = clamp(b.r / ((cam.aspect > 1 ? 0.32 : 0.23) * t), 0.3, 1.3), v = a1.set((cam.aspect > 1 ? 0.3 : 0.1) * cam.aspect * t, (cam.aspect > 1 ? -0.1 : -0.25) * t, -1).multiplyScalar(D).applyQuaternion(cam.quaternion), l = v.length(), h = this.solid.ray(cam.position, a2.copy(v).divideScalar(l), l + b.r); return v.multiplyScalar(h ? Math.max(0.2, h.d - b.r) / l : 1).add(cam.position); }
  // the finger slides over it: it turns as if the finger rolled it
  roll(dx, dy) { if (this.held) this.held.turn.premultiply(Q.setFromAxisAngle(a1.set(dy, dx, 0).normalize(), Math.hypot(dx, dy) * 0.011)); }
  // Is the finger on it? size: how much of the picture's height one unit at distance one takes up
  under(o, d) { const b = this.held; if (!b) return false; const v = a1.copy(b.p).sub(o), k = v.dot(d); return k > 0 && Math.sqrt(Math.max(0, v.lengthSq() - k * k)) < b.r * 0.9 + 0.03 * k; }
  // The finger points somewhere: near by, on something level, it is put down there; anywhere else it is thrown there. Returns what was done
  give(o, d) {
    const b = this.held; if (!b) return null; let h = this.solid.ray(o, d, 14), on = null; for (const l of this.leaves) { const t = l.ray(o, d, h ? h.d : 14); if (t < (h ? h.d : 14)) h = { d: t, n: [0, 0, 0], t: -1 }; }
    for (const q of this.bodies) if (q !== b && /home|rest/.test(q.state)) { const v = a1.copy(q.p).sub(o), k = v.dot(d); if (k > 0.2 && k - q.r < (h ? h.d : 14) && Math.sqrt(Math.max(0, v.lengthSq() - k * k)) < q.wide(d.y < -0.8 ? EAST : UP) + 0.012 * k) { h = { d: k, n: [0, 0, 0], t: -1 }; on = q; } } // another thing: whatever is flat and near gets this one put on top, anything else is thrown at
    const yaw = 2 * Math.atan2(b.R.y, b.R.w) || 0; this.held = null; this.left = 0;
    if (on && h.d < 2.6 && on.kind === 2 && b.kind !== 0 && a1.copy(UP).applyQuaternion(on.R).y > 0.98 && on.half[1] < 0.12) { this.go(b, { p: new Vector3(on.p.x, on.p.y + on.half[1] + b.half[1] + 0.004, on.p.z), R: new Quaternion().setFromAxisAngle(UP, yaw) }); b.state = 'way'; return 'put'; }
    if (h && h.d < 2.6 && h.n[1] > 0.7) { const R = new Quaternion().setFromAxisAngle(UP, yaw), p = new Vector3(o.x + d.x * h.d, o.y + d.y * h.d, o.z + d.z * h.d); p.y += b.half[1] + 0.004; this.go(b, { p, R }); b.state = 'way'; return 'put'; }
    const far = h ? Math.max(0.6, h.d - 0.02) : 12, at = a2.set(o.x + d.x * far, o.y + d.y * far, o.z + d.z * far).sub(b.p), l = at.length(), t = Math.max(0.12, l / clamp(3.4 + l * 0.55, 4, 7.5)); b.state = 'free'; b.calm = 0; b.v.copy(at).divideScalar(t); b.v.y += 0.5 * G * (b.t.id === 'plane' ? 0.3 : 1) * t; b.w.set(b.v.z, 0, -b.v.x).multiplyScalar(b.t.id === 'plane' ? 0 : b.kind === 0 ? 1.6 : 0.7).applyAxisAngle(UP, 0.3); this.moved = true; return 'throw';
  }
  home(b) { if (!b) return; if (b === this.held) this.held = null; if (b.state === 'home') return; this.release(b); this.go(b, { p: b.at, R: b.as, home: true }); b.state = 'way'; this.moved = true; }
  // everything back to its place at once
  tidy() { this.held = null; for (const b of this.bodies) if (b.state !== 'home') { b.p.copy(b.at); b.R.copy(b.as); this.settle(b, 'home'); } }
  settle(b, state) { b.state = state; b.v.set(0, 0, 0); b.w.set(0, 0, 0); this.moved = true; if (state === 'home') b.lit = null; this.changed.add(b); }

  // ---- time -------------------------------------------------------------------------------------------
  // The water in the bath has risen or sunk to height y: what swims in it goes along
  tide(y) { if (!this.pool) return; this.pool.y = y; for (const b of this.bodies) if (b.state === 'rest' && b.wet) this.wake(b); }
  // cam: where the eyes are. walker: whoever walks into a ball kicks it out of the way. Returns true while something moves
  step(dt, cam, walker = null) {
    let busy = false; this.t += dt; if (walker) for (const b of this.bodies) if (b.kind === 0 && b !== this.held && b.state !== 'way' && walker.speed > 0.4) { const f = walker.pos, x = b.p.x - f.x, z = b.p.z - f.z, l = Math.hypot(x, z) || 1; if (l < 0.24 + b.r && b.p.y > f.y - 0.05 && b.p.y < f.y + 0.4) { this.wake(b); const s = walker.speed * 1.5 + 0.6; b.v.set((x / l) * s, 0.35 * s, (z / l) * s); this.knock(b, s * 0.5); } }
    for (const b of this.bodies) if (b.state === 'way' || b.state === 'held') {
      const hand = b === this.held, p = hand ? this.reach(b, cam) : b.to.p, R = hand ? a5R.copy(cam.quaternion).multiply(b.turn) : b.to.R; if (b.state === 'held') { if (b.p.distanceToSquared(p) > 1e-10 || Math.abs(b.R.dot(R)) < 1 - 1e-9) busy = true; b.p.copy(p); b.R.copy(R); this.changed.add(b); continue; }
      busy = true; b.way = Math.min(1, b.way + dt / (hand ? 0.32 : clamp(0.22 + 0.12 * b.from.distanceTo(p), 0.3, 1))); const k = ease(b.way); a3.copy(b.from).lerp(p, k); if (!hand) a3.y += Math.sin(k * Math.PI) * 0.05; b.p.copy(a3); b.R.copy(b.rot).slerp(R, k); this.changed.add(b); if (b.way < 1) continue; if (hand) b.state = 'held'; else if (b.to.home) this.settle(b, 'home'); else { b.state = 'free'; b.calm = 0; b.v.set(0, -0.05, 0); b.w.set(0, 0, 0); }
    }
    for (const b of this.bodies) if (b.state === 'rest' && b.lit && Math.min(b.lit.k[1], b.lit.k[2]) < 1) { this.changed.add(b); busy = true; } const free = this.bodies.filter((b) => b.state === 'free'); if (!free.length) { this.left = 0; return busy; } if (!this.solid.ready) return true; this.left = Math.min(0.05, this.left + dt); while (this.left >= STEP) { this.left -= STEP; for (const b of this.bodies) if (b.state === 'free') this.fall(b, STEP); } for (const b of free) this.changed.add(b); return true;
  }
  // The faces round a thing, with all that does not change worked out once; kept until it has moved on by 10 cm
  faces(b, r) {
    const F = (b.F0 ??= { x: new Float32Array(20 * 256), n: 0, at: new Vector3(1e9, 0, 0) }); if (F.at.distanceTo(b.p) < 0.1) return F; const m = r + 0.1, { x: px, y: py, z: pz } = F.at.copy(b.p); F.n = 0; for (const t of this.solid.near(px - m, py - m, pz - m, px + m, py + m, pz + m)) { const q = this.solid.tri(t, tri); let out = false; for (let k = 0; k < 3; k++) { const c = k === 0 ? px : k === 1 ? py : pz; if (Math.min(q[k], q[k + 3], q[k + 6]) > c + m || Math.max(q[k], q[k + 3], q[k + 6]) < c - m) out = true; } if (out) continue;
      const ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], bx = q[6] - q[0], by = q[7] - q[1], bz = q[8] - q[2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz); if (l < 1e-10 || Math.abs((px - q[0]) * nx + (py - q[1]) * ny + (pz - q[2]) * nz) > m * l) continue; if (F.x.length < 20 * (F.n + 1)) { const x = new Float32Array(F.x.length * 2); x.set(F.x); F.x = x; } const d11 = ax * ax + ay * ay + az * az, d12 = ax * bx + ay * by + az * bz, d22 = bx * bx + by * by + bz * bz; F.x.set([q[0], q[1], q[2], ax, ay, az, bx, by, bz, nx / l, ny / l, nz / l, d11, d12, d22, d11 * d22 - d12 * d12, ...ring(q)], 20 * F.n++); } return F;
  }
  // one short moment of one thing
  fall(b, h) {
    const S = this.solid, W = this.pool, glider = b.t.id === 'plane'; b.v.y -= G * h * (glider ? 0.3 : 1); { const l = b.v.length(); if (l > 12) b.v.multiplyScalar(12 / l); const u = b.w.length(); if (u > 40) b.w.multiplyScalar(40 / u); } b.v.multiplyScalar(1 - 0.05 * h);
    if (W && W.y > W.floor && b.p.x > W.x0 && b.p.x < W.x1 && b.p.z > W.z0 && b.p.z < W.z1) { const deep = clamp((W.y - b.p.y + b.half[1]) / (2 * b.half[1]), 0, 1); if (deep > 0) { b.v.y += G * h * deep * (b.float ? 1000 / Math.max(250, b.heavy) : 0.5); const k = Math.exp(-h * deep * (b.float ? 7 : 3)); b.v.multiplyScalar(k); b.w.multiplyScalar(k); if (b.t.id === 'duck') b.w.addScaledVector(a1.set(0, 1, 0).applyQuaternion(b.R).cross(UP), 40 * h * deep); if (b.v.y < -1.2 && !b.wet) this.knock(b, 2, 'water'); b.wet = true; } else b.wet = false; }
    b.place(); const r = b.r + 0.02, F = this.faces(b, r), X = F.x, C = [], S1 = b.s + 0.001 /* a millimetre early: so what lies still keeps touching */, deepest = -0.03 - 1.5 * h * b.v.length(); let hard = 0;
    const add = (i, n, deep, o, at) => { if (!o) for (const c of C) if (c.i === i && c.n.dot(n) > 0.94) { /* the many small faces of something round all say the same: the deepest is enough */ if (deep > c.deep) { c.deep = deep; c.n.copy(n); c.r.copy(b.rel[i]).addScaledVector(n, -b.s); } return; } const c = { i: o ? -1 : i, r: at ?? b.rel[i].clone().addScaledVector(n, -b.s), n: n.clone(), deep, o, j: 0, f: 0, g: 0 }; c.ro = o ? c.r.clone().add(b.p).sub(o.p) : null; C.push(c); };
    { const P = (b.set ??= new Float64Array(3 * b.rel.length)); b.rel.forEach((q, i) => { P[3 * i] = q.x; P[3 * i + 1] = q.y; P[3 * i + 2] = q.z; }); const n = meet(X, F.n, P, b.p.x, b.p.y, b.p.z, r, b.s, deepest); for (let k = 0; k < n; k++) add(HIT[5 * k], a1.set(HIT[5 * k + 1], HIT[5 * k + 2], HIT[5 * k + 3]), HIT[5 * k + 4]); }
    if (b.p.y - r < LEVEL) for (let i = 0; i < b.rel.length; i++) { const d = b.p.y + b.rel[i].y - LEVEL; if (d < S1) add(i, UP, b.s - d); }
    for (const o of this.bodies.concat(this.leaves)) { if (o === b || o.state === 'held' || o.state === 'way' || (o.t.id === 'duck' && o.state === 'home') || b.p.distanceTo(o.p) > b.r + o.r) continue; o.place(); const was = C.length; for (let i = 0; i < b.rel.length; i++) { const d = o.skin(a2.copy(b.p).add(b.rel[i]), a3); if (d < S1 && d > -b.s * 3) add(i, a3, b.s - d, o); } for (let i = 0; i < o.rel.length; i++) { const d = b.skin(a2.copy(o.p).add(o.rel[i]), a3); if (d < o.s + 0.001 && d > -o.s * 3) { const n = a4.copy(a3).negate(); add(i, n, o.s - d, o, o.rel[i].clone().add(o.p).sub(b.p).addScaledVector(a3, -o.s)); } } if (C.length > was && o.state !== 'free' && !o.leaf) { const c = C[was], u = -a2.copy(b.v).add(a4.copy(b.w).cross(c.r)).dot(c.n); if (u > 0.12) this.wake(o); } }
    if (C.length > 28) { C.sort((p, q) => q.deep - p.deep); C.length = 28; }
    // pushes that keep it out of what it touches: the same few contacts gone through again and again, until they agree
    for (const c of C) { const T = Math.abs(c.n.y) < 0.9 ? UP : EAST; c.t1 = new Vector3().crossVectors(c.n, T).normalize(); c.t2 = new Vector3().crossVectors(c.n, c.t1); const m = (d) => 1 / (1 / b.m + b.spin(a2, c.r, d).cross(c.r).dot(d) + (c.o?.state === 'free' ? 1 / c.o.m + c.o.spin(a3, c.ro, d).cross(c.ro).dot(d) : 0)); c.mn = m(c.n); c.m1 = m(c.t1); c.m2 = m(c.t2); const u = this.speed(b, c).dot(c.n); c.want = u < -0.35 ? -u * (c.o ? Math.max(b.jump, c.o.jump) : b.jump) : 0; hard = Math.max(hard, -u); }
    for (let k = 0; k < 8; k++) for (const c of C) { let u = this.speed(b, c), j = Math.max(0, c.j + (c.want - u.dot(c.n)) * c.mn); this.push(b, c, c.n, j - c.j); c.j = j; const most = b.grip * c.j; u = this.speed(b, c); j = clamp(c.f - u.dot(c.t1) * c.m1, -most, most); this.push(b, c, c.t1, j - c.f); c.f = j; j = clamp(c.g - this.speed(b, c).dot(c.t2) * c.m2, -most, most); this.push(b, c, c.t2, j - c.g); c.g = j; }
    if (hard > 0.45 && this.t - b.heard > 0.07) { b.heard = this.t; this.knock(b, hard); } if (C.length) { const u = b.w.length(); b.w.multiplyScalar(u ? Math.max(0, Math.exp(-h * b.roll) - (0.9 * h) / u) : 0); /* a brake that grows with the speed, and one that does not: so everything stops in the end */ if (b.kind === 0) { b.v.x *= Math.exp(-h * b.roll); b.v.z *= Math.exp(-h * b.roll); } }
    // A fast thing could pass through a thin one between two moments: its middle is never allowed to get past the first face in its way
    const l = b.v.length(), go = l * h; let k = 1; if (go > b.s * 0.5) { const hit = S.ray(b.p, a2.copy(b.v).divideScalar(l), go + b.s); let first = hit ? hit.d : 9; for (const o of this.leaves) if (o.p.distanceTo(b.p) < o.r + go) first = Math.min(first, o.ray(b.p, s1.copy(b.v).divideScalar(l), 9)); if (first - b.s * 0.5 < go) k = Math.max(0, first - b.s * 0.5) / go; } b.p.addScaledVector(b.v, h * k); a2.set(0, 0, 0); let deep = 0; for (const c of C) { const d = c.deep - 0.0008 - a2.dot(c.n); if (d > 0) a2.addScaledVector(c.n, d * 0.35); deep = Math.max(deep, c.deep); } b.p.add(a2);
    { const w = b.w, t = 0.5 * h, q = b.R, x = q.x, y = q.y, z = q.z, s = q.w; q.x += t * (w.x * s + w.y * z - w.z * y); q.y += t * (w.y * s + w.z * x - w.x * z); q.z += t * (w.z * s + w.x * y - w.y * x); q.w += t * (-w.x * x - w.y * y - w.z * z); q.normalize(); }
    // at rest when it has hardly moved for a third of a second. Lost under the ground or far out: back home
    const wet = b.wet && b.float; b.calm = (C.length || wet) && b.v.length() < (wet ? 0.03 : 0.06) && b.w.length() * b.r < 0.055 ? b.calm + h : 0; if (this.t - b.mark > 1.2 || this.t < b.mark) { if (b.mark && b.p.distanceTo(b.stood) < 0.006 && Math.abs(b.R.dot(b.lay)) > 0.9998) b.calm = 1; b.mark = this.t; b.stood.copy(b.p); b.lay.copy(b.R); } /* trembling on an edge and getting nowhere for a whole second is rest as well */ if (b.calm > 0.35) this.settle(b, 'rest'); else if (b.p.y < -2 || Math.abs(b.p.x - 10) > 70 || Math.abs(b.p.z + 9) > 70) { b.p.copy(b.at); b.R.copy(b.as); this.settle(b, 'home'); }
  }
  speed(b, c) { const u = s1.copy(b.w).cross(c.r).add(b.v); if (c.o?.state === 'free') u.sub(s2.copy(c.o.w).cross(c.ro)).sub(c.o.v); return u; }
  push(b, c, d, j) { if (!j) return; const p = s1.copy(d).multiplyScalar(j); b.v.addScaledVector(p, 1 / b.m); b.w.add(b.spin(s2, c.r, p)); if (c.o?.state === 'free') { c.o.v.addScaledVector(p, -1 / c.o.m); c.o.w.sub(c.o.spin(s2, c.ro, p)); } }
}
const s1 = new Vector3(), s2 = new Vector3(), EAST = new Vector3(1, 0, 0), a5R = new Quaternion();
