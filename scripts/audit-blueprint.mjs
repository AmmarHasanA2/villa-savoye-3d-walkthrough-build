// Checks a blueprint against itself: arithmetic on the numbers in the file, no model involved.
//   node scripts/audit-blueprint.mjs            the reconciled blueprint (must report 0 conflicts)
//   node scripts/audit-blueprint.mjs original   revision A, as supplied
import { readFileSync } from 'node:fs';
const file = process.argv[2] === 'original' ? 'villa_savoye_blueprint.original.json' : 'villa_savoye_blueprint.json';
const bp = JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url)));
const [GF, F1, RF] = ['GF', '1F', 'RF'].map((id) => bp.levels.find((l) => l.id === id));
const g = bp.structural_grid, T = g.slab_thickness_m, P = bp.player, R = P.capsule_radius_m, colR = g.pilotis_diameter_m / 2, BODY = P.body_height_m ?? 1.75, MIN = P.min_clear_width_m ?? 1.0;
const rooms = bp.levels.flatMap((l) => l.rooms.map((r) => ({ ...r, lvl: l.id }))), room = (id) => rooms.find((r) => r.id === id)?.bounds;
const f = (n, d = 2) => n.toFixed(d); let bad = 0, good = 0;
const say = (ok, title, detail) => { ok ? good++ : bad++; console.log(`${ok ? 'ok      ' : 'CONFLICT'}  ${title}\n            ${detail}`); };
const over = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 1e-6 && h > 1e-6 ? w * h : 0; };
const inside = ([x, y], b) => x > b[0] + 1e-6 && x < b[2] - 1e-6 && y > b[1] + 1e-6 && y < b[3] - 1e-6;
const rz = (r, y) => { const t = (y - r.y0) / (r.y1 - r.y0); return r.direction === 'south_to_north' ? r.z_start_m + t * (r.z_end_m - r.z_start_m) : r.z_end_m + t * (r.z_start_m - r.z_end_m); };
const [lo, up] = GF.ramps, ex = F1.ramps[0], foot = (r) => (r.direction === 'south_to_north' ? r.y0 : r.y1), top = (r) => (r.direction === 'south_to_north' ? r.y1 : r.y0);

console.log(`${file}\n\nGEOMETRY`);
say(Math.abs(g.x_lines[0] * 2 + 4 * g.bay_spacing_m - GF.footprint.x1) < 1e-9 && Math.abs(4 * g.bay_spacing_m - GF.footprint.y1) < 1e-9, 'Grid closes on the footprint', `2 x ${g.x_lines[0]} + 4 x ${g.bay_spacing_m} = ${f(GF.footprint.x1)};  4 x ${g.bay_spacing_m} = ${f(GF.footprint.y1)} m`);
const storey = F1.elevation_m - GF.elevation_m;
say(storey - T >= GF.ceiling_height_m - 1e-9, 'Ceiling height leaves room for the slab', `storey ${f(storey)} - slab ${f(T)} = ${f(storey - T)} m clear; file says ${f(GF.ceiling_height_m)}`);
for (const l of bp.levels) { const rs = rooms.filter((r) => r.lvl === l.id && !r.minus); let worst = 0, who = ''; for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const o = over(rs[i].bounds, rs[j].bounds); if (o > worst && !(l.id === 'RF')) { worst = o; who = `${rs[i].id} / ${rs[j].id}`; } } if (l.id !== 'RF') say(!worst, `${l.id} rooms do not overlap`, worst ? `${who} share ${f(worst, 1)} m2` : `${rs.length} rooms, no shared area`); }
const inner = [0.3, 0.3, 21.2, 18.7], total = (inner[2] - inner[0]) * (inner[3] - inner[1]), used = rooms.filter((r) => r.lvl === '1F').reduce((s, r) => s + (r.bounds[2] - r.bounds[0]) * (r.bounds[3] - r.bounds[1]), 0);
say(total - used < 3, 'First floor is fully allotted', `${f(used, 1)} of ${f(total, 1)} m2 belongs to a named room`);

