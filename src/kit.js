// Shapes for things people live with: boxes with softened edges, turned pots, bent tubes, cushions, hanging cloth.
// Works in blueprint axes through a stack of placements. Large flat faces get their own patch in the light picture ('furn'),
// everything smaller is lit corner by corner ('small'). An edge that catches the light needs no extra corners: the narrow
// strip along it borrows the directions of the two faces it joins, so it shades as if it were round.
const DEG = Math.PI / 180, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((k) => k / l); }, sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const GRID = 2000; // corners sit on a half-millimetre grid, which keeps the file small

export class Kit {
  // mesh(finish, role, group): where triangles go. col: what the body bumps into
  constructor(mesh, col) { this.mesh = mesh; this.col = col; this.M = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]; this.group = 'house'; this.seed = 7; this.lines = []; this.things = []; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  P(p) { return this.M.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3]); }
  D(n) { return this.M.map((r) => r[0] * n[0] + r[1] * n[1] + r[2] * n[2]); }
  // runs fn with the origin moved to x, y, z and turned: rz about the upright, then rx and ry (degrees)
  at(x, y, z, rz, fn, rx = 0, ry = 0) {
    const old = this.M, c = [rx, ry, rz].map((a) => Math.cos(a * DEG)), s = [rx, ry, rz].map((a) => Math.sin(a * DEG)), mul = (A, B) => A.map((r) => [0, 1, 2, 3].map((k) => r[0] * B[0][k] + r[1] * B[1][k] + r[2] * B[2][k] + (k === 3 ? r[3] : 0)));
    const Rx = [[1, 0, 0, 0], [0, c[0], -s[0], 0], [0, s[0], c[0], 0]], Ry = [[c[1], 0, s[1], 0], [0, 1, 0, 0], [-s[1], 0, c[1], 0]], Rz = [[c[2], -s[2], 0, x], [s[2], c[2], 0, y], [0, 0, 1, z]]; this.M = mul(old, mul(Rz, mul(Ry, Rx))); fn(this); this.M = old; return this;
  }
  v(m, p, n, uv) { const q = this.P(p).map((c) => Math.round(c * GRID) / GRID); return m.vert(q, unit(this.D(n)), uv[0], uv[1]); }
  // a triangle, turned so that it faces the way its corners do
  tri(m, a, b, c) { const at = (v, l) => [l[3 * v], l[3 * v + 1], l[3 * v + 2]], [A, B, C] = [a, b, c].map((v) => at(v, m.p)), n = cross(sub(B, A), sub(C, A)); if (Math.hypot(...n) < 1e-10) return; const s = [a, b, c].reduce((t, v) => t.map((w, k) => w + m.n[3 * v + k]), [0, 0, 0]); dot(n, s) >= 0 ? m.i.push(a, b, c) : m.i.push(a, c, b); }
  quad(m, a, b, c, d) { this.tri(m, a, b, c); this.tri(m, a, c, d); }

  // Box from corner to corner with edges softened over r metres. no: faces left out ('-z' for the one on the floor)
  box(mat, x0, y0, z0, x1, y1, z1, { r = 0.006, no = '', grain = -1, flat = true } = {}) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1], d = sub(hi, lo); if (Math.min(...d) < 1e-4) return this; r = Math.min(r, Math.min(...d) * 0.45); const s = this.mesh(mat, 'small', this.group), big = this.mesh(mat, 'furn', this.group), off = [this.rnd() * 3, this.rnd() * 3], id = {}, long = grain >= 0 ? grain : d.indexOf(Math.max(...d));
    const pos = (c, a) => [0, 1, 2].map((k) => (c[k] ? hi[k] - (k === a ? 0 : r) : lo[k] + (k === a ? 0 : r))), nor = (c, a) => [0, 1, 2].map((k) => (k === a ? (c[k] ? 1 : -1) : 0)), uv = (p, a) => { let [u, w] = [0, 1, 2].filter((k) => k !== a); if (w === long) [u, w] = [w, u]; return [p[u] + off[0], p[w] + off[1]]; };
    const vert = (c, a, m = s) => { const key = `${c}${a}`; if (m !== s) { const p = pos(c, a); return this.v(m, p, nor(c, a), uv(p, a)); } return (id[key] ??= this.v(m, pos(c, a), nor(c, a), uv(pos(c, a), a))); }, skip = (a, h) => no.includes(`${h ? '+' : '-'}${'xyz'[a]}`);
    for (let a = 0; a < 3; a++) { const [b, c] = [(a + 1) % 3, (a + 2) % 3], ring = (h) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const q = [0, 0, 0]; q[a] = h; q[b] = i; q[c] = j; return q; });
      for (const h of [0, 1]) if (!skip(a, h)) { const m = flat && d[b] * d[c] > 0.09 && Math.min(d[b], d[c]) > 0.16 ? big : s; this.quad(m, ...ring(h).map((q) => vert(q, a, m))); }
      for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const q = [0, 1].map((h) => { const t = [0, 0, 0]; t[a] = h; t[b] = i; t[c] = j; return t; }); if (skip(b, i) || skip(c, j)) continue; this.quad(s, vert(q[0], b), vert(q[1], b), vert(q[1], c), vert(q[0], c)); } }
    for (let k = 0; k < 8; k++) { const c = [k & 1, (k >> 1) & 1, k >> 2]; if (![0, 1, 2].some((a) => skip(a, c[a]))) this.tri(s, vert(c, 0), vert(c, 1), vert(c, 2)); }
    return this;
  }
  // A thin strip lit through a patch along its whole length: skirting, ledges, rails
  strip(mat, x0, y0, z0, x1, y1, z1, no = '') { const m = this.mesh(mat, 'furn', this.group), lo = [x0, y0, z0], hi = [x1, y1, z1], d = sub(hi, lo), long = d.indexOf(Math.max(...d)); for (let a = 0; a < 3; a++) { const [b, c] = [(a + 1) % 3, (a + 2) % 3]; for (const h of [0, 1]) { if (no.includes(`${h ? '+' : '-'}${'xyz'[a]}`)) continue; const n = [0, 0, 0]; n[a] = h ? 1 : -1; this.quad(m, ...[[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p = [0, 0, 0]; p[a] = h ? hi[a] : lo[a]; p[b] = i ? hi[b] : lo[b]; p[c] = j ? hi[c] : lo[c]; let [u, w] = [b, c]; if (w === long) [u, w] = [w, u]; return this.v(m, p, n, [p[u], p[w]]); })); } } return this; }
  // Turned on a lathe round the upright: list of [radius, height] from the bottom of the outside round to the inside
  lathe(mat, prof, seg = 16, { arc = [0, 360], sharp = 32, uv = null, squash = 1, base = false } = {}) {
    if (!base && prof.length > 2 && prof[0][0] === 0 && prof[1][1] === prof[0][1] && prof[1][0] > 0) prof = prof.slice(1); // the underside nobody sees
    seg = Math.min(seg, Math.max(7, Math.round(8 + 82 * Math.max(...prof.map((q) => q[0])))));
    const m = this.mesh(mat, 'small', this.group), dir = prof.slice(1).map((q, k) => unit([q[1] - prof[k][1], prof[k][0] - q[0]])), rows = []; let run = 0;
    prof.forEach(([r, z], k) => { const a = dir[k - 1], b = dir[k]; if (k) run += Math.hypot(r - prof[k - 1][0], z - prof[k - 1][1]); const ring = (n) => Array.from({ length: seg + 1 }, (_, i) => { const t = (arc[0] + ((arc[1] - arc[0]) * i) / seg) * DEG, c = Math.cos(t), s = Math.sin(t); return this.v(m, [r * c, r * s * squash, z], unit([n[0] * c, (n[0] * s) / squash, n[1]]), uv ?? [(i / seg) * 6.283 * Math.max(0.02, r), run]); });
      if (a && b && dot([...a, 0], [...b, 0]) < Math.cos(sharp * DEG)) rows.push([ring(a), ring(b)]); else { const n = unit([(a?.[0] ?? 0) + (b?.[0] ?? 0), (a?.[1] ?? 0) + (b?.[1] ?? 0)]), q = ring(n); rows.push([q, q]); } });
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < seg; i++) { const a = rows[k][1], b = rows[k + 1][0]; this.quad(m, a[i], a[i + 1], b[i + 1], b[i]); } return this;
  }
  // Round bar along a path; bend > 0 rounds its corners over that radius
  tube(mat, path, r, seg = 6, bend = 0, steps = 3) {
    if (bend) { const out = [path[0]]; for (let k = 1; k + 1 < path.length; k++) { const c = path[k], a = sub(path[k - 1], c), b = sub(path[k + 1], c), la = Math.hypot(...a), lb = Math.hypot(...b), d = Math.min(bend, la * 0.49, lb * 0.49), p = c.map((v, j) => v + (a[j] / la) * d), q = c.map((v, j) => v + (b[j] / lb) * d); for (let i = 0; i <= steps; i++) { const t = i / steps; out.push(c.map((v, j) => (1 - t) ** 2 * p[j] + 2 * t * (1 - t) * v + t * t * q[j])); } } out.push(path[path.length - 1]); path = out; }
    if (r < 0.0075) seg = Math.min(seg, r < 0.0045 ? 4 : 5); const m = this.mesh(mat, 'small', this.group); let side = null, prev = null, run = 0; path.forEach((c, k) => { const a = k ? unit(sub(c, path[k - 1])) : null, b = k + 1 < path.length ? unit(sub(path[k + 1], c)) : null, t = unit(a && b ? a.map((v, j) => v + b[j]) : a ?? b); const level = (q, d) => unit(sub(q, d.map((v) => v * dot(q, d)))); side = side ? level(level(side, a), t) : /* over the straight piece first: straight to the corner it can fall together with t */ unit(cross(t, Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])); const up = cross(side, t); if (k) run += Math.hypot(...sub(c, path[k - 1])); const wide = a && b ? 1 / Math.max(0.6, Math.sqrt((1 + dot(a, b)) / 2)) : 1;
      const ring = Array.from({ length: seg }, (_, i) => { const w = (i / seg) * 2 * Math.PI, n = side.map((v, j) => v * Math.cos(w) + up[j] * Math.sin(w)); return this.v(m, c.map((v, j) => v + n[j] * r * wide), n, [run, (i / seg) * 6.283 * r]); }); if (prev) for (let i = 0; i < seg; i++) this.quad(m, prev[i], prev[(i + 1) % seg], ring[(i + 1) % seg], ring[i]);
      if (!prev || k === path.length - 1) { const n = prev ? t : t.map((v) => -v), cap = Array.from({ length: seg }, (_, i) => { const w = (i / seg) * 2 * Math.PI; return this.v(m, c.map((v, j) => v + r * (side[j] * Math.cos(w) + up[j] * Math.sin(w))), n, [0, 0]); }); for (let i = 1; i + 1 < seg; i++) this.tri(m, cap[0], cap[i], cap[i + 1]); } prev = ring; }); return this;
  }
  // Cushion: a box whose edges are round and whose faces swell by `puff`. crease lets the top sag where somebody sat
  soft(mat, x0, y0, z0, x1, y1, z1, { puff = 0.03, n = 4, round = 0.38, sag = 0, no = '' } = {}) {
    const m = this.mesh(mat, 'small', this.group), c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], R = Math.min(...h) * round * 2, off = [this.rnd() * 2, this.rnd() * 2], at = (q) => { // q on the surface of the unit cube
      const p = q.map((v, k) => v * h[k]), core = p.map((v, k) => Math.max(-(h[k] - R), Math.min(h[k] - R, v))), e = sub(p, core), l = Math.hypot(...e) || 1, out = core.map((v, k) => v + (e[k] / l) * R); [0, 1, 2].forEach((k) => { const [a, b] = [(k + 1) % 3, (k + 2) % 3], f = Math.max(0, 1 - q[a] ** 2) * Math.max(0, 1 - q[b] ** 2); if (Math.abs(q[k]) > 0.999) out[k] += Math.sign(q[k]) * puff * f * (h[k] === Math.min(...h) ? 1 : 0.35); if (k === 2 && q[2] > 0.999) out[2] -= sag * f ** 1.5; }); return out.map((v, k) => v + c[k]); };
    const N = h.map((v) => Math.max(2, Math.round(n * Math.min(1.6, v / Math.max(...h) + 0.25)))); // one count for each direction, so that neighbouring faces meet corner on corner
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { if (no.includes(`${s > 0 ? '+' : '-'}${'xyz'[a]}`)) continue; const [b, d] = [(a + 1) % 3, (a + 2) % 3], nb = N[b], nd = N[d], id = [];
      const spread = (i, k) => { const t = (i / k) * 2 - 1; return Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.35); }; for (let i = 0; i <= nb; i++) for (let j = 0; j <= nd; j++) { const q = [0, 0, 0]; q[a] = s; q[b] = spread(i, nb); q[d] = spread(j, nd); const p = at(q), e = 0.02, near = (k, w) => { const t = [...q]; t[k] += w; if (Math.abs(t[k]) > 1) { t[k] = Math.sign(t[k]); t[a] -= s * e; } return at(t); }, T = sub(near(b, e), near(b, -e)), B = sub(near(d, e), near(d, -e)), nn = unit(cross(T, B).map((v) => v * s)); id.push(this.v(m, p, nn, [p[b] + off[0], p[d] + off[1]])); }
      for (let i = 0; i < nb; i++) for (let j = 0; j < nd; j++) { const o = i * (nd + 1) + j; this.quad(m, id[o], id[o + 1], id[o + nd + 2], id[o + nd + 1]); } } return this;
  }
  // A skin over a row of outlines, each a list of the same number of points: coats, car bodies, bent seats. ring: outlines close on themselves.
  // The skin looks to the side that lies left of the outline, going on to the next one; flip turns it over. both: seen from both sides. ends: 'a', 'b' close it
  loft(mat, rows, { ring = false, both = false, flip = false, ends = '', tile = 1 } = {}) {
    const m = this.mesh(mat, 'small', this.group), R = rows.length, C = rows[0].length, at = (j, i) => rows[Math.max(0, Math.min(R - 1, j))][ring ? (i + C) % C : Math.max(0, Math.min(C - 1, i))], off = [this.rnd() * 2, this.rnd() * 2]; let out = 1;
    const nor = (j, i) => { const n = cross(sub(at(j, i + 1), at(j, i - 1)), sub(at(j + 1, i), at(j - 1, i))); return unit(Math.hypot(...n) < 1e-9 ? [0, 0, 1] : n).map((v) => (flip ? -v : v) * out); }, N = ring ? C + 1 : C; if (ring) { let t = 0; rows.forEach((r, j) => { const c = [0, 1, 2].map((k) => r.reduce((s, p) => s + p[k], 0) / C); for (let i = 0; i < C; i++) { const n = nor(j, i), d = sub(at(j, i), c); t += n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; } }); if (t < 0) out = -1; } // a closed ring knows by itself which side is outside
    for (const s of both ? [1, -1] : [1]) { const id = rows.map((r, j) => { let run = 0; return Array.from({ length: N }, (_, i) => { const p = at(j, i), n = nor(j, i); if (i) run += Math.hypot(...sub(p, at(j, i - 1))); return this.v(m, both ? p.map((v, k) => v + n[k] * s * 0.0015) : p, n.map((v) => v * s), [(run + off[0]) * tile, (Math.hypot(...sub(p, at(0, i))) + off[1]) * tile]); }); }); for (let j = 0; j + 1 < R; j++) for (let i = 0; i + 1 < N; i++) this.quad(m, id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]); }
    for (const e of ends) { const r = rows[e === 'a' ? 0 : R - 1], q = rows[e === 'a' ? 1 : R - 2], mid = (l) => [0, 1, 2].map((k) => l.reduce((t, p) => t + p[k], 0) / C), n = unit(sub(mid(r), mid(q))), c = this.v(m, mid(r), n, off), id = r.map((p) => this.v(m, p, n, [p[0] + off[0], p[2] + off[1]])); for (let i = 0; i < C; i++) this.tri(m, c, id[i], id[(i + 1) % C]); } return this;
  }
  // Cloth hanging in folds between two points, seen from both sides. flare: how much further the folds spread at the hem
  curtain(mat, a, b, z0, z1, folds, amp, { rows = 3, flare = 1.5 } = {}) {
    const m = this.mesh(mat, 'small', this.group), L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], w = [-t[1], t[0]], N = folds * 4, ph = this.rnd() * 6; for (const s of [1, -1]) { const id = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= N; i++) { const f = i / N, h = j / rows, A = amp * (flare + (1 - flare) * h), g = f * folds * 6.283, k = A * Math.sin(g + 0.25 * Math.sin(ph + f * 9)) , e = 1 + 0.12 * (1 - h) * Math.sin(ph + f * 5), dk = A * Math.cos(g) * ((folds * 6.283) / L), n = unit([w[0] - t[0] * dk, w[1] - t[1] * dk, 0]), u = f * L * e - (L * (e - 1)) / 2, p = [a[0] + t[0] * u + w[0] * k + n[0] * s * 0.0015, a[1] + t[1] * u + w[1] * k + n[1] * s * 0.0015, z0 + (z1 - z0) * h] /* each side stands off along its own normal: moved sideways, the two sides cut through each other on every fold */; id.push(this.v(m, p, n.map((v) => v * s), [f * L * 2.2, p[2]])); }
      for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) { const o = j * (N + 1) + i; this.quad(m, id[o], id[o + 1], id[o + N + 2], id[o + N + 1]); } } return this;
  }
  // Flat shape on a level surface: list of corners, slightly raised so that nothing flickers
  lay(mat, pts, z, big = true, uv = null) { const m = this.mesh(mat, big ? 'furn' : 'small', this.group), id = pts.map((p, k) => this.v(m, [p[0], p[1], z], [0, 0, 1], uv ? uv[k] : [p[0], p[1]])); for (let k = 1; k + 1 < id.length; k++) this.tri(m, id[0], id[k], id[k + 1]); return this; }
  // A picture out of the printed sheet (r: x, y, w, h of 1024) on a rectangle: origin, two sides
  print(o, u, w, r, both = false) { const m = this.mesh('print', 'small', this.group), n = unit(cross(u, w)), c = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const s of both ? [1, -1] : [1]) this.quad(m, ...c.map(([i, j]) => this.v(m, o.map((v, k) => v + u[k] * i + w[k] * j + n[k] * (s > 0 ? 0.0012 : -0.0012)), n.map((v) => v * s), [(r[0] + (s > 0 ? i : 1 - i) * r[2]) / 1024, (r[1] + (1 - j) * r[3]) / 1024]))); return this; }
  // Leaf: a kite folded along its rib, both sides
  leaf(mat, len, wide, droop) { const m = this.mesh(mat, 'small', this.group), P = [[0, 0, 0], [len * 0.45, wide / 2, -droop * 0.25 + wide * 0.12], [len, 0, -droop], [len * 0.45, -wide / 2, -droop * 0.25 + wide * 0.12], [len * 0.5, 0, -droop * 0.3]]; for (const s of [1, -1]) for (const q of [[0, 1, 2, 4], [0, 4, 2, 3]]) { const n = unit(cross(sub(P[q[1]], P[q[0]]), sub(P[q[2]], P[q[0]]))), f = n[2] < 0 ? -1 : 1, id = q.map((k) => this.v(m, P[k].map((v, j) => v + (j === 2 ? s * 0.0008 : 0)), n.map((v) => v * s * f), [P[k][0], P[k][1]])); this.quad(m, ...id); } return this; }
  // What the body cannot walk through, and what the plan shows
  block(x0, y0, x1, y1, h = 0.9, z = 0, draw = true) { const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => this.P([...p, 0])), z0 = c[0][2]; this.col.prism(c.map((p) => [p[0], p[1]]), z0 + z, z0 + Math.max(h, 0.5)); if (draw) this.lines.push({ z: z0, c: c.map((p) => [p[0], p[1]]) }); return this; }
  // Something a visitor can use: where it is, how large, what it does
  thing(id, kind, x, y, z, r, { face = 0, ...extra } = {}) { if (extra.spout) extra.spout = this.P(extra.spout); if (extra.pivots) extra.pivots = extra.pivots.map((p) => this.P(p)); const f = this.D([Math.sin(face * DEG), -Math.cos(face * DEG), 0]); this.things.push({ id, kind, at: this.P([x, y, z]), r, front: Math.atan2(f[1], f[0]), ...extra }); return this; }
}
