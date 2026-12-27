import { BufferGeometry, CylinderGeometry, Float32BufferAttribute } from 'three';

// One card of leaves, drawn once: size x size pixels, colour and cover.
const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function leafCard(S) {
  const px = new Uint8Array(S * S * 4), z = S / 128, R = Math.ceil(12 * z); for (let i = 0; i < S * S; i++) { px[i * 4] = 92; px[i * 4 + 1] = 108; px[i * 4 + 2] = 58; }
  for (let k = 0; k < 96; k++) { const a = hash(k, 1, 7) * 6.283, d = Math.sqrt(hash(k, 2, 7)) * 0.42, cx = (0.5 + d * Math.cos(a)) * S, cy = (0.5 + d * Math.sin(a)) * S, t = hash(k, 3, 7) * 6.283, L = (5 + hash(k, 4, 7) * 5) * z, W = L * 0.42, v = 0.72 + hash(k, 5, 7) * 0.5;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const u = (x * Math.cos(t) + y * Math.sin(t)) / L, w = (-x * Math.sin(t) + y * Math.cos(t)) / W; if (Math.abs(u) < 1 && Math.abs(w) < 1 - u * u) { const X = Math.round(cx + x), Y = Math.round(cy + y), q = v * (Math.abs(w) < 0.09 ? 1.14 : 1 - 0.12 * Math.abs(w)); if (X >= 0 && Y >= 0 && X < S && Y < S) { const i = (Y * S + X) * 4; px[i] = 92 * q; px[i + 1] = 108 * q; px[i + 2] = 58 * q; px[i + 3] = 255; } } } }
  return px;
}

// Soft noise for the clouds, size x size, closing on itself: five layers, each twice as fine and half as strong as the one before
export function puff(S) { const o = new Uint8Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0; for (let k = 0, n = 4, g = 0.5; k < 5; k++, n *= 2, g /= 2) { const u = (x / S) * n, w = (y / S) * n, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), h = (c, d) => hash(c % n, d % n, 91 + k); v += g * ((h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q); } o[y * S + x] = Math.min(255, v * 1.032 * 255); } return o; }

// Film grain: clumps of silver of uneven size. Chance dots, each blended with its neighbours; then the mean of a wider surrounding is taken off, so that there are
// clumps but no patches: no place as a whole is lighter or darker than the next. Evenly spread round the middle
export function grains(S) { const o = new Uint8Array(S * S), m = S - 1; let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), soft = (a, r, k) => { let b = a; for (const d of [1, S]) { const c = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0, w = 0; for (let i = -r; i <= r; i++) { const g = Math.exp((-i * i) / (2 * k * k)); w += g; v += g * b[d === 1 ? y * S + ((x + i) & m) : ((y + i) & m) * S + x]; } c[y * S + x] = v / w; } b = c; } return b; };
  const a = Float32Array.from({ length: S * S }, () => rnd() + rnd() + rnd() - 1.5), f = soft(a, 2, 0.75), g = soft(a, 7, 2.6); let q = 0; for (let i = 0; i < a.length; i++) q += (f[i] - g[i]) ** 2; q = 46 / Math.sqrt(q / a.length); for (let i = 0; i < a.length; i++) o[i] = Math.max(0, Math.min(255, Math.round(127.5 + q * (f[i] - g[i])))); return o; }

// Tree: tapered trunk plus a crown of small leaf cards (alpha-tested). Returned as two geometries, both instanced.
export function treeGeometry() {
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const trunk = new CylinderGeometry(0.1, 0.2, 4.2, 7, 1, true); trunk.translate(0, 2.1, 0);
  const p = [], n = [], uv = [], idx = [];
  // seven overlapping leaf masses round a leaning trunk give the crown an uneven outline
  const lobes = Array.from({ length: 7 }, (_, k) => { const a = (k / 7) * 6.283 + rnd(), h = k / 6; return [Math.cos(a) * (1.7 - h) * 0.95, 4.1 + h * 3.9 + rnd() * 0.5, Math.sin(a) * (1.7 - h) * 0.95, 1.75 - h * 0.55 + rnd() * 0.3]; });
  for (let k = 0; k < 126; k++) {
    const L = lobes[k % 7], u = rnd() * 2 - 1, a = rnd() * 6.283, r = 0.5 + 0.5 * Math.cbrt(rnd()), q = Math.sqrt(1 - u * u), e = [q * Math.cos(a), u, q * Math.sin(a)], c = [L[0] + e[0] * r * L[3], L[1] + e[1] * r * L[3], L[2] + e[2] * r * L[3]];
    let d = [c[0] * 0.5 + e[0], (c[1] - 5.6) * 0.45 + e[1] * 0.8, c[2] * 0.5 + e[2]]; const dl = Math.hypot(...d) || 1; d = d.map((v) => v / dl);
    const t = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], l = Math.hypot(...t), T = t.map((v) => v / l);
    let B = [d[1] * T[2] - d[2] * T[1], d[2] * T[0] - d[0] * T[2], d[0] * T[1] - d[1] * T[0]]; const lb = Math.hypot(...B) || 1; B = B.map((v) => v / lb);
    const size = 0.75 + rnd() * 0.55, base = p.length / 3;
    c[1] += Math.max(0, 2.9 - (c[1] - size * (Math.abs(T[1]) + Math.abs(B[1])))); // no twig hangs in the air below the crown
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(...c.map((v, m) => v + size * (i * T[m] + j * B[m]))); n.push(...d); uv.push((i + 1) / 2, (j + 1) / 2); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const crown = new BufferGeometry();
  crown.setAttribute('position', new Float32BufferAttribute(p, 3)); crown.setAttribute('normal', new Float32BufferAttribute(n, 3)); crown.setAttribute('uv', new Float32BufferAttribute(uv, 2)); crown.setIndex(idx);
  return { trunk, crown };
}

// Bushes and young trees between and behind the trees, so that no light comes through under the crowns: x, y, size, turn
export function thicket(trees) {
  let s = 23; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), out = [], cx = trees.reduce((a, t) => a + t[0], 0) / trees.length, cy = trees.reduce((a, t) => a + t[1], 0) / trees.length;
  for (const [x, y] of trees) { const d = Math.hypot(x - cx, y - cy), a = Math.atan2(y - cy, x - cx) + (rnd() - 0.5) * 0.1, r = d + 1 + rnd() * 5; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a), 0.42 + rnd() * 0.5, rnd() * 6.283]); }
  return out;
}
