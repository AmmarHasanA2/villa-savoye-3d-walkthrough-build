// Shared by the build-time baker and the app: which vertices carry baked light, in which order, and how it is packed.
// Four channels per vertex, each stored as the square root of the value:
//   V share of the hemisphere open to sky and ground     B light from them that arrives after bouncing
//   A light from the lamps that are always on            E light from the lamps that come on in the evening
// They are followed by one bit per triangle: set where a whole face is buried inside another solid and need not be drawn.
import { BufferAttribute } from 'three';

export const UNLIT = /^(glass|grass)\|/; // everything else is baked
export const litParts = (model) => Object.keys(model.geometries).filter((k) => !UNLIT.test(k));
export const litInstances = ['columns', 'mullions', 'edgePosts', 'posts']; // two samples each: lower and upper part

export async function decodeLight(b64) {
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const out = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = new DataView(out.buffer).getUint32(0), q = out.subarray(4, 4 + 4 * n); for (let c = 0; c < 4; c++) for (let i = 1; i < n; i++) q[c * n + i] = (q[c * n + i] + q[c * n + i - 1]) & 255; // undo delta coding
  return { n, q, hidden: out.subarray(4 + 4 * n) };
}

// Falls back to even light if the sample count does not match the geometry, so a stale bake can never look broken.
export function applyLight(model, data) {
  const n = data?.n ?? 0, need = litParts(model).reduce((s, k) => s + model.geometries[k].attributes.position.count, 0) + litInstances.reduce((s, k) => s + 2 * model.instances[k].length, 0), ok = n === need, even = [150, 110, 0, 0];
  let o = 0, tri = 0; const take = (i, q, j) => { for (let c = 0; c < 4; c++) q[j + c] = ok ? data.q[c * n + o + i] : even[c]; };
  for (const k of Object.keys(model.geometries)) {
    const g = model.geometries[k], c = g.attributes.position.count, q = new Uint8Array(c * 4);
    if (UNLIT.test(k)) for (let i = 0; i < c; i++) q[i * 4] = 255; else { for (let i = 0; i < c; i++) take(i, q, i * 4); o += c; }
    g.setAttribute('lit', new BufferAttribute(q, 4, true));
    const ix = g.index.array, T = ix.length / 3; if (ok) { const keep = new ix.constructor(ix.length); let w = 0; for (let t = 0; t < T; t++) if (!((data.hidden[(tri + t) >> 3] >> ((tri + t) & 7)) & 1)) { keep[w++] = ix[3 * t]; keep[w++] = ix[3 * t + 1]; keep[w++] = ix[3 * t + 2]; } g.setIndex(new BufferAttribute(keep.slice(0, w), 1)); } tri += T;
  }
  for (const k of litInstances) { const l = model.instances[k], a = new Uint8Array(l.length * 4), b = new Uint8Array(l.length * 4); for (let i = 0; i < l.length; i++) { take(2 * i, a, 4 * i); take(2 * i + 1, b, 4 * i); } l.lit = [a, b]; o += 2 * l.length; }
  return ok;
}

// Mean light on the floor of each room, used to set the camera exposure: { V, B, A, E }.
export function roomLight(model, plan) {
  const out = {}, z = { GF: plan.Z.GF, '1F': plan.Z.F1, RF: plan.Z.RF };
  for (const r of Object.values(plan.rooms)) {
    const s = [0, 0, 0, 0]; let c = 0;
    for (const [k, g] of Object.entries(model.geometries)) if (/finish/.test(k)) { const p = g.attributes.position, q = g.attributes.lit.array; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = -p.getZ(i); if (Math.abs(p.getY(i) - z[r.level]) < 1e-3 && x > r.x0 + 0.3 && x < r.x1 - 0.3 && y > r.y0 + 0.3 && y < r.y1 - 0.3) { for (let j = 0; j < 4; j++) s[j] += (q[i * 4 + j] / 255) ** 2; c++; } } }
    const [V, B, A, E] = s.map((v) => v / (c || 1)); out[r.id] = { V, B, A, E };
  }
  return out;
}
