// Sun, sky and camera exposure. The sun's place in the sky and its colour are calculated; the sky gradient follows its height.
import { Matrix4, OrthographicCamera, Vector3 } from 'three';
import { PLAIN } from './moods.js';

const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Solar position on the longest day at a given solar hour: azimuth clockwise from north and height above the horizon, degrees.
const DECL = 23.44;
export function solar(lat, hour) {
  const H = (hour - 12) * 15 * RAD, p = lat * RAD, d = DECL * RAD, el = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H)), c = (Math.sin(d) - Math.sin(el) * Math.sin(p)) / (Math.cos(el) * Math.cos(p));
  const az = Math.acos(clamp(c, -1, 1)) / RAD; return { az: hour > 12 ? 360 - az : az, el: el / RAD };
}
const hourAt = (lat, el) => 12 + Math.acos((Math.sin(el * RAD) - Math.sin(lat * RAD) * Math.sin(DECL * RAD)) / (Math.cos(lat * RAD) * Math.cos(DECL * RAD))) / RAD / 15; // evening
export const presets = (lat) => [{ id: 'morning', name: 'Morning', ...solar(lat, 6.1) }, { id: 'noon', name: 'High sun', ...solar(lat, 12.001) }, { id: 'golden', name: 'Golden hour', ...solar(lat, hourAt(lat, 11)) }, { id: 'blue', name: 'Blue hour', ...solar(lat, hourAt(lat, -5)) }];

// Direct sunlight after the atmosphere: Rayleigh scattering, haze and ozone along the slanted path (Kasten-Young air mass).
export function sunColour(el) {
  if (el < -0.5) return [0, 0, 0];
  const h = Math.max(el, 0.1), m = 1 / (Math.sin(h * RAD) + 0.50572 * (h + 6.07995) ** -1.6364), tau = [0.0421 + 0.099 + 0.01, 0.1 + 0.13 + 0.025, 0.249 + 0.174 + 0.001], white = [1, 1.09, 1.27]; // white: the camera is balanced for high sun
  return tau.map((t, i) => 3.8 * white[i] * Math.exp(-m * t) * smooth(-0.5, 1.2, el));
}

// Sky by sun height: overhead, at the horizon, glow round the sun. Linear light.
const KEYS = [
  [-12, [0.004, 0.008, 0.026], [0.012, 0.018, 0.045], [0.01, 0.006, 0.004]], [-5, [0.02, 0.043, 0.125], [0.12, 0.15, 0.25], [0.3, 0.13, 0.05]], [-1, [0.055, 0.095, 0.21], [0.34, 0.27, 0.27], [0.75, 0.32, 0.12]],
  [4, [0.12, 0.2, 0.37], [0.66, 0.52, 0.4], [1.2, 0.62, 0.26]], [11, [0.17, 0.29, 0.53], [0.8, 0.75, 0.66], [1.1, 0.78, 0.44]], [25, [0.2, 0.35, 0.66], [0.8, 0.87, 0.93], [0.8, 0.72, 0.58]], [65, [0.2, 0.37, 0.74], [0.76, 0.87, 0.98], [0.7, 0.68, 0.62]]];
function skyAt(el) { let k = 0; while (k < KEYS.length - 2 && KEYS[k + 1][0] < el) k++; const a = KEYS[k], b = KEYS[k + 1], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map((c) => a[c].map((v, i) => v + (b[c][i] - v) * t)); }

// Every lamp switch: what it throws on the room, and how bright the lamp itself looks. Filament bulbs of the time are yellower than today's.
const BULB = { always: [[1.25, 1.09, 0.88], [3.4, 2.9, 2.2]], evening: [[2.3, 2.02, 1.66], [3.4, 2.9, 2.2]], salon: [[2.3, 1.93, 1.46], [3.4, 2.8, 2]], floor: [[2.5, 1.86, 1.18], [0.85, 0.62, 0.36]], desk: [[2.4, 1.86, 1.25], [1.1, 0.84, 0.52]], kitchen: [[2.3, 2.02, 1.66], [3.4, 2.9, 2.2]], fire: [[3.1, 1.3, 0.42], [2.2, 0.5, 0.06]], bed: [[2.3, 1.93, 1.46], [1.6, 1.24, 0.8]], bath: [[2.3, 2.02, 1.66], [3.4, 2.9, 2.2]], son: [[2.3, 1.98, 1.56], [1.9, 1.55, 1.1]], guest: [[2.3, 1.93, 1.46], [1.7, 1.33, 0.88]], study: [[2.3, 1.96, 1.52], [1.7, 1.35, 0.92]] };
// directions in which the sky is looked at, with the nine weights of each, worked out once
const SKY = (() => { const up = [], all = [], NY = 32, NF = 48; for (let i = 0; i < 12; i++) for (let j = 0; j < 16; j++) { const y = (i + 0.5) / 12, r = Math.sqrt(1 - y * y), f = (j / 16) * 6.2832; up.push(r * Math.cos(f), y, r * Math.sin(f)); }
  for (let i = 0; i < NY; i++) for (let j = 0; j < NF; j++) { const y = -1 + (2 * (i + 0.5)) / NY, r = Math.sqrt(1 - y * y), f = (j / NF) * 6.28319, x = r * Math.cos(f), z = r * Math.sin(f), w = (4 * Math.PI) / (NY * NF); all.push(x, y, z, ...[0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)].map((v) => v * w)); }
  return { up: new Float32Array(up), all: new Float32Array(all), c: new Float64Array(3), L: [0, 1, 2].map(() => new Float64Array(9)) }; })();
