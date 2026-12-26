// The guided promenade: one smooth curve through all stops and the waypoints between them, laid out once as a timetable.
import { CatmullRomCurve3, Vector3 } from 'three';

const DS = 0.05, PACE = 1.35, ACC = 0.8, TURN = 0.62; // table spacing m; walking pace m/s; m/s2; fastest turn of the head rad/s
export const DWELL = 5; // seconds at each stop
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildTour(plan, world) {
  const pts = [], mark = []; for (const s of plan.stops) { for (const [x, y] of s.via) pts.push(new Vector3(x, 0, -y)); mark.push(pts.length); pts.push(new Vector3(s.pos[0], 0, -s.pos[1])); }
  const curve = new CatmullRomCurve3(pts, false, 'centripetal'), P = []; let y = plan.stops[0].pos[2] - world.eye, acc = 0, prev = null; const stopAt = [], fine = 60, N = (pts.length - 1) * fine;
  for (let k = 0; k <= N; k++) { const q = curve.getPoint(k / N); if (prev) acc += q.distanceTo(prev); if (k % fine === 0) { const m = mark.indexOf(k / fine); if (m >= 0) stopAt[m] = acc; } prev = q; P.push([acc, q.x, q.z]); }
  const n = Math.ceil(acc / DS) + 1, T = { n, ds: acc / (n - 1), x: [], y: [], z: [], yaw: [], pitch: [], v: [], t: [], stopAt, length: acc };
  for (let i = 0, k = 0; i < n; i++) { const s = i * T.ds; while (k < P.length - 2 && P[k + 1][0] < s) k++; const [a, b] = [P[k], P[k + 1]], f = Math.min(1, (s - a[0]) / (b[0] - a[0] || 1)), x = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f, h = world.ground(x, y, z, 0.5, 0.6); if (h) y = h.point.y; T.x.push(x); T.y.push(y); T.z.push(z); }
  // look ahead along the path; turn to the stop's own view on the way in and away from it on the way out
  const raw = [[], []]; let last = 0;
  for (let i = 0; i < n; i++) {
    const s = i * T.ds, j = Math.min(n - 1, i + Math.round(2.4 / T.ds)), e = i === j ? i - 20 : i, dx = T.x[j] - T.x[e], dz = T.z[j] - T.z[e], L = Math.hypot(dx, dz) || 1; let yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(T.y[j] - T.y[e], L) * 0.65;
    let m = 0; for (let k = 1; k < stopAt.length; k++) if (Math.abs(stopAt[k] - s) < Math.abs(stopAt[m] - s)) m = k;
    const st = plan.stops[m], d = s - stopAt[m], w = d < 0 ? ease(-4.2, -0.5, d) : 1 - ease(0.35, 3.4, d); // the way in is longer than the way out
    if (w > 0) { const ex = st.look_at[0] - T.x[i], ez = -st.look_at[1] - T.z[i], ey = st.look_at[2] - T.y[i] - world.eye; yaw += wrap(Math.atan2(-ex, -ez) - yaw) * w; pitch += (Math.atan2(ey, Math.hypot(ex, ez)) - pitch) * w; }
    last = i ? last + wrap(yaw - last) : yaw; raw[0].push(last); raw[1].push(pitch);
  }
  const K = Math.round(0.55 / T.ds), g = Array.from({ length: 2 * K + 1 }, (_, k) => Math.exp(-(((k - K) / (K * 0.5)) ** 2) / 2)), sum = g.reduce((s, v) => s + v);
  raw.forEach((r, c) => { const out = c ? T.pitch : T.yaw; for (let i = 0; i < n; i++) { let v = 0; for (let k = -K; k <= K; k++) v += r[Math.min(n - 1, Math.max(0, i + k))] * g[k + K]; out.push(v / sum); } });
  // pace: slower where the head has to turn, at rest on every stop, never harder than ACC
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), rate = Math.abs(T.yaw[b] - T.yaw[a]) / ((b - a) * T.ds); T.v.push(Math.min(PACE, TURN / (rate || 1e-6))); }
  for (const s of stopAt) T.v[Math.round(s / T.ds)] = 0;
  for (let i = 1; i < n; i++) T.v[i] = Math.min(T.v[i], Math.sqrt(T.v[i - 1] ** 2 + 2 * ACC * T.ds)); for (let i = n - 2; i >= 0; i--) T.v[i] = Math.min(T.v[i], Math.sqrt(T.v[i + 1] ** 2 + 2 * ACC * T.ds));
  let t = 0; T.stopT = []; for (let i = 0; i < n; i++) { if (i) t += (2 * T.ds) / Math.max(1e-3, T.v[i] + T.v[i - 1]); T.t.push(t); const m = stopAt.findIndex((s) => Math.round(s / T.ds) === i); if (m >= 0) { T.stopT[m] = t; t += DWELL; } }
  T.duration = t; return T;
}

// Camera at tour time t: feet position, view angles, the stop being shown and how far along the route it is.
export function tourAt(T, t) {
  t = Math.min(T.duration, Math.max(0, t)); let lo = 0, hi = T.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; T.t[m] <= t ? (lo = m) : (hi = m); }
  // time spent standing at a stop sits after that stop's own entry
  let rest = -1; for (let m = 0; m < T.stopT.length; m++) if (t >= T.stopT[m] && t <= T.stopT[m] + DWELL) rest = m;
  let f = 0; if (rest < 0) { const m = T.stopAt.findIndex((s) => Math.round(s / T.ds) === lo), t0 = T.t[lo] + (m >= 0 ? DWELL : 0), v0 = T.v[lo], v1 = T.v[hi], d = t - t0, D = T.t[hi] - t0; f = D > 0 ? Math.min(1, Math.max(0, (v0 * d + ((v1 - v0) * d * d) / (2 * D)) / T.ds)) : 0; } else lo = hi = Math.round(T.stopAt[rest] / T.ds);
  const L = (a) => a[lo] + (a[hi] - a[lo]) * f; let stop = 0; for (let m = 0; m < T.stopT.length; m++) if (t >= T.stopT[m] - 2.2) stop = m;
  return { x: L(T.x), y: L(T.y), z: L(T.z), yaw: L(T.yaw), pitch: L(T.pitch), stop, resting: rest >= 0, showing: t >= T.stopT[stop] - 2.2 && t <= T.stopT[stop] + DWELL + 1.2 };
}
