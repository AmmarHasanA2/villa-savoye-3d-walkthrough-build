// Cameras. First person: a pair of eyes. Outside: one set of numbers (target, bearing, tilt, half-height of the picture,
// lens) covers orbit, section and plan, so any of them can turn smoothly into another. The plan ends in a true orthographic camera.
import { Euler, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';

const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), FLAT = 3; // below this lens angle the picture is handed to the orthographic camera
const mixLog = (a, b, t) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t), eul = new Euler(0, 0, 0, 'YXZ'), back = new Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Rig {
  constructor(eye) { this.p = new PerspectiveCamera(60, 1, 0.08, 700); this.o = new OrthographicCamera(-1, 1, 1, -1, 0.1, 700); this.p.rotation.order = this.o.rotation.order = 'YXZ'; this.cam = this.p; this.eye = eye; this.aspect = 1; this.now = this.home('orbit'); this.goal = { ...this.now }; this.tween = null; }
  resize(w, h) { this.w = w; this.h = h; this.aspect = w / h; }
  // pixels covered by the interface at the top, right and bottom; outside views are centred in what is left
  inset(t, r, b) { this.pad = [t, r, b]; }
  get lens() { return clamp((2 * Math.atan(Math.tan(27 * RAD) / this.aspect)) / RAD, 58, 80); } // first-person lens: wide enough sideways on an upright phone
  half(r, rx = r) { const [t, R, b] = this.pad ?? [0, 0, 0]; return Math.max((r * this.h) / Math.max(120, this.h - t - b), (rx * this.h) / Math.max(120, this.w - R)); }
  home(mode) { return mode === 'plan' ? { x: 10.35, y: 1.2, z: -9.5, az: 0, pol: 0, H: this.half(14.4, 14.6), fov: FLAT } : mode === 'section' ? { x: 10.75, y: 2.4, z: -9.5, az: this.now?.az && Math.abs(this.now.az) > 0.01 ? this.now.az : 2.55, pol: 0.62, H: this.half(12.1, 15.6), fov: 30 } : { x: 10.75, y: 2.9, z: -9.5, az: 2.55, pol: 1.16, H: this.half(9.6, 15.2), fov: 34 }; }
  // go to an outside view; from another outside view the picture turns, otherwise it starts a little further off and settles
  outside(mode, fromInside) { const g = this.home(mode); g.az = this.now.az + wrap(g.az - this.now.az); this.goal = g; if (fromInside) { this.now = { ...g, H: g.H * (mode === 'plan' ? 1.06 : 1.14), az: g.az - (mode === 'plan' ? 0 : 0.16) }; } this.tween = { from: { ...this.now }, t: 0, d: fromInside ? 1.6 : 1.3 }; }
  drag(dx, dy, h) { const g = this.goal; this.tween = null; g.az -= dx * 0.0062; g.pol = clamp(g.pol - dy * 0.005, 0.02, 1.52); }
  pan(dx, dy, h) { const g = this.goal, k = (2 * g.H) / h, c = Math.cos(g.az), s = Math.sin(g.az), up = Math.cos(g.pol); this.tween = null; g.x = clamp(g.x - dx * k * c - dy * k * s * Math.max(0.35, up), -14, 36); g.z = clamp(g.z + dx * k * s - dy * k * c * Math.max(0.35, up), -34, 14); }
  zoom(f) { this.tween = null; this.goal.H = clamp(this.goal.H * f, 1.6, this.half(22)); }
  // Advances the outside camera; returns true while it is still moving.
  update(dt) {
    const n = this.now, g = this.goal; let moving = false;
    if (this.tween) { const w = this.tween; w.t = Math.min(1, w.t + dt / w.d); const t = w.t < 0.5 ? 4 * w.t ** 3 : 1 - (-2 * w.t + 2) ** 3 / 2; for (const k of ['x', 'y', 'z', 'az', 'pol']) n[k] = w.from[k] + (g[k] - w.from[k]) * t; for (const k of ['H', 'fov']) n[k] = mixLog(w.from[k], g[k], t); moving = true; if (w.t === 1) this.tween = null; }
    else { const e = 1 - Math.exp(-dt * 13); for (const k of ['x', 'y', 'z', 'az', 'pol', 'H', 'fov']) { const d = g[k] - n[k]; if (Math.abs(d) > 1e-4) { n[k] += d * e; moving = true; } else n[k] = g[k]; } }
    const flat = n.fov <= FLAT + 0.01, c = (this.cam = flat ? this.o : this.p), dist = n.H / Math.tan((n.fov / 2) * RAD);
    eul.set(n.pol - Math.PI / 2, n.az, 0); c.rotation.copy(eul); back.set(0, 0, 1).applyEuler(eul); c.position.set(n.x, n.y, n.z).addScaledVector(back, flat ? 120 : dist); if (!flat && c.position.y < 0.5) c.position.y = 0.5;
    if (flat) { c.top = n.H; c.bottom = -n.H; c.right = n.H * this.aspect; c.left = -c.right; c.near = 1; c.far = 160; } else { c.fov = n.fov; c.aspect = this.aspect; c.near = Math.max(0.3, dist - 90); c.far = dist + 260; }
    const [t, r, b] = this.pad ?? [0, 0, 0]; c.setViewOffset(this.w, this.h, r / 2, (b - t) / 2, this.w, this.h); c.updateMatrixWorld(); this.dist = flat ? 0 : dist; return moving;
  }
  first(x, y, z, yaw, pitch) { const c = (this.cam = this.p); if (c.view) c.view.enabled = false; c.position.set(x, y, z); c.rotation.set(pitch, yaw, 0); const f = this.lens; if (c.fov !== f || c.near !== 0.08 || c.aspect !== this.aspect) { c.fov = f; c.near = 0.08; c.far = 400; c.aspect = this.aspect; } c.updateProjectionMatrix(); c.updateMatrixWorld(); this.dist = 0; }
}