console.log('\nRAMPS AND STAIR');
say(lo.z_end_m === up.z_start_m && up.z_end_m === F1.elevation_m && ex.z_end_m === RF.elevation_m, 'Ramp elevations chain', `0.00 -> ${f(lo.z_end_m)} -> ${f(up.z_end_m)} -> ${f(ex.z_end_m)};  slopes ${[lo, up, ex].map((r) => f(Math.abs(r.z_end_m - r.z_start_m) / (r.y1 - r.y0) * 100, 1) + ' %').join(', ')}`);
for (const leg of [lo, up]) if (Math.min(leg.x1, ex.x1) - Math.max(leg.x0, ex.x0) > 0.01) { let w = Infinity, at = 0; for (let y = Math.max(leg.y0, ex.y0); y <= Math.min(leg.y1, ex.y1); y += 0.01) { const h = rz(ex, y) - T - rz(leg, y); if (h < w) { w = h; at = y; } } say(w >= BODY + 0.1, 'Headroom under the exterior ramp', `least ${f(w)} m at y ${f(at)}, above ${leg.id}`); }
const land = GF.ramp_landing; const colsOn = (b) => g.x_lines.flatMap((x) => g.y_lines.map((y) => [x, y])).filter((c) => inside(c, b));
say(land && land.z_m === lo.z_end_m && land.y0 === top(lo), 'Landing between the two interior legs', land ? `${f(land.y1 - land.y0)} m deep at z ${f(land.z_m)}` : `none: lower leg stops at y ${f(top(lo))} and the upper starts there too`);
if (land) { const c = colsOn([land.x0, land.y0, land.x1, land.y1])[0]; const past = c ? land.y1 - (c[1] + colR) - 0.05 : land.y1 - land.y0; say(past >= MIN - 1e-9, 'Room to turn on the landing', `${f(past)} m between the pilotis on it and the rail`); }
const rfoot = [(lo.x0 + lo.x1) / 2, foot(lo) - 0.05], rtop = [(up.x0 + up.x1) / 2, top(up) - 0.05], host = (p, l) => rooms.find((r) => r.lvl === l && inside(p, r.bounds));
say(/hall|foyer/.test(host(rfoot, 'GF')?.id ?? ''), 'Foot of the ramp is in a hall', `it stands in "${host(rfoot, 'GF')?.name ?? 'no room'}"`);
const arr = host(rtop, '1F'); say(/gallery|hall/.test(arr?.id ?? ''), 'Top of the ramp arrives in a hall', `it arrives in "${arr?.name ?? 'no room'}"${arr ? `, ${f(top(up) - arr.bounds[1])} m deep` : ''}`);
const s = GF.spiral_stair; say(s.center[0] - s.radius_m >= Math.max(lo.x1, up.x1) - 1e-9, 'Spiral stair clears the ramp', `stair starts at x ${f(s.center[0] - s.radius_m)}, ramp ends at x ${f(Math.max(lo.x1, up.x1))}`);
const n = s.risers_per_storey ?? 18; say(storey / n <= 0.19, 'Stair risers are climbable', `${n} per storey, ${f(storey / n * 1000, 0)} mm each`);

console.log('\nROOF');
const fw = RF.sculptural_solarium_walls.find((w) => w.type === 'framed_sky_aperture'), op = RF.roof_opening, ter = room('1f_terrace');
const open = op ? (op.x1 - op.x0) * (op.y1 - op.y0) : 0; say(open > 30, 'Terrace has open sky above it', op ? `${f(open, 0)} of ${f((ter[2] - ter[0]) * (ter[3] - ter[1]), 0)} m2 is open` : `roof rooms cover ${f(over(ter, room('rf_garden')) / ((ter[2] - ter[0]) * (ter[3] - ter[1])) * 100, 0)} % of it`);
let need = 0; for (let y = ex.y0; y < ex.y1; y += 0.01) if (rz(ex, y) + BODY + 0.1 > RF.elevation_m - T) { need = y; break; }
say(op && op.y0 <= need && op.ramp_slot.y1 >= ex.y1 && op.ramp_slot.x0 <= ex.x0, 'Exterior ramp has a way up through the roof', op ? `opening starts at y ${f(op.y0)}, needed from y ${f(need)}` : `needs an opening from y ${f(need)}; none is given`);
const pass = fw.ramp_passage; say(!(fw.y0 < ex.y1 && fw.x0 < ex.x1 && fw.x1 > ex.x0) || (pass && pass.x0 <= ex.x0 && pass.x1 >= ex.x1), 'Framed wall lets the ramp through', `wall at y ${fw.y0}, ramp ends at y ${ex.y1}; ${pass ? `passage x ${pass.x0}-${pass.x1}` : `sill at z ${f(RF.elevation_m + fw.window_cutout.sill_m)} stands across it`}`);