const GREY = [0.93, 1.005, 1.12]; const CALM = 0.42; // how much of the sky's colour reaches the walls: the eye discounts part of the blue in shade
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], calm = (c) => c.map((v) => lum(c) + (v - lum(c)) * CALM), HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

// Making a light warmer by m mired multiplies each colour by a factor of its own, whatever the light was before (Wien's law: the exponent is linear in 1/T, taken at 610, 550 and 465 nm). Its brightness stays
const warm = (c, m, k = 1) => { if (!m && k === 1) return c; const w = [Math.exp(0.00257 * m) * c[0], c[1], Math.exp(-0.00478 * m) * c[2]], l = lum(w); return w.map((v) => (l > 0 ? (v * k * lum(c)) / l : 0)); }, MOON = [0.36, 0.45, 0.63], GLOW = 8; // the full moon, far brighter than it is beside the sun: as an eye that has got used to the dark sees it. GLOW: moonlight scattered in the air makes the night sky brighter by so much

export class Daylight {
  constructor(plan, ch) { this.ch = ch; this.tint = { ...PLAIN }; this.cloud = 0; /* 0: clear, 1: rain */ this.hand = {}; /* switches a visitor has touched: name -> 0 or 1. All others follow the dusk */ this.habit = null; /* while the day passes: what the people of the house have switched off by now, name -> 0 or 1 */ this.dusk = 0; this.switches(); this.fp = plan.fp; this.centre = new Vector3(10.75, 2, -9.5); this.box = [plan.fp.x0 - 0.1, plan.fp.x1 + 0.1, -0.15, plan.Z.RF + plan.windbreak.height_m + 0.1, -plan.fp.y1 - 0.1, -plan.fp.y0 + 0.1]; this.cam = new OrthographicCamera(); this.tone = [1, 1, 1]; }
  // az clockwise from north, el above the horizon, degrees
  set(az, el) {
    this.az = az; this.el = el; const a = az * RAD, e = el * RAD, D = (this.dir = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]), I = this.tint, low = (this.low = I.moon ? -12 : el) /* how far down the sun is, for the colour of the sky and the lamps */, sun = (this.sun = warm(I.moon ? MOON.map((v) => v * smooth(-0.5, 3, el)) : sunColour(el), I.sun, I.sunK)), [Z, H, G] = skyAt(low).map((c) => c.map((v) => v * I.sky * (I.moon ? GLOW : 1))), up = Math.max(0, Math.sin(e)), k = this.cloud;
    if (k > 0) { const b = (0.5 * lum(Z) + 0.5 * lum(H)) * 0.6, veil = (1 - k) ** 2; GREY.forEach((g, c) => { Z[c] += (g * b * 1.2 - Z[c]) * k; H[c] += (g * b * 0.82 - H[c]) * k; G[c] *= 1 - k; sun[c] *= veil; }); } // rain clouds: no sun, grey light from all over, brightest overhead
    // mean brightness of the upper half, weighted for a level surface; the lawn throws part of it back
    const c = SKY.c, mean = [0, 0, 0]; let w = 0; const sky = (x, y, z) => { const t = (1 - Math.max(0, y)) ** 3.4, u = Math.max(0, x * D[0] + y * D[1] + z * D[2]), g = (0.32 * u ** 6 + (u > 0.8 ? 0.9 * u ** 90 : 0)) * (0.3 + 0.7 * t); for (let k = 0; k < 3; k++) c[k] = Z[k] + (H[k] - Z[k]) * t + G[k] * g; };
    for (let i = 0; i < SKY.up.length; i += 3) { const y = SKY.up[i + 1]; sky(SKY.up[i], y, SKY.up[i + 2]); for (let k = 0; k < 3; k++) mean[k] += (y * c[k]) / 16; if (i % 48 === 0) w += y; }
    const lawn = [0.15, 0.165, 0.115], over = mean.map((m) => m / w), ground = over.map((m, k) => lawn[k] * (m + (sun[k] * up) / Math.PI)); this.sky = { S: D, Z, H, G, E: ground };
    // the whole sky as nine numbers per colour: light on a surface facing any way is then a handful of multiplications
    const L = SKY.L, under = calm(ground); L.forEach((l) => l.fill(0)); for (let i = 0, n = SKY.all.length / 12; i < n; i++) { const o = i * 12, A = SKY.all, y = A[o + 1]; if (y > 0) { sky(A[o], y, A[o + 2]); const m = lum(c); for (let k = 0; k < 3; k++) c[k] = m + (c[k] - m) * CALM; } else for (let k = 0; k < 3; k++) c[k] = under[k]; for (let q = 0; q < 3; q++) { const l = L[q], v = c[q]; for (let k = 0; k < 9; k++) l[k] += v * A[o + 3 + k]; } }
    this.sh = new Float32Array(48); L.forEach((l, c) => { const [p, q, r, s, t] = [0.429043, 0.511664, 0.743125, 0.886227, 0.247708]; this.sh.set([p * l[8], p * l[4], p * l[7], q * l[3], p * l[4], -p * l[8], p * l[5], q * l[1], p * l[7], p * l[5], r * l[6], q * l[2], q * l[3], q * l[1], q * l[2], s * l[0] - t * l[6]], c * 16); });
    { const W = [0.2126, 0.7152, 0.0722], s = this.sh, sum = (k) => W.reduce((a, w, c) => a + w * s[c * 16 + k], 0), m = sum(15) || 1; this.lean = [12, 13, 14].map((k) => (2 * sum(k)) / m); } // how much more light a face gets as it tilts, for small tilts
    const lamp = smooth(5, -2, low), less = (k) => Math.sqrt(Math.max(k, 0.04)); // An eye that opened fully would undo whatever the visitor sets. So it is told only half of it (the root)
    this.dusk = lamp; this.switches(); // evening lamps come on as the sun goes down
    this.mean = calm(over.map((s, k) => 0.72 * s + 0.28 * ground[k])); this.level = { sky: lum(over), sun: lum(sun) * Math.max(up, 0.22), mean: lum(this.mean.map((v, k) => v + 0.07 * sun[k] * Math.max(up, 0.12))) }; this.felt = { sky: this.level.sky / less(I.sky), sun: this.level.sun / less(I.sunK), mean: this.level.mean / less(0.5 * (I.sky + I.sunK)) }; this.fog = H.map((h, k) => h * 0.92 + G[k] * 0.05);
    { // the shadow picture is fitted to the house as the sun sees it; at a low sun that is a flat strip, so none of its pixels are wasted
      const c = this.cam, from = new Vector3(D[0], Math.max(D[1], 0.02), D[2]).normalize().multiplyScalar(90).add(this.centre), B = this.box, q = new Vector3(); c.position.copy(from); c.lookAt(this.centre); c.updateMatrixWorld(); let l = 1e9, r = -1e9, b = 1e9, t = -1e9, n = 1e9, f = -1e9;
      for (let k = 0; k < 8; k++) { q.set(B[k & 1], B[2 + ((k >> 1) & 1)], B[4 + (k >> 2)]).applyMatrix4(c.matrixWorldInverse); l = Math.min(l, q.x); r = Math.max(r, q.x); b = Math.min(b, q.y); t = Math.max(t, q.y); n = Math.min(n, -q.z); f = Math.max(f, -q.z); }
      const m = 0.25; Object.assign(c, { left: l - m, right: r + m, bottom: b - m, top: t + m, near: Math.max(1, n - m), far: f + m }); c.updateProjectionMatrix(); const vp = new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), range = c.far - c.near; this.shadow = vp.elements; this.lookup = new Matrix4().multiplyMatrices(HALF, vp).elements; this.shade = [1 / (c.right - c.left), 1 / (c.top - c.bottom), range, 0.012 / range];
    }
  }
  // how far each switch is on (0 to 1), and with it the light and the glow of its lamps
  switches() { this.on = this.ch.map((n) => this.none ? 0 : this.hand[n] ?? (n === 'always' ? 1 : this.dusk * (this.habit?.(n) ?? 1))); const I = this.tint, set = (n, c, k) => (n === 'fire' ? c : warm(I.paint ? c.map((v, q) => v * I.paint[q]) : c, I.paint ? 0 : I.lamp, I.lampK)).map((v) => v * this.on[k]); this.lamps = this.ch.map((n, k) => set(n, BULB[n][0], k)); this.glow = this.ch.map((n, k) => set(n, BULB[n][1], k)); this.shine = this.ch.map((n, k) => BULB[n][0][1] * this.on[k] * (n === 'fire' ? 1 : Math.sqrt(I.lampK))); }
  // Exposure for a place that receives daylight V, bounced daylight B and L from each lamp switch: like an eye, it opens in the dark, but not all the way.
  // now: the light as it is on show, which follows this one gently
  exposure(l, now = this) { const n = now.felt, lamps = l.L.reduce((s, v, k) => s + v * now.shine[k], 0) * 0.29, L = l.V * (n.sky + (0.4 * n.sun) / Math.PI) + l.B * n.mean + lamps; this.lamplit = lamps / (L || 1); /* how much of it comes from lamps */ return clamp(0.86 * Math.max(L, 1e-3) ** -0.7, 0.5, this.tint.moon ? 13 : 5.5); /* by moonlight the eye has had the time to open further */ }
}
