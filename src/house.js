// Unpacks src/house.data.js: the finished mesh, the solids for walking and cutting, and the light pictures. No geometry is computed here.
import { BufferAttribute, BufferGeometry } from 'three';

const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
export async function openHouse(text) {
  const s = atob(text), raw = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) raw[i] = s.charCodeAt(i); let at = new DataView(raw.buffer).getUint32(0, true) + 4;
  const head = JSON.parse(new TextDecoder().decode(await inflate(raw.subarray(4, at)))), mesh = inflate(raw.subarray(at, (at += head.mesh)));
  const pics = Promise.all(head.pics.map(async ([name, n]) => { const b = raw.subarray(at, (at += n)); return [name, await createImageBitmap(new Blob([b], { type: 'image/avif' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })]; })).then(Object.fromEntries);
  pics.catch(() => {}); const bin = await mesh, P = {}, T = { Float32: Float32Array, Uint16: Uint16Array, Int16: Int16Array, Uint8: Uint8Array, Int8: Int8Array }; let o = 0; for (const [n, t, c] of head.parts) { const A = T[t], b = c * A.BYTES_PER_ELEMENT; P[n] = new A(bin.slice(o, o + b).buffer); o += b; }
  const sum = (a) => { for (let i = 1; i < a.length; i++) a[i] += a[i - 1]; return a; }, spread = (d, ...c) => { c.forEach(sum); const n = c[0].length, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[3 * i + k] = d[c[k][i]]; return p; };
  const solid = (k) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spread(P[k + 'dict'], P[k + '0'], P[k + '1'], P[k + '2']), 3)); g.setIndex(new BufferAttribute(sum(P[k + 'ix']), 1)); return g; };
  // position in one buffer, everything else in another: the depth pass then reads twelve bytes per corner and no more
  const pos = spread(P.dict, P.p0, P.p1, P.p2), n = P.mat.length, rest = new ArrayBuffer(n * 16), D = new DataView(rest); sum(P.nid); sum(P.l0); sum(P.l1); sum(P.t0); sum(P.t1);
  for (let i = 0; i < n; i++) { const q = P.nid[i] * 3, b = i * 16; D.setUint32(b, (P.normals[q] & 1023) | ((P.normals[q + 1] & 1023) << 10) | ((P.normals[q + 2] & 1023) << 20), true); D.setUint8(b + 4, P.mat[i] & 15); D.setUint8(b + 5, P.mat[i] >> 4); D.setUint16(b + 8, P.l0[i], true); D.setUint16(b + 10, P.l1[i], true); D.setUint16(b + 12, P.t0[i], true); D.setUint16(b + 14, P.t1[i], true); }
  return { ...head, pics, pos, rest, ix: sum(P.ix), collider: solid('col'), caps: solid('cap'), glass: [P.glassP, P.glassN, P.glassI], field: P.field };
}
