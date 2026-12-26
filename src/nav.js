// Route finding for "go there": A* over walkable cells that are measured on demand from the collision mesh and then remembered.
const C = 0.25, X0 = -5, X1 = 26.5, Z0 = -31, Z1 = 5; // cell size and extent, three.js axes
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Nav {
  constructor(world) { this.w = world; this.cells = new Map(); this.hash = new Map(); }
  // Cell (i, j) on the surface near height y, or null. cost > 1 close to walls, so routes keep to the middle of a passage.
  cell(i, j, y) {
    const x = X0 + i * C, z = Z0 + j * C; if (x > X1 || z > Z1 || i < 0 || j < 0) return null;
    const probe = `${i},${j},${Math.round(y * 5)}`, seen = this.hash.get(probe); if (seen !== undefined) return seen;
    const h = this.w.ground(x, y, z, 0.55, 0.55); let c = null;
    if (h && Math.abs(h.point.y - y) < 0.32) { const q = h.point.y, id = `${i},${j},${Math.round(q * 2)}`; c = this.cells.get(id); if (c === undefined) { c = this.w.free(x, q, z) ? { i, j, x, y: q, z, id, cost: this.w.free(x, q, z, this.w.R + 0.16) ? 1 : 1.7 } : null; this.cells.set(id, c); } }
    this.hash.set(probe, c); return c;
  }
  // Closest walkable cell to a point on a given storey, searched outwards in rings.
  nearest(x, y, z, max = 14) {
    const i0 = Math.round((x - X0) / C), j0 = Math.round((z - Z0) / C); let best = null, bd = Infinity;
    for (let r = 0; r <= max; r++) { for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) { if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue; const c = this.cell(i, j, y); if (c) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } } if (best && r * C > bd) break; }
    return best;
  }
  // Measures every reachable cell ahead of time, one per step, so the first tap on the plan answers at once.
  *warm(from) { const s = this.nearest(Math.min(X1, from.x), from.y, Math.max(Z0, from.z)); if (!s) return; const seen = new Set([s.id]), q = [s]; while (q.length) { const c = q.pop(); for (const [i, j] of NEAR) { const n = this.cell(c.i + i, c.j + j, c.y); if (n && !seen.has(n.id)) { seen.add(n.id); q.push(n); } } yield; } }
  // Straight stretch that can be walked without touching anything?
  clear(a, b) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.2); let y = a.y; for (let k = 1; k <= n; k++) { const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n, h = this.w.ground(x, y, z, 0.5, 0.5); if (!h || Math.abs(h.point.y - y) > 0.2 || !this.w.free(x, h.point.y, z)) return false; y = h.point.y; } return Math.abs(y - b.y) < 0.25; }
  // Returns points to walk through, or null.
  route(from, to) {
    const cl = (v, a, b) => Math.min(b, Math.max(a, v)), s = this.nearest(cl(from.x, X0, X1), from.y, cl(from.z, Z0, Z1)), g = this.nearest(cl(to.x, X0, X1), to.y, cl(to.z, Z0, Z1)); if (!s || !g) return null;
    const G = new Map([[s.id, 0]]), prev = new Map(), done = new Set(), H = (c) => Math.hypot(c.x - g.x, c.z - g.z) + 2 * Math.abs(c.y - g.y), heap = [[H(s), s]];
    const push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return t; };
    let found = false;
    while (heap.length) { const c = pop()[1]; if (done.has(c.id)) continue; done.add(c.id); if (c === g) { found = true; break; }
      for (const [di, dj] of NEAR) { const n = this.cell(c.i + di, c.j + dj, c.y); if (!n || done.has(n.id)) continue; const q = G.get(c.id) + C * Math.hypot(di, dj) * n.cost; if (q < (G.get(n.id) ?? Infinity)) { G.set(n.id, q); prev.set(n.id, c); push([q + H(n), n]); } } }
    if (!found) return null;
    const cells = []; for (let c = g; c; c = prev.get(c.id)) cells.push(c); cells.reverse();
    // pull the string tight wherever the straight line is walkable
    const out = [{ x: from.x, y: from.y, z: from.z }]; let i = 0;
    while (i < cells.length - 1) { let k = Math.min(cells.length - 1, i + 24); while (k > i + 1 && !this.clear(out.length === 1 ? cells[0] : out[out.length - 1], cells[k])) k = k - i > 6 ? k - 3 : k - 1; out.push(cells[k]); i = k; }
    if (cells.length === 1) out.push(g);
    return out;
  }
}

// Follows a route with the ordinary walking physics, so it can never pass through anything.
export class Glide {
  constructor(route) { this.r = route; this.d = [0]; for (let k = 1; k < route.length; k++) this.d.push(this.d[k - 1] + Math.hypot(route[k].x - route[k - 1].x, route[k].z - route[k - 1].z)); this.length = this.d[this.d.length - 1]; this.s = 0; this.vmax = Math.min(7, Math.max(2.2, this.length / 4.5)); this.idle = 0; this.t = 0; }
  at(s) { const d = this.d; let k = 1; while (k < d.length - 1 && d[k] < s) k++; const t = Math.min(1, Math.max(0, (s - d[k - 1]) / (d[k] - d[k - 1] || 1))), a = this.r[k - 1], b = this.r[k]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }; }
  // Steps the walker; returns 'going', 'arrived' or 'stuck'.
  update(walker, dt) {
    const p = walker.pos; this.t += dt; let best = this.s, bd = Infinity;
    for (let s = this.s; s <= Math.min(this.length, this.s + 1.6); s += 0.08) { const q = this.at(s), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd - 1e-6) { bd = d; best = s; } }
    this.idle = best > this.s + 0.004 ? 0 : this.idle + dt; this.s = best;
    const left = this.length - best, end = this.r[this.r.length - 1]; if (left < 0.12 || Math.hypot(end.x - p.x, end.z - p.z) < 0.12) return 'arrived'; if (this.idle > 0.7) return 'stuck';
    const v0 = walker.speed, q = this.at(best + 0.45 + 0.09 * v0), dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1, turn = v0 > 0.3 ? (dx * walker.v.x + dz * walker.v.z) / (L * v0) : 1;
    const v = Math.min(this.vmax, Math.sqrt(2 * 5 * left) + 0.25, this.vmax * Math.max(0.3, turn)); walker.step(dt, (dx / L) * v, (dz / L) * v); return 'going';
  }
}
