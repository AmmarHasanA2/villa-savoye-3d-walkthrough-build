// Measures the generated mesh itself (by ray casting against its collision geometry) and compares it with the JSON.
import { readFileSync } from 'node:fs';
import { Box3, Line3, Matrix4, Ray, Raycaster, Triangle, Vector3, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { readPlan } from '../src/blueprint.js';
import { buildModel } from '../src/geometry.js';

const bp = JSON.parse(readFileSync(new URL('../villa_savoye_blueprint.json', import.meta.url)));
const plan = readPlan(bp), BODY_HEIGHT = plan.player.body_height_m, MIN_CLEAR = plan.player.min_clear_width_m, model = buildModel(plan), bvh = new MeshBVH(model.collider);
const V = (x, y, z) => new Vector3(x, z, -y); // blueprint axes -> three axes
const cast = (x, y, z, dx, dy, dz, far = 50) => { const h = bvh.raycastFirst(new Ray(V(x, y, z), V(dx, dy, dz).normalize()), DoubleSide, 0, far); return h ? h.distance : Infinity; };
const f = (n, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : 'open');
const PART = process.argv[2] ?? 'all', on = (p) => PART === 'all' || PART === p; // parts are independent, so they can run side by side
let fails = 0; const check = (ok, msg) => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${msg}`); };

if (on('mesh')) {
console.log('\nSOLIDS (every edge must be shared by two opposite faces, so section cuts can be capped)');
{ const g = model.caps, p = g.attributes.position, ix = g.index.array, e = new Map(), w = (v) => Math.round(v * 1e6 + 0.3137), k = (i) => `${w(p.getX(i))},${w(p.getY(i))},${w(p.getZ(i))}`;
  let vol = 0; const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < ix.length; t += 3) { const q = [ix[t], ix[t + 1], ix[t + 2]].map(k); for (let j = 0; j < 3; j++) { const [u, v] = [q[j], q[(j + 1) % 3]]; if (u !== v) e.set(`${u}|${v}`, (e.get(`${u}|${v}`) ?? 0) + 1); }
    a.fromBufferAttribute(p, ix[t]); b.fromBufferAttribute(p, ix[t + 1]); c.fromBufferAttribute(p, ix[t + 2]); vol += a.dot(b.cross(c)) / 6; }
  let open = 0; for (const [s, n] of e) { const [u, v] = s.split('|'); if ((e.get(`${v}|${u}`) ?? 0) !== n) open++; }
  check(open === 0 && vol > 0, `section solids: ${ix.length / 3} triangles, ${open} open edges, ${f(vol, 1)} m3 of building`);
  // the finely divided visible mesh must still lie exactly on those solids
  const cb = new MeshBVH(model.caps), pt = new Vector3(), hit = {}; let far = 0, n = 0;
  for (const [key, vg] of Object.entries(model.geometries)) if (/wall|slab|finish|ramp\b/.test(key)) { const q = vg.attributes.position; for (let i = 0; i < q.count; i += 7) { cb.closestPointToPoint(pt.fromBufferAttribute(q, i), hit); far = Math.max(far, hit.distance); n++; } }
  check(far < 1e-4, `visible surfaces sit on them: ${n} vertices sampled, largest gap ${f(far * 1000, 3)} mm`); }

console.log('\nRAMPS (height measured on the mesh every 0.10 m in three lanes, against the JSON start and end)');
for (const [r, j] of [[plan.lower, bp.levels[0].ramps[0]], [plan.upper, bp.levels[0].ramps[1]], [plan.ext, bp.levels[1].ramps[0]]]) {
  const north = j.direction === 'south_to_north', jz = (y) => { const t = (y - j.y0) / (j.y1 - j.y0); return north ? j.z_start_m + t * (j.z_end_m - j.z_start_m) : j.z_end_m + t * (j.z_start_m - j.z_end_m); };
  let err = 0, head = Infinity, hy = 0, wid = Infinity, wy = 0;
  for (let y = j.y0 + 0.02; y < j.y1; y += 0.1) for (const u of [0.25, 0.5, 0.75]) {
    const x = r.x0 + u * (r.x1 - r.x0), z = jz(y) + 0.5 - cast(x, y, jz(y) + 0.5, 0, 0, -1); err = Math.max(err, Math.abs(z - jz(y)));
    const h = 0.05 + cast(x, y, z + 0.05, 0, 0, 1); if (h < head) { head = h; hy = y; }
    if (u === 0.5) { const w = cast(x, y, z + 0.6, 1, 0, 0, 3) + cast(x, y, z + 0.6, -1, 0, 0, 3); if (w < wid) { wid = w; wy = y; } }
  }
  check(err < 0.002, `${r.id}: ${f(j.z_start_m)} -> ${f(j.z_end_m)} m, largest error ${f(err * 1000, 2)} mm, slope ${f(Math.abs(r.slope) * 100, 1)} %`);
  check(head >= 2.0, `${' '.repeat(r.id.length)}  least headroom ${f(head)} m${Number.isFinite(head) ? ` at y ${f(hy)}` : ''}; least clear width ${f(wid)} m at y ${f(wy)}`);
}
{ const l = plan.landing, x = plan.lower.x1, y = l.y0 + 0.2, z = l.z + 0.5 - cast(x, y, l.z + 0.5, 0, 0, -1); check(Math.abs(z - l.z) < 0.002, `mid landing at ${f(z, 3)} m`); }

console.log('\nLEVELS');
for (const [lvl, z, pts] of [['GF', plan.Z.GF, [[10.75, 17], [5, 6], [17, 6], [11, 2.5]]], ['1F', plan.Z.F1, [[3, 12], [3, 3], [18, 14], [16.5, 7], [8, 2], [7.6, 12], [18, 2.5], [8, 4.2]]], ['RF', plan.Z.RF, [[14, 9.5], [3, 9], [10, 2], [18, 17]]]])
  { const e = Math.max(...pts.map(([x, y]) => Math.abs(z + 0.5 - cast(x, y, z + 0.5, 0, 0, -1) - z))); check(e < 0.002, `${lvl} floors at ${f(z)} m in ${pts.length} rooms, largest error ${f(e * 1000, 2)} mm`); }

console.log('\nOPENINGS (clear width and height measured on the mesh)');
for (const p of model.passages) {
  const c = (p.a + p.b) / 2, [x, y, dx, dy] = p.axis === 'x' ? [c, p.at, 1, 0] : [p.at, c, 0, 1];
  let w = Infinity; for (const h of [0.35, 0.9, 1.5]) w = Math.min(w, cast(x, y, p.z + h, dx, dy, 0, 6) + cast(x, y, p.z + h, -dx, -dy, 0, 6));
  const hh = 0.3 + cast(x, y, p.z + 0.3, 0, 0, 1);
  check(w >= MIN_CLEAR && hh >= 2.0, `${p.name.padEnd(38)} ${f(w)} m wide, ${f(hh)} m high`);
}
const doorCol = Math.hypot(plan.door.x1 - 10.75, plan.door.y1 - 19) - plan.colR;
check(doorCol >= MIN_CLEAR - 0.005, `beside the pilotis at the main door    ${f(doorCol)} m on each side`);
}
// ---- can a person actually get everywhere? ----------------------------------------------------
const seg = new Line3(), tri = new Triangle(), box = new Box3(), pa = new Vector3(), pb = new Vector3(), I = new Matrix4();
function blocked(x, y, z, R) { // capsule from 0.30 m above the floor (anything lower is a step) to the crown of the head
  const lo = 0.3 + Math.min(R, 0.4), hi = BODY_HEIGHT - Math.min(R, 0.4); seg.start.copy(V(x, y, z + lo)); seg.end.copy(V(x, y, z + hi));
  box.makeEmpty().expandByPoint(seg.start).expandByPoint(seg.end).expandByScalar(R);
  return bvh.shapecast({ intersectsBounds: (b) => b.intersectsBox(box), intersectsTriangle: (t) => t.closestPointToSegment(seg, pa, pb) < R });
}
const CELL = 0.06, A = CELL * CELL; // fine enough to thread the gap beside the entry pilotis
function flood(R, { cell = CELL, stairOpen = true } = {}) {
  const seen = new Map(), start = [10.75, 27], q = [[0, 0, 0]], key = (i, j, z) => `${i},${j},${Math.round(z / 0.5)}`; seen.set(key(0, 0, 0), [start[0], start[1], 0]);
  while (q.length) {
    const [i, j, z] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, x = start[0] + a * cell, y = start[1] + b * cell; if (x < 0 || x > 21.5 || y < 1.4 || y > 27.6 || (y > 18.7 && (x < 6 || x > 15.5))) continue; // skip most of the meadow
      if (!stairOpen && Math.hypot(x - plan.stair.x, y - plan.stair.y) < plan.stair.r) continue;
      const d = cast(x, y, z + 0.6, 0, 0, -1, 1.1), nz = z + 0.6 - d; if (!Number.isFinite(d) || Math.abs(nz - z) > 0.2) continue;
      const k = key(a, b, nz); if (seen.has(k) || blocked(x, y, nz, R)) continue; seen.set(k, [x, y, nz]); q.push([a, b, nz]);
    }
  }
  return [...seen.values()];
}
const elev = { GF: plan.Z.GF, '1F': plan.Z.F1, RF: plan.Z.RF };
const R0 = plan.player.capsule_radius_m;
const reach = (list, r) => list.filter(([x, y, z]) => Math.abs(z - elev[r.level]) < 0.1 && x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1).length;
const area = (c, r) => reach(c, r) * A;
if (on('walk')) {
  const cells = flood(R0, { stairOpen: false });
  console.log(`\nWALK TEST, RAMPS ONLY (spiral stair blocked; body ${f(R0 * 2)} m wide, ${BODY_HEIGHT} m tall, from the meadow stop; ${cells.length} positions)`);
  for (const r of Object.values(plan.rooms)) check(area(cells, r) > 1, `${r.level}  ${r.name.padEnd(38)} ${f(area(cells, r), 1)} m2 walkable`);
  console.log('\nTOUR STOPS');
  for (const s of plan.stops) {
    const [x, y, z] = s.pos, fl = z - cast(x, y, z, 0, 0, -1), near = Math.min(...cells.filter((c) => Math.abs(c[2] - fl) < 0.12).map((c) => Math.hypot(c[0] - x, c[1] - y)));
    check(Math.abs(z - fl - plan.player.eye_height_m) < 0.03 && !blocked(x, y, fl, R0) && near < 0.1, `${s.id.padEnd(12)} eye ${f(z - fl)} m above its floor (${f(fl)}), clear and reachable on foot`);
  }
}
if (on('stair')) {
  const c = flood(R0), on3 = c.filter(([x, y, z]) => Math.hypot(x - plan.stair.x, y - plan.stair.y) < plan.stair.r - 0.4), zs = on3.map((q) => q[2]);
  const steps = new Set(zs.map((z) => Math.round(z / 0.2)));
  console.log('\nSPIRAL STAIR'); check(Math.min(...zs) < 0.1 && Math.max(...zs) > 6.3 && steps.size >= 32, `continuous from ${f(Math.min(...zs))} to ${f(Math.max(...zs))} m (${steps.size} of 33 height bands occupied)`);
}
if (on('width')) {
  console.log('\nWIDEST BODY');
  for (const R of [0.44, 0.48]) { const c = flood(R), ok = Object.values(plan.rooms).every((r) => area(c, r) > 1); if (R < 0.46) check(ok, `a ${f(R * 2)} m wide body still reaches every room`); else console.log(`  note  a ${f(R * 2)} m wide body ${ok ? 'also does' : 'does not'}`); }
}
console.log(`\n${fails ? `${fails} FAILED` : 'ALL PASS'}   ${model.stats.triangles} render triangles, ${model.stats.colliderTriangles} collision triangles, ${model.stats.vertices} vertices, ${model.stats.parts.length} merged meshes`);
process.exit(fails ? 1 : 0);
