// Tests the walking physics, the route finder and the tour in Node, with the same code the app runs.
//   node scripts/verify-motion.mjs [climb|fuzz|routes|tour] [seed]
import { readFileSync } from 'node:fs';
import { readPlan } from '../src/blueprint.js';
import { buildModel } from '../src/geometry.js';
import { Walker, World } from '../src/physics.js';
import { Glide, Nav } from '../src/nav.js';
import { buildTour, DWELL, tourAt } from '../src/tour.js';
const plan = readPlan(JSON.parse(readFileSync(new URL('../villa_savoye_blueprint.json', import.meta.url)))), world = new World(buildModel(plan).collider, plan), PART = process.argv[2] ?? 'all', on = (p) => PART === 'all' || PART === p;
let fails = 0; const check = (ok, m) => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${m}`); }, f = (v, d = 2) => v.toFixed(d), DT = 1 / 60;
let seed = Number(process.argv[3] ?? 1) * 7919; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// walk through blueprint points [x, y] by steering at each in turn
const walkTo = (w, list, speed, each) => { let t = 0; for (const [x, y] of list) { let guard = 0; for (;;) { const dx = x - w.pos.x, dz = -y - w.pos.z, d = Math.hypot(dx, dz); if (d < 0.12) break; if (guard++ > 3000) return Infinity; w.step(DT, (dx / d) * speed, (dz / d) * speed); t += DT; each?.(w); } } return t; };

if (on('climb')) {
  console.log('\nCLIMBING');
  const { lower: a, upper: b, ext: c } = plan, xa = (a.x0 + a.x1) / 2, xb = (b.x0 + b.x1) / 2, xc = (c.x0 + c.x1) / 2, v = plan.player.walk_speed_mps;
  const w = new Walker(world).place(xa, 0, -(a.y0 - 0.6)); let air = 0, jump = 0, prev = w.eyeY, off = 0;
  const watch = (q) => { if (!q.grounded) air++; jump = Math.max(jump, Math.abs(q.eyeY - prev)); prev = q.eyeY; const y = -q.pos.z; for (const r of [a, b, c]) if (q.pos.x > r.x0 && q.pos.x < r.x1 && y > r.y0 + 0.05 && y < r.y1 - 0.05 && Math.abs(q.pos.y - r.z(y)) < 0.4) off = Math.max(off, Math.abs(q.pos.y - r.z(y))); };
  let t0 = walkTo(w, [[xa, a.y0]], v, watch), t = walkTo(w, [[xa, a.y1]], v, watch); const want = Math.hypot(a.y1 - a.y0, 1.6) / v;
  check(Math.abs(t - want) < 0.12, `lower leg takes ${f(t)} s at walking pace; ${f(want)} s expected for ${f(Math.hypot(a.y1 - a.y0, 1.6))} m of slope`);
  walkTo(w, [[xa, 14.93], [xb, 14.93], [xb, b.y0 - 0.6]], v, watch); check(Math.abs(w.pos.y - 3.2) < 1e-3, `both legs and the landing lead to ${f(w.pos.y, 3)} m`);
  walkTo(w, [[xb, 4.0], [xc, 4.0], [xc, c.y1 + 0.4]], v, watch); check(Math.abs(w.pos.y - 6.4) < 1e-3, `exterior ramp leads to ${f(w.pos.y, 3)} m`);
  walkTo(w, [[xc, 4.0], [xb, 4.0], [xb, 14.9], [xa, 14.9], [xa, a.y0 - 0.6]], plan.player.sprint_speed_mps, watch); check(Math.abs(w.pos.y) < 1e-3, `running back down ends at ${f(w.pos.y, 3)} m`);
  check(air === 0, `feet never leave the ground (${air} frames in the air)`); check(off < 0.012, `feet stay within ${f(off * 1000, 1)} mm of the ramp heights in the blueprint`); check(jump < 0.03, `eye moves at most ${f(jump * 1000, 1)} mm up or down between frames`);
  const s = plan.stair, u = new Walker(world).place(s.x, 0, -(s.y + s.r + 0.5)), R = 0.78, up = []; for (let k = 5; k < 72; k++) { const q = (s.entry + k * 10) * Math.PI / 180; up.push([s.x + R * Math.cos(q), s.y + R * Math.sin(q)]); }
  const Y = []; t = walkTo(u, up.concat([[s.x, s.y + s.r + 0.5]]), 1.6, (q) => Y.push(q.eyeY)); check(Number.isFinite(t) && Math.abs(u.pos.y - 6.4) < 0.01, `spiral stair climbed from 0 to ${f(u.pos.y)} m without a stop`);
  { const v = Y.slice(1).map((y, k) => (y - Y[k]) / DT), a = v.slice(1).map((y, k) => (y - v[k]) / DT), jolt = Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length); check(jolt < 3 && Math.max(...v) < 1.6, `on the stair the eye rises evenly: jolt ${f(jolt, 1)} m/s2, at most ${f(Math.max(...v))} m/s`); }
  const j = new Walker(world).place(3, 8, -9); j.pos.y = 8; j.grounded = false; let tt = 0; while (!j.grounded && tt < 3) { j.step(DT, 0, 0); tt += DT; } check(Math.abs(tt - Math.sqrt((2 * 1.6) / 9.81)) < 0.05, `a drop of 1.60 m takes ${f(tt)} s; ${f(Math.sqrt(3.2 / 9.81))} s expected at 9.81 m/s2`);
}
if (on('fuzz')) {
  let worst = 0, fell = 0, steps = 0, wedged = 0; const levels = new Set(), t0 = performance.now();
  for (let run = 0; run < 60; run++) {
    // three walks in eight begin on a slope, so that all heights are met whatever the dice say
    const s = plan.stops[run % 7], w = new Walker(world); if (run % 8 < 5) w.place(s.pos[0], s.pos[2] - 1.63, -s.pos[1]); else { const [r, z0] = [[plan.lower, 0.8], [plan.upper, 2.4], [plan.ext, 4.8]][run % 8 - 5]; w.place((r.x0 + r.x1) / 2, z0, -(r.y0 + r.y1) / 2); } let h = rnd() * 6.28, still = 0;
    for (let k = 0; k < 900; k++) { if (k % 40 === 0) h += (rnd() - 0.5) * 2.4; const dt = [1 / 120, 1 / 60, 1 / 60, 1 / 30, 0.1][Math.floor(rnd() * 5)], v = rnd() < 0.3 ? 4.5 : 2.6, x = w.pos.x, z = w.pos.z; w.step(dt, Math.cos(h) * v, Math.sin(h) * v); steps++;
      const p = w.pos; if (Math.hypot(p.x - x, p.z - z) < 1e-4) { if (++still > 20) { h += 1.7; still = 0; wedged++; } } else still = 0;
      if (!world.free(p.x, p.y, p.z, world.R - 0.02)) worst++; if (p.y < -0.05 || p.y > 6.45 || !Number.isFinite(p.x + p.y + p.z)) fell++; levels.add(Math.round(p.y / 0.8)); }
  }
  console.log('\nRANDOM WALKS'); check(!worst, `${steps} steps at mixed frame rates from 120 down to 10 per second: body inside a wall ${worst} times`); check(!fell, `left the floors ${fell} times`); check(levels.size >= 7, `${levels.size} of 9 height bands visited`); console.log(`        ${f((performance.now() - t0) / steps * 1000, 0)} microseconds per frame`);
}
if (on('routes')) {
  console.log('\nROUTES'); const nav = new Nav(world), spots = plan.stops.map((s) => [s.pos[0], s.pos[2] - 1.63, -s.pos[1], s.id]); for (const r of Object.values(plan.rooms)) { const y = { GF: 0, '1F': 3.2, RF: 6.4 }[r.level]; spots.push([(r.x0 + r.x1) / 2, y, -(r.y0 + r.y1) / 2, r.id]); }
  let bad = [], inside = 0, slow = 0, longest = 0, plan0 = 0, n = 0, len = 0;
  for (let k = 0; k < 90; k++) {
    const A = spots[Math.floor(rnd() * spots.length)], B = spots[Math.floor(rnd() * spots.length)]; if (A === B) continue; const c = nav.nearest(A[0], A[1], A[2]), g = nav.nearest(B[0], B[1], B[2]); if (!c || !g) { bad.push(`${A[3]}>${B[3]} no cell`); continue; }
    const t0 = performance.now(), r = nav.route(c, g), ms = performance.now() - t0; plan0 = Math.max(plan0, ms); n++; if (!r) { bad.push(`${A[3]}>${B[3]} no route`); continue; }
    const w = new Walker(world).place(c.x, c.y, c.z), q = new Glide(r); let st = 'going'; while (st === 'going' && q.t < 60) { st = q.update(w, DT); if (!world.free(w.pos.x, w.pos.y, w.pos.z, world.R - 0.02)) inside++; }
    if (st !== 'arrived' || Math.abs(w.pos.y - g.y) > 0.1) bad.push(`${A[3]}>${B[3]} ${st} at ${f(w.pos.x, 1)},${f(-w.pos.z, 1)},${f(w.pos.y, 1)}`); longest = Math.max(longest, q.t); len = Math.max(len, q.length);
  }
  check(!bad.length, `${n} random trips between rooms and stops all arrive${bad.length ? ': ' + bad.slice(0, 6).join('; ') : ''}`); check(!inside, `body inside a wall ${inside} times on the way`); console.log(`        longest ${f(len, 0)} m in ${f(longest, 1)} s; slowest route search ${f(plan0, 0)} ms; ${nav.cells.size} cells measured`);
}
if (on('tour')) {
  console.log('\nGUIDED TOUR'); const T = buildTour(plan, world); let hit = [], tight = Infinity, dy = 0, turn = 0, jump = 0, p = tourAt(T, 0);
  for (let i = 0; i < T.n; i++) if (!world.free(T.x[i], T.y[i], T.z[i])) hit.push(`${f(T.x[i], 1)},${f(-T.z[i], 1)},${f(T.y[i], 1)}`);
  for (let R = 0.34; R < 0.6; R += 0.02) { let ok = true; for (let i = 0; i < T.n && ok; i += 3) ok = world.free(T.x[i], T.y[i], T.z[i], R); if (!ok) { tight = R - 0.02; break; } }
  for (let t = DT; t < T.duration; t += DT) { const q = tourAt(T, t), d = Math.hypot(q.x - p.x, q.z - p.z, q.y - p.y); jump = Math.max(jump, d / DT); turn = Math.max(turn, Math.abs(q.yaw - p.yaw) / DT); dy = Math.max(dy, Math.abs(q.pitch - p.pitch) / DT); p = q; }
  check(!hit.length, `${T.n} points along ${f(T.length, 0)} m: body touches something at ${hit.length}${hit.length ? ' -> ' + [...new Set(hit)].filter((_, i) => i % 5 === 0).slice(0, 12).join('  ') : ''}`); console.log(`        narrowest side clearance ${f(tight)} m from the centre of the body`);
  check(jump < 1.6 && turn < 0.8, `fastest pace ${f(jump)} m/s, fastest turn ${f(turn * 57.3, 0)} deg/s, fastest tilt ${f(dy * 57.3, 0)} deg/s`);
  let off = 0, ang = 0; plan.stops.forEach((s, m) => { const q = tourAt(T, T.stopT[m] + DWELL / 2); off = Math.max(off, Math.hypot(q.x - s.pos[0], q.z + s.pos[1], q.y + 1.63 - s.pos[2])); const w = Math.atan2(-(s.look_at[0] - s.pos[0]), s.look_at[1] - s.pos[1]); ang = Math.max(ang, Math.abs(Math.atan2(Math.sin(w - q.yaw), Math.cos(w - q.yaw)))); });
  check(off < 0.05 && ang < 0.12, `stands on all ${plan.stops.length} stops within ${f(off * 1000, 0)} mm and looks within ${f(ang * 57.3, 1)} deg of the given view`); console.log(`        ${Math.floor(T.duration / 60)} min ${f(T.duration % 60, 0)} s in total`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