console.log('\nPASSAGES');
const d = GF.enclosed_core.main_entry_door, col = [(d.x0 + d.x1) / 2, 19], gap = Math.hypot(d.x1 - col[0], d.y1 - col[1]) - colR;
say(gap >= MIN - 0.005, 'Main door is clear of the pilotis on its axis', `${f(gap)} m on each side`);
const dw = [...(GF.doorways ?? []), ...(F1.doorways ?? [])]; say(dw.length > 0 && dw.every((q) => q.to - q.from >= MIN - 1e-9), 'Doorways are given and at least 1.0 m wide', dw.length ? `${dw.length} doorways, narrowest ${f(Math.min(...dw.map((q) => q.to - q.from)))} m` : 'only the main door and the sliding gap have coordinates');
const blocked = dw.filter((q) => g.x_lines.some((x) => g.y_lines.some((y) => { const [a, b] = q.axis === 'x' ? [x, y] : [y, x]; return Math.abs(b - q.at) < colR + 0.08 && a + colR > q.from && a - colR < q.to; }))); say(!blocked.length, 'No pilotis stands in a doorway', blocked.map((q) => q.id).join(', ') || 'checked against all 25 grid points');

console.log('\nSITE AND TOUR');
const dl = bp.site_context.gravel_driveway_loop, ch = room('gf_chauffeur'), through = dl.center[1] - dl.inner_radius_m > ch[1] && dl.center[1] - dl.outer_radius_m < ch[3];
say(dl.clip === 'footprint' || !through, 'Driveway stays out of the rooms', dl.clip ? 'loop stops at the footprint' : 'its south arc crosses the staff room');
for (const st of bp.guided_promenade_stops) {
  const [x, y, z] = st.pos, lvl = bp.levels.find((l) => l.id === st.level), p = [], onRamp = [lo, up].find((r) => st.level === 'GF' && x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1), fl = onRamp ? rz(onRamp, y) : lvl.elevation_m;
  if (Math.abs(z - fl - P.eye_height_m) > 0.03) p.push(`eye is ${f(z - fl)} m above its floor`);
  if (st.level !== 'RF' && Math.hypot(x - s.center[0], y - s.center[1]) < s.radius_m + R) p.push('inside the spiral stair');
  const o = op ? [op.x0, op.y0, op.x1, op.y1] : [ex.x0, ex.y0, ex.x1, ex.y1]; if (st.level === 'RF' && x + R > o[0] && x - R < o[2] && y > o[1] && y < o[3]) p.push('over the roof opening');
  if (land && st.level === 'GF' && !onRamp && y > land.y1 && y - land.y1 < 1.5 && x > land.x0 && x < land.x1) p.push(`${f(y - land.y1)} m from the landing edge`);
  say(!p.length, `Tour stop "${st.id}"`, p.join('; ') || `eye ${f(z - fl)} m above its floor`);
}

console.log('\nSTRUCTURE (span-to-depth rules of thumb for reinforced concrete, not an engineering design)');
const ratio = (g.bay_spacing_m - 2 * colR) / T; say(ratio <= 33, 'Slab spans between pilotis', `${f(g.bay_spacing_m - 2 * colR)} m clear over ${f(T)} m = ${f(ratio, 0)} (flat plates are normally kept under about 33)`);
const cant = g.x_lines[0] / T; say(cant <= 10, 'East and west overhangs', `${f(g.x_lines[0])} m over ${f(T)} m = ${f(cant, 1)} (cantilevers under about 10)`);
const side = Math.max(up.x1 - 10.75, 10.75 - lo.x0, up.x1 - up.x0) / T; say(side <= 10, 'Ramp legs carried by the pilotis line between them', `${f(up.x1 - up.x0)} m to the side of x 10.75, ratio ${f(side, 1)}`);
say(!!g.facade_posts, 'Roof edge on y 0 and y 19 is held up', g.facade_posts ? 'steel posts in the facade, one per grid line' : `no first-floor support is given there: a ${f(g.bay_spacing_m)} m cantilever, ratio ${f(g.bay_spacing_m / T, 0)}`);
console.log(`\n${bad} conflicts, ${good} checks clean`); process.exitCode = bad && process.argv[2] !== 'original' ? 1 : 0;
