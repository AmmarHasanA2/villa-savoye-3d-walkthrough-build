// A helper of pack-house.mjs, one per processor core: what can be seen from the rooms it is given.
// Many lines of sight from all over a room to corners all over each group of furniture, stopped only by walls and floors. The first free one settles it.
import { parentPort, workerData as D } from 'node:worker_threads';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(D.p, 3)); g.setIndex(new BufferAttribute(D.i, 1));
const B = new MeshBVH(g), ray = new Ray(), e = new Vector3(), q = new Vector3(), axis = new Vector3(0, 1, 0), h = new Vector3(), EYES = 4000;
for (const r of D.rooms) {
  let seed = r.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, eyes = Float64Array.from({ length: EYES * 3 }, (_, k) => r.lo[k % 3] + (r.hi[k % 3] - r.lo[k % 3]) * rnd()), list = [];
  D.furn.forEach(({ at, door, water, small }, n) => { const looks = small ? 2 * EYES : D.rays; /* a cup is hardly more than a point: from every eye twice is enough */ for (let k = 0; k < looks; k++) {
    const j = Math.floor(rnd() * (at.length / 3)) * 3, u = rnd(), a = (k % EYES) * 3; e.set(eyes[a], eyes[a + 1], eyes[a + 2]); q.set(at[j], at[j + 1], at[j + 2]);
    // a thing that moves is looked for everywhere it can get to: a door between open and shut, the water between empty and full
    if (door) q.sub(h.set(door.x, 0, door.z)).applyAxisAngle(axis, door.turn * (u < 0.3 ? 0 : u > 0.7 ? 1 : u)).add(h); else if (water) q.y += 0.41 * u;
    const d = q.distanceTo(e); ray.origin.copy(e); ray.direction.copy(q).sub(e).divideScalar(d || 1); if (d < 0.3 || !B.raycastFirst(ray, DoubleSide, 0, d - 0.03)) { list.push(n); return; }
  } }); parentPort.postMessage([r.id, list]);
}
