// Walking. The body is an upright capsule: it slides along anything taller than a step and rests on whatever is under it.
// Pure maths on the collision mesh, no browser needed, so the same code is tested in Node. Three.js axes: y up, z = -north.
import { Box3, DoubleSide, Line3, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const G = 9.81, SUB = 1 / 90, MEADOW = 43; // seconds per substep; walkable radius round the house, metres
const seg = new Line3(), box = new Box3(), a = new Vector3(), b = new Vector3(), ray = new Ray(), DOWN = new Vector3(0, -1, 0);

export class World {
  constructor(collider, plan) {
    this.bvh = new MeshBVH(collider); this.P = plan.player; this.R = plan.player.capsule_radius_m; this.eye = plan.player.eye_height_m; this.step = plan.player.step_height_m;
    this.cx = (plan.fp.x0 + plan.fp.x1) / 2; this.cz = -(plan.fp.y0 + plan.fp.y1) / 2;
  }
  // Surface under a point: looks from `up` above y down to `down` below it.
  ground(x, y, z, up = this.step + 0.05, down = 60) { ray.origin.set(x, y + up, z); ray.direction.copy(DOWN); return this.bvh.raycastFirst(ray, DoubleSide, 0, up + down); }
  capsule(x, y, z, R) { const r = Math.min(R, 0.4); seg.start.set(x, y + this.step + r, z); seg.end.set(x, y + this.P.body_height_m - r, z); box.makeEmpty().expandByPoint(seg.start).expandByPoint(seg.end).expandByScalar(R); }
  // how far a straight look goes before it meets something solid, or null
  first(from, dir, far) { ray.origin.copy(from); ray.direction.copy(dir); return this.bvh.raycastFirst(ray, DoubleSide, 0, far)?.distance ?? null; }
  free(x, y, z, R = this.R) { this.capsule(x, y, z, R); return !this.bvh.shapecast({ intersectsBounds: (q) => q.intersectsBox(box), intersectsTriangle: (t) => t.closestPointToSegment(seg, a, b) < R - 1e-3 }); }
  // Moves p sideways until the capsule touches nothing. Returns the deepest overlap that is left.
  resolve(p) {
    const R = this.R; let deep = 0;
    for (let pass = 0; pass < 5; pass++) {
      deep = 0; this.capsule(p.x, p.y, p.z, R);
      this.bvh.shapecast({ intersectsBounds: (q) => q.intersectsBox(box), intersectsTriangle: (t) => {
        const d = t.closestPointToSegment(seg, a, b); if (d >= R || d < 1e-7) { if (d < 1e-7) deep = R; return false; }
        const nx = (b.x - a.x) / d, nz = (b.z - a.z) / d, h = Math.hypot(nx, nz); if (h < 0.05) return false; // flat ceiling or floor: nothing to do sideways
        const push = Math.min(0.1, (R - d) / h), dx = (nx / h) * push, dz = (nz / h) * push; deep = Math.max(deep, R - d);
        p.x += dx; p.z += dz; for (const e of [seg.start, seg.end]) { e.x += dx; e.z += dz; } box.min.x += dx; box.max.x += dx; box.min.z += dz; box.max.z += dz; return false; } });
      if (deep < 1e-4) break;
    }
    return deep;
  }
}

export class Walker {
  constructor(world) { this.w = world; this.pos = new Vector3(); this.safe = new Vector3(); this.v = { x: 0, z: 0 }; this.vy = 0; this.grounded = true; this.n = new Vector3(0, 1, 0); this.eyeY = 0; }
  place(x, y, z) { const h = this.w.ground(x, y, z, 0.6); this.pos.set(x, h ? h.point.y : y, z); this.safe.copy(this.pos); this.v.x = this.v.z = this.vy = 0; this.grounded = true; this.eyeY = this.pos.y + this.w.eye; return this; }
  get speed() { return Math.hypot(this.v.x, this.v.z); }
  // wx, wz: wanted velocity in m/s, measured along the surface walked on
  step(dt, wx, wz) {
    dt = Math.min(dt, 0.1); const w = this.w, p = this.pos, v = this.v, n = Math.max(1, Math.ceil(dt / SUB), Math.ceil((Math.max(this.speed, Math.hypot(wx, wz)) * dt) / 0.08)), h = dt / n;
    for (let k = 0; k < n; k++) {
      const ease = 1 - Math.exp(-h * (wx || wz ? 9 : 13)); v.x += (wx - v.x) * ease; v.z += (wz - v.z) * ease;
      // climbing a slope covers less ground: the pace is kept along the surface
      const s = Math.hypot(v.x, v.z), grade = s > 1e-4 && this.grounded ? -(this.n.x * v.x + this.n.z * v.z) / (this.n.y * s) : 0, f = h / Math.sqrt(1 + grade * grade), ox = p.x, oz = p.z;
      p.x += v.x * f; p.z += v.z * f;
      const r = Math.hypot(p.x - w.cx, p.z - w.cz); if (r > MEADOW) { p.x = w.cx + ((p.x - w.cx) * MEADOW) / r; p.z = w.cz + ((p.z - w.cz) * MEADOW) / r; }
      const deep = w.resolve(p), hit = w.ground(p.x, p.y, p.z);
      if (deep > 0.02 || !hit) { p.copy(this.safe); v.x = v.z = this.vy = 0; continue; } // wedged or over nothing: back to the last good spot
      const gap = p.y - hit.point.y;
      if (gap < w.step && this.vy <= 0) { p.y = hit.point.y; this.vy = 0; this.grounded = true; this.n.copy(hit.face.normal); if (this.n.y < 0) this.n.negate(); if (this.n.y < 0.3) this.n.set(0, 1, 0); }
      else { this.grounded = false; this.vy -= G * h; p.y = Math.max(hit.point.y, p.y + this.vy * h); if (p.y === hit.point.y) { this.vy = 0; this.grounded = true; } }
      // what a wall took away does not stay in the velocity, so there is no spring-back when it ends
      if (s > 0.05) { const mx = (p.x - ox) / f, mz = (p.z - oz) / f, m = Math.hypot(mx, mz); if (m < s) { v.x = v.x * 0.5 + mx * 0.5; v.z = v.z * 0.5 + mz * 0.5; } }
      if (deep < 1e-3) this.safe.copy(p);
    }
    this.eyeY += (p.y + w.eye - this.eyeY) * (1 - Math.exp(-dt * 16)); // eyes ride a little softer than the feet
    return this;
  }
}
