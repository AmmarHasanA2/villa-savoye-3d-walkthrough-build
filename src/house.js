// Unpacks src/house.data.js: the finished mesh, the solids for walking and cutting, and the light pictures. No geometry is computed here.
import { BufferAttribute, BufferGeometry } from 'three';

const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
export async function openHouse(text) {
  const s = atob(text), raw = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) raw[i] = s.charCodeAt(i); let at = new DataView(raw.buffer).getUint32(0, true) + 4;
  const head = JSON.parse(new TextDecoder().decode(await inflate(raw.subarray(4, at)))), mesh = inflate(raw.subarray(at, (at += head.mesh)));
  const pics = Promise.all(head.pics.map(async ([name, n]) => { const b = raw.subarray(at, (at += n)); return [name, await createImageBitmap(new Blob([b], { type: 'image/avif' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })]; })).then(Object.fromEntries);
  pics.catch(() => {}); const bin = await mesh, P = {}, T = { Float32: Float32Array, Uint16: Uint16Array, Int16: Int16Array, Uint8: Uint8Array, Int8: Int8Array }; let o = 0; for (const [n, t, c] of head.parts) { if (t === 'Steps') { const l = c / 2, a = (P[n] = new Uint16Array(l)); for (let i = 0, v = 0; i < l; i++) { const z = bin[o + i] | (bin[o + l + i] << 8); a[i] = v += z & 1 ? -((z + 1) >> 1) : z >> 1; } o += c; continue; } const A = T[t], b = c * A.BYTES_PER_ELEMENT; P[n] = new A(bin.slice(o, o + b).buffer); o += b; }
  const spread = (d, ...c) => { const n = c[0].length, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[3 * i + k] = d[c[k][i]]; return p; };
  const solid = (k) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spread(P[k + 'dict'], P[k + '0'], P[k + '1'], P[k + '2']), 3)); g.setIndex(new BufferAttribute(P[k + 'ix'], 1)); return g; };
  // position in one buffer, everything else in another: the depth pass then reads twelve bytes per corner and no more
  const pos = spread(P.dict, P.p0, P.p1, P.p2), n = P.mat.length, rest = new ArrayBuffer(n * 16), D = new DataView(rest), ix = P.ix; for (let i = head.base[1] ?? n; i < n; i++) for (let k = 0; k < 3; k++) pos[3 * i + k] = P['p' + k][i] / 2000 - head.grid[k];
  // place in the light picture: large faces have one written down, small corners are simply numbered
  const L = [new Uint16Array(n), new Uint16Array(n)], { W, H, first } = head; for (let i = 0, a = 0, b = 0; i < n; i++) { if (!(P.mat[i] >> 7)) { L[0][i] = P.l0[a]; L[1][i] = P.l1[a++]; continue; } const k = P.lp[b] + 65536 * P.lh[b++], s = k >> 6; L[0][i] = Math.round((((s % (W / 16)) * 16 + (k & 7) * 2 + 1) / W) * 65535); L[1][i] = Math.round(((first + Math.floor(s / (W / 16)) * 16 + ((k >> 3) & 7) * 2 + 1) / H) * 65535); }
  const N = new Int16Array(P.n0.length * 3); for (let i = 0; i < P.n0.length; i++) for (let k = 0; k < 3; k++) N[3 * i + k] = P['n' + k][i]; P.normals = N; const turn = patternTurn(pos, ix, P, head);
  for (let i = 0; i < n; i++) { const q = P.nid[i] * 3, b = i * 16; D.setUint32(b, (P.normals[q] & 1023) | ((P.normals[q + 1] & 1023) << 10) | ((P.normals[q + 2] & 1023) << 20), true); D.setUint8(b + 4, P.mat[i] & 127); D.setUint8(b + 5, P.mat[i] >> 7); D.setUint8(b + 6, turn[i] & 255); D.setUint8(b + 7, turn[i] >> 8); D.setUint16(b + 8, L[0][i], true); D.setUint16(b + 10, L[1][i], true); D.setUint16(b + 12, P.t0[i], true); D.setUint16(b + 14, P.t1[i], true); }
  const S = head.ch.length + 3; return { ...head, pics, pos, rest, ix, collider: solid('col'), caps: solid('cap'), glass: [P.glassP, P.glassN, P.glassI], top: P.top, field: P.field.map((_, k, f) => f[Math.floor(k / S) + (k % S) * (f.length / S)]) };
}
// Which way the surface pattern runs on each corner's face: an angle round its normal in 256 steps, plus 256 if mirrored. The shader
// starts from the same two directions (HOUSE_V), so it needs neither slopes measured on the screen nor another picture.
function patternTurn(pos, ix, P, { spans, base }) {
  const out = new Uint16Array(P.mat.length), done = new Uint8Array(out.length);
  for (let t = 0, g = 0; t < ix.length; t += 3) {
    while (t >= spans[g][0] + spans[g][1]) g++; const o = base[spans[g][2]], [a, b, c] = [ix[t] + o, ix[t + 1] + o, ix[t + 2] + o]; if (done[a] && done[b] && done[c]) continue; const s = (v) => ((v << 16) >> 16), u1 = s(P.t0[b] - P.t0[a]), v1 = s(P.t1[b] - P.t1[a]), u2 = s(P.t0[c] - P.t0[a]), v2 = s(P.t1[c] - P.t1[a]), det = u1 * v2 - u2 * v1; if (!det) continue;
    const T = [0, 1, 2].map((k) => ((pos[3 * b + k] - pos[3 * a + k]) * v2 - (pos[3 * c + k] - pos[3 * a + k]) * v1) / det), B = [0, 1, 2].map((k) => ((pos[3 * c + k] - pos[3 * a + k]) * u1 - (pos[3 * b + k] - pos[3 * a + k]) * u2) / det);
    for (const v of [a, b, c]) { if (done[v]) continue; done[v] = 1; const q = P.nid[v] * 3, [x, y, z] = [0, 1, 2].map((k) => P.normals[q + k] / 511), up = Math.abs(y) > 0.9, l = Math.hypot(...(up ? [0, -z, y] : [z, 0, -x])) || 1, r = (up ? [0, -z, y] : [z, 0, -x]).map((w) => w / l), f = [y * r[2] - z * r[1], z * r[0] - x * r[2], x * r[1] - y * r[0]], dot = (p, w) => p[0] * w[0] + p[1] * w[1] + p[2] * w[2];
      const side = dot([y * T[2] - z * T[1], z * T[0] - x * T[2], x * T[1] - y * T[0]], B) < 0; out[v] = (Math.round(Math.atan2(dot(T, f), dot(T, r)) / 0.0245437) & 255) | (side ? 256 : 0); }
  }
  return out;
}
