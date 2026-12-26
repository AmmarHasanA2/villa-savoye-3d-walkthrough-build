import { ACESFilmicToneMapping, Color, Fog, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import blueprint from '../villa_savoye_blueprint.json';
import light from './light.data.js';
import { readPlan, roomAt } from './blueprint.js';
import { buildModel } from './geometry.js';
import { applyLight, decodeLight } from './lightmap.js';
import { createMaterials, uniforms } from './materials.js';
import { assemble, Section } from './assemble.js';
import { Daylight, presets } from './daylight.js';
import { Walker, World } from './physics.js';
import { Glide, Nav } from './nav.js';
import { buildTour, tourAt } from './tour.js';
import { Rig } from './rig.js';
import { Input } from './input.js';
import { Minimap } from './minimap.js';
import { Overlay } from './overlay.js';

const $ = (id) => document.getElementById(id), pause = () => new Promise((r) => setTimeout(r)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const LEVEL = { GF: 'Ground floor', '1F': 'First floor', RF: 'Roof' }, touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bar = (v) => { document.querySelector('#load u').style.transform = `scaleX(${v})`; };
const fail = (t) => { document.querySelector('#load span').textContent = t; document.querySelector('#load i').hidden = true; };

async function start() {
  await pause(); let renderer; try { renderer = new WebGLRenderer({ canvas: $('view'), antialias: true, stencil: true, powerPreference: 'high-performance' }); } catch { return fail('This browser cannot show 3D graphics (WebGL 2 is missing or switched off).'); }
  let ratio = Math.min(window.devicePixelRatio, 2); renderer.setPixelRatio(ratio); renderer.toneMapping = ACESFilmicToneMapping; renderer.localClippingEnabled = true; renderer.setClearColor(0xf6f3ec, 1);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false; // the building stands still, so its shadows are drawn only when the sun or the cut moves
  const t0 = performance.now(), plan = readPlan(blueprint), model = buildModel(plan); bar(0.2); await pause();
  const baked = applyLight(model, await decodeLight(light).catch(() => null)), U = uniforms(), mats = await createMaterials(renderer, U, (v) => bar(0.2 + 0.55 * v));
  const scene = new Scene(), root = assemble(model, mats), section = new Section(root, model, mats), day = new Daylight(renderer, scene, plan, U), rig = new Rig(plan.player.eye_height_m), overlay = new Overlay(root, $('tags'), plan); scene.add(root); scene.fog = new Fog(0xffffff, 40, 200);
  bar(0.8); await pause();
  const world = new World(model.collider, plan), walker = new Walker(world), nav = new Nav(world), tour = buildTour(plan, world), eye = world.eye; bar(0.9); await pause();

  // ---- state ----------------------------------------------------------------------------------
  const Z = { GF: plan.Z.GF, '1F': plan.Z.F1, RF: plan.Z.RF }, suns = presets(plan.bp.project.latitude_deg), first = plan.stops[0];
  const S = { mode: 'walk', study: 'pbr', sheet: null, cut: 4.5, floor: 'GF', yaw: 0, pitch: 0, lookY: 0, lookP: 0, glide: null, steer: true, t: 0, playing: false, blend: null, exposure: 0, tones: { open: 0, clay: 0 } }; let need = 3, W = 1, H = 1, last = 0, streak = 0, slow = 0, cutNow = null;
  const wake = (n = 2) => { need = Math.max(need, n); }, inside = () => S.mode === 'walk' || S.mode === 'tour';
  const aim = (from, at) => { const dx = at[0] - from.x, dz = -at[1] - from.z; S.yaw = S.lookY = Math.atan2(-dx, -dz); S.pitch = S.lookP = Math.atan2(at[2] - from.y - eye, Math.hypot(dx, dz)); };
  walker.place(first.pos[0], 0, -first.pos[1]); aim(walker.pos, first.look_at);

  // ---- light for the exposure: mean of the baked values near any place, on a half-metre raster ----------
  const FX = 46, FY = 41, field = ['GF', '1F', 'RF'].map(() => new Float32Array(FX * FY * 5)); for (const [k, g] of Object.entries(model.geometries)) if (/finish|ramp|apron/.test(k)) { const p = g.attributes.position, q = g.attributes.lit.array, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { if (n.getY(i) < 0.8) continue; const y = p.getY(i), l = y < 1.7 ? 0 : y < 4.9 ? 1 : 2, a = Math.round(p.getX(i) * 2) + 1, b = Math.round(-p.getZ(i) * 2) + 1; if (a < 0 || b < 0 || a >= FX || b >= FY) continue; const o = (b * FX + a) * 5; for (let c = 0; c < 4; c++) field[l][o + c] += (q[i * 4 + c] / 255) ** 2; field[l][o + 4]++; } }
  const lightAt = (x, y, h) => { const a = Math.round(x * 2) + 1, b = Math.round(y * 2) + 1, f = field[h < 1.7 ? 0 : h < 4.9 ? 1 : 2], s = [0, 0, 0, 0, 0]; for (let j = b - 3; j <= b + 3; j++) for (let i = a - 3; i <= a + 3; i++) { if (i < 0 || j < 0 || i >= FX || j >= FY) { s[0] += 1; s[4] += 1; continue; } const o = (j * FX + i) * 5; if (!f[o + 4]) continue; for (let c = 0; c < 4; c++) s[c] += f[o + c] / f[o + 4]; s[4]++; } const n = s[4] || 1; return s[4] ? { V: s[0] / n, B: s[1] / n, A: s[2] / n, E: s[3] / n } : { V: 1, B: 0, A: 0, E: 0 }; };
  const OPEN = { V: 0.85, B: 0.1, A: 0, E: 0 };

  // ---- light ----------------------------------------------------------------------------------
  let envDue = 0; const setSun = (az, el, final = true) => { day.set(az, el); const now = performance.now(); if (final || now - envDue > 140) { day.bake(); envDue = now; } root.userData.lamps(day.lamp, Math.min(1, day.level.mean * 1.6)); S.sun = suns.find((s) => Math.abs(s.az - az) < 0.6 && Math.abs(s.el - el) < 0.6)?.id; paper(); wake(3); };
  // white background for the study models, matched to the current exposure
  const paper = () => { const m = S.tones.mute ?? 0; day.u.mute.value = m; day.u.tone.value.setRGB(0.93, 0.915, 0.88).multiplyScalar(0.86 / Math.max(0.2, S.exposure || 0.6)); scene.fog.color.copy(day.fog).lerp(day.u.tone.value, m); };

  // ---- study modes ----------------------------------------------------------------------------
  const RCC = { finish: 'rccSlab', column: 'rccColumn', edgePost: 'rccColumn', slab: 'rccSlab', ramp: 'rccRamp', stair: 'rccRamp', wall: 'ghost' }, KEEP = /^(site|apron|trunk|crown)$/;
  function dress() {
    const rcc = S.study === 'rcc', plain = S.mode === 'plan'; S.goalTones = { clay: S.study === 'pbr' ? 0 : 1, open: section.on || S.mode === 'section' || S.mode === 'plan' || rcc ? 1 : 0, mute: S.study === 'pbr' ? 0 : 1 };
    root.traverse((o) => { const u = o.userData; if (!u?.role) return; const swap = rcc && RCC[u.role]; o.material = mats[swap || u.mat]; o.visible = !(rcc && !swap && !KEEP.test(u.role)) && !(plain && (/^(trunk|crown)$/.test(u.role) || u.mat === 'grass')); if (u.cast === undefined) u.cast = o.castShadow; o.castShadow = u.cast && o.material !== mats.ghost && !(rcc && u.role === 'finish'); o.renderOrder = o.material === mats.ghost ? 2.5 : o.material === mats.rccSlab ? 2.2 : u.role === 'glass' ? 3 : 0; });
    day.dome.visible = !plain; const marks = !inside() && (plain || rcc); overlay.set(marks || (rcc && inside()), plain ? S.floor : null, plain ? Z[S.floor] + 1.25 : 0.03); $('tags').hidden = !marks; renderer.shadowMap.needsUpdate = true; wake(3);
  }

  // ---- modes ----------------------------------------------------------------------------------
  const veil = $('veil'), vg = veil.getContext('2d');
  // holds the last picture and lets it fade over the next one
  function dissolve() { if (!W || $('load')?.isConnected) return; const k = Math.min(1.5, ratio); veil.width = W * k; veil.height = H * k; renderer.render(scene, rig.cam); vg.drawImage(renderer.domElement, 0, 0, veil.width, veil.height); veil.className = 'on'; requestAnimationFrame(() => requestAnimationFrame(() => { veil.className = 'off'; })); }
  const room = () => { const d = $('dock').getBoundingClientRect(), m = $('map').getBoundingClientRect(), gone = $('ui').classList.contains('gone'), wide = W > H * 1.15; rig.inset(gone || wide ? 0 : m.bottom, gone || !wide ? 0 : W - m.left, gone ? 0 : H - d.top); };
  function setMode(m) {
    if (m === S.mode && m !== 'tour') { if (!inside()) { room(); rig.outside(m, false); } wake(); return; } const was = inside(), old = S.mode; hint(null);
    if (m === 'tour') { if (S.t >= tour.duration - 0.05) S.t = 0; if (old === 'tour') return play(true); if (!was) dissolve(); S.mode = 'tour'; play(true, !was); }
    else { const out = m !== 'walk'; if (was && out) dissolve(); if (!was && !out) { dissolve(); walker.eyeY = walker.pos.y + eye; } if (old === 'tour') S.playing = false; S.glide = null; S.mode = m; }
    S.sheet = m === 'section' || m === 'plan' ? m : null; if (m === 'plan') { S.floor = map.level; map.follow = false; } else map.follow = true;
    if (m === 'section' && cutNow === null) cutNow = 8.7; ui(); if (!inside()) { room(); rig.outside(m, was); } dress();
  }
  const pose = () => ({ x: walker.pos.x, y: walker.eyeY - eye, z: walker.pos.z, yaw: S.yaw, pitch: S.pitch });
  function play(on, jump = false) {
    S.playing = on; if (on) { S.glide = null; const q = tourAt(tour, S.t), d = Math.hypot(q.x - walker.pos.x, q.z - walker.pos.z), far = Math.abs(q.y - walker.pos.y) > 0.6 || d > 14; if (jump || far) { if (!jump) dissolve(); S.blend = null; } else if (d > 0.5) { const r = nav.route(walker.pos, q); if (r) { S.glide = new Glide(r); S.steer = true; } S.blend = null; } else S.blend = { from: pose(), t: 0 }; if (S.glide) S.blend = { from: null, t: 0 }; }
    else if (S.mode === 'tour') { S.glide = null; } ui(); wake();
  }
  // stop the tour where it is; the visitor can look round and walk on from there
  function halt() { if (S.mode === 'tour' && S.playing) { S.playing = false; S.glide = null; walker.place(walker.pos.x, walker.pos.y, walker.pos.z); S.lookY = S.yaw; S.lookP = S.pitch; ui(); } }
  function hop(d) { const m = clamp((tourAt(tour, S.t).stop ?? 0) + d, 0, plan.stops.length - 1); dissolve(); S.t = tour.stopT[m] + 0.01; S.glide = S.blend = null; const q = tourAt(tour, S.t); walker.place(q.x, q.y, q.z); S.yaw = S.lookY = q.yaw; S.pitch = S.lookP = q.pitch; ui(); wake(3); }
  function go(x, y, level) {
    const c = nav.nearest(x, Z[level], -y, 16) ?? (level === 'GF' ? { x, y: 0, z: -y } : null); if (!c) return hint('There is no floor at that point on this storey.', 2600);
    if (!inside()) { dissolve(); S.mode = 'walk'; S.sheet = null; map.follow = true; walker.place(c.x, c.y, c.z); S.lookP = S.pitch = 0; ui(); dress(); return; }
    S.mode = 'walk'; S.playing = false; const from = walker.pos, r = nav.route(from, c); if (!r || calm) { dissolve(); walker.place(c.x, c.y, c.z); } else { S.glide = new Glide(r); S.steer = true; map.goal = { x: c.x, y: -c.z, level }; } map.follow = true; big(false); ui(); wake();
  }

  // ---- interface ------------------------------------------------------------------------------
  const map = new Minimap($('plan'), plan, model, go), sheet = $('sheet'), PLAY = 'M6.5 4l9 6-9 6z', STOP = 'M7 4.5v11M13 4.5v11', AGAIN = 'M15.5 10a5.5 5.5 0 1 1-1.7-4M15.8 3v3.4h-3.4';
  let hintT = 0; function hint(t, ms = 0) { const e = $('hint'); clearTimeout(hintT); e.hidden = !t; if (t) { e.textContent = t; if (ms) hintT = setTimeout(() => hint(null), ms); } }
  const big = (on) => { $('map').classList.toggle('big', on); $('grow').setAttribute('aria-pressed', on); map.resize(); wake(); };
  const range = (id, label, min, max, step, value, text) => `<label>${label}<input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${text}</output></label>`;
  const compass = (a) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((a % 360) + 360) % 360) / 45) % 8];
  const SHEETS = {
    light: () => [`<div class="row">${suns.map((s) => `<button data-sun="${s.id}">${s.name}</button>`).join('')}</div>${range('az', 'Direction', 0, 360, 1, day.az, `${compass(day.az)} ${Math.round(day.az)}°`)}${range('el', 'Height', -8, 64, 0.5, day.el, `${day.el.toFixed(0)}°`)}`],
    study: () => [`<div class="row">${[['pbr', 'Materials'], ['clay', 'White clay'], ['rcc', 'Structure']].map(([k, n]) => `<button data-study="${k}">${n}</button>`).join('')}</div>${S.study === 'rcc' ? `<p class="key"><span><i style="background:#a03f2f"></i>Pilotis, ${plan.grid.bay_spacing_m.toFixed(2)} m grid</span><span><i style="background:#a9a49a"></i>Slabs, ${plan.T.toFixed(2)} m</span><span><i style="background:#c79a4b"></i>Ramps and stair</span></p>` : ''}`],
    section: () => [range('cut', 'Cut height', 0.4, 8.6, 0.02, S.cut, `${S.cut.toFixed(2)} m`)],
    plan: () => [`<div class="row">${Object.entries(LEVEL).map(([k, n]) => `<button data-plan="${k}">${n}</button>`).join('')}</div>`],
  };
  let shown = null, said = -1; function ui() {
    const key = S.sheet && `${S.sheet}${S.sheet === 'study' ? S.study : ''}`; if (key !== shown) { shown = key; sheet.hidden = !S.sheet; if (S.sheet) sheet.innerHTML = SHEETS[S.sheet](); }
    const on = (q, f) => document.querySelectorAll(q).forEach((b) => { const v = f(b.dataset); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); });
    on('[data-mode]', (d) => d.mode === S.mode); on('[data-study]', (d) => d.study === S.study); on('[data-sun]', (d) => d.sun === S.sun); on('[data-plan]', (d) => d.plan === S.floor); on('[data-floor]', (d) => d.floor === map.level);
    document.querySelectorAll('[data-sheet]').forEach((b) => { b.classList.toggle('on', S.sheet === b.dataset.sheet); b.setAttribute('aria-expanded', S.sheet === b.dataset.sheet); });
    speak(); $('caption').hidden = S.mode !== 'tour'; const done = S.t >= tour.duration - 0.05; $('play').querySelector('path').setAttribute('d', S.playing ? STOP : done ? AGAIN : PLAY); $('play').setAttribute('aria-label', S.playing ? 'Pause tour' : done ? 'Start again' : 'Resume tour');
  }
  function speak() { if (S.mode !== 'tour') return; const q = tourAt(tour, S.t); $('progress').style.transform = `scaleX(${(S.t / tour.duration).toFixed(4)})`; if (q.stop !== said) { said = q.stop; $('stop').textContent = plan.stops[said].name; $('line').textContent = plan.stops[said].caption; } }
  let where = ''; function place() { const p = walker.pos, l = p.y < 1.6 ? 'GF' : p.y < 4.8 ? '1F' : 'RF', y = -p.z, on = (r) => p.x > r.x0 && p.x < r.x1 && y > r.y0 && y < r.y1; let n = inside() ? '' : S.mode === 'plan' ? LEVEL[S.floor] : S.mode === 'section' ? 'Horizontal section' : 'From outside';
    if (!n) { const st = Math.hypot(p.x - plan.stair.x, y - plan.stair.y) < plan.stair.r, ramp = l !== 'RF' && (on(plan.lower) || on(plan.upper) || on(plan.landing)) && p.y > 0.02 && p.y < 3.18, ext = on(plan.ext) && p.y > 3.22 && p.y < 6.38, r = roomAt(plan, p.x, y, l); n = st && p.y > 0.05 ? 'Spiral stair' : ramp ? 'Ramp' : ext ? 'Ramp to the roof' : r ? r.name.replace(/ \(.*\)/, '') : l === 'GF' ? (on(plan.fp) ? 'Under the house' : 'Meadow') : LEVEL[l]; }
    if (n !== where) { where = n; $('room').textContent = n; } return l; }

  $('modes').onclick = (e) => { const m = e.target.closest('button')?.dataset.mode; if (m) setMode(m); };
  $('tools').onclick = (e) => { const s = e.target.closest('button')?.dataset.sheet; if (s) { S.sheet = S.sheet === s ? (S.mode === 'section' || S.mode === 'plan' ? S.mode : null) : s; hint(null); ui(); } };
  $('floors').onclick = (e) => { const f = e.target.closest('button')?.dataset.floor; if (f) { map.level = f; map.follow = false; if (S.mode === 'plan') S.floor = f; ui(); if (S.mode === 'plan') dress(); wake(); } };
  sheet.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.sun) { const s = suns.find((q) => q.id === d.sun); setSun(s.az, s.el); $('az').value = s.az; $('el').value = s.el; outs(); ui(); } if (d.study) { S.study = d.study; dress(); ui(); } if (d.plan) { S.floor = map.level = d.plan; dress(); ui(); } };
  const outs = () => { if ($('az')) { $('az').nextElementSibling.textContent = `${compass(day.az)} ${Math.round(day.az)}°`; $('el').nextElementSibling.textContent = `${day.el.toFixed(0)}°`; } };
  const slide = (final) => (e) => { if (e.target.id === 'cut') { S.cut = +e.target.value; e.target.nextElementSibling.textContent = `${S.cut.toFixed(2)} m`; wake(); } else if (/^(az|el)$/.test(e.target.id)) { setSun(+$('az').value, +$('el').value, final); outs(); ui(); } }; sheet.oninput = slide(false); sheet.onchange = slide(true);
  $('play').onclick = () => { if (S.playing) halt(); else { if (S.t >= tour.duration - 0.05) S.t = 0; play(true); } }; $('prev').onclick = () => hop(-1); $('next').onclick = () => hop(1); $('grow').onclick = () => big(!$('map').classList.contains('big'));
  const bare = (on) => { $('ui').classList.toggle('gone', on); $('show').hidden = !on; room(); wake(); }; $('hide').onclick = () => bare(true); $('show').onclick = () => bare(false);

  const input = new Input($('view'), $('stick'), {
    first: inside, touch: () => { halt(); if (S.glide) S.steer = false; if ($('map').classList.contains('big')) big(false); wake(); },
    look: (dx, dy, mouse) => { const k = ((rig.lens * Math.PI) / 180 / Math.min(H, 900)) * (mouse ? 1.5 : 2.1); S.lookY -= dx * k; S.lookP = clamp(S.lookP - dy * k * 0.85, -1.25, 1.25); wake(); },
    orbit: (dx, dy) => { S.mode === 'plan' ? rig.pan(dx, dy, H) : rig.drag(dx, dy, H); wake(); }, pan: (dx, dy) => { rig.pan(dx, dy, H); wake(); }, zoom: (f) => { if (!inside()) { rig.zoom(f); wake(); } },
    key: (c) => { const m = { Digit1: 'walk', Digit2: 'tour', Digit3: 'orbit', Digit4: 'section', Digit5: 'plan' }[c]; if (m) setMode(m); else if (c === 'KeyH') bare(!$('ui').classList.contains('gone')); else if (c === 'Space' && S.mode === 'tour' && document.activeElement === document.body) $('play').click(); else if (c === 'Escape') { bare(false); big(false); if (S.mode === 'tour') halt(); } wake(); } });

  // ---- each frame -----------------------------------------------------------------------------
  function step(dt) {
    let busy = false; const mv = input.move();
    if (inside()) {
      const active = Math.hypot(mv.x, mv.y) > 0.01;
      if (active) { hint(null); if (S.mode === 'tour') { halt(); S.mode = 'walk'; ui(); } if (S.glide) { S.glide = null; map.goal = null; } }
      if (S.glide) { busy = true; const st = S.glide.update(walker, dt); if (S.steer) { const g = S.glide, q = g.at(g.s + 1.6), dx = q.x - walker.pos.x, dz = q.z - walker.pos.z; if (Math.hypot(dx, dz) > 0.5 && g.length - g.s > 0.9) { S.lookY += wrap(Math.atan2(-dx, -dz) - S.lookY) * (1 - Math.exp(-dt * 3.4)); S.lookP += (Math.atan2(q.y - walker.pos.y, 1.6) * 0.5 - S.lookP) * (1 - Math.exp(-dt * 2.5)); } }
        if (st !== 'going') { const end = S.glide.r[S.glide.r.length - 1]; if (st === 'stuck') { dissolve(); walker.place(end.x, end.y, end.z); } S.glide = null; map.goal = null; if (S.mode === 'tour' && S.playing) S.blend = { from: pose(), t: 0 }; } }
      else if (S.mode === 'tour' && S.playing) {
        busy = true; if (S.blend) { S.blend.from ??= pose(); S.blend.t = Math.min(1, S.blend.t + dt / 1.1); } else S.t = Math.min(tour.duration, S.t + dt);
        const q = tourAt(tour, S.t), b = S.blend, k = b ? b.t * b.t * (3 - 2 * b.t) : 1, f = b?.from ?? q; walker.pos.set(f.x + (q.x - f.x) * k, f.y + (q.y - f.y) * k, f.z + (q.z - f.z) * k); walker.eyeY = walker.pos.y + eye; walker.safe.copy(walker.pos); walker.v.x = walker.v.z = 0; S.yaw = f.yaw + wrap(q.yaw - f.yaw) * k; S.pitch = f.pitch + (q.pitch - f.pitch) * k; S.lookY = S.yaw; S.lookP = S.pitch; if (b && b.t >= 1) S.blend = null; if (S.t >= tour.duration) { S.playing = false; ui(); } speak();
      } else {
        const v = (mv.run ? plan.player.sprint_speed_mps : plan.player.walk_speed_mps), s = Math.sin(S.yaw), c = Math.cos(S.yaw); if (active || walker.speed > 0.01 || !walker.grounded || Math.abs(walker.eyeY - walker.pos.y - eye) > 1e-3) { walker.step(dt, (mv.x * c - mv.y * s) * v, (-mv.x * s - mv.y * c) * v); busy = true; }
      }
      const e = 1 - Math.exp(-dt * 24), a = S.lookY - S.yaw, b = S.lookP - S.pitch; if (Math.abs(a) + Math.abs(b) > 1e-4) { S.yaw += a * e; S.pitch += b * e; busy = true; }
      rig.first(walker.pos.x, walker.eyeY, walker.pos.z, S.yaw, S.pitch);
    } else { if (Math.abs(mv.x) + Math.abs(mv.y) > 0) { rig.pan(-mv.x * dt * 500, mv.y * dt * 500, H); } busy = rig.update(dt) || busy; }
    // where the building is cut
    const goal = S.mode === 'section' ? S.cut : S.mode === 'plan' ? Z[S.floor] + 1.2 : null; if (goal !== null) { cutNow ??= 8.7; const d = goal - cutNow; if (Math.abs(d) > 0.004) { cutNow += d * (1 - Math.exp(-dt * 9)); busy = true; renderer.shadowMap.needsUpdate = true; } else if (cutNow !== goal) { cutNow = goal; renderer.shadowMap.needsUpdate = true; busy = true; } } else if (cutNow !== null) { if (inside() || cutNow > 8.6) { cutNow = null; dress(); } else { cutNow += (8.8 - cutNow) * (1 - Math.exp(-dt * 7)); busy = true; renderer.shadowMap.needsUpdate = true; } }
    if (section.on !== (cutNow !== null)) renderer.shadowMap.needsUpdate = true; section.set(cutNow);
    for (const k of ['open', 'clay', 'mute']) { const g = S.goalTones[k], v = S.tones[k] ?? 0; if (Math.abs(g - v) > 0.003) { S.tones[k] = v + (g - v) * (1 - Math.exp(-dt * 7)); busy = true; } else S.tones[k] = g; } U.uOpen.value = S.tones.open; U.uClay.value = S.tones.clay;
    // the eye gets used to the light
    const p = walker.pos, l = inside() ? lightAt(p.x, -p.z, p.y) : OPEN, want = day.exposure(l) * (1 + 0.16 * clamp(1.2 - 2.4 * l.V, 0, 1)) * (1 - 0.12 * S.tones.clay), ex = S.exposure || want; S.exposure = Math.abs(want - ex) < 0.002 ? want : ex + (want - ex) * (1 - Math.exp(-dt * (S.fresh ? 60 : 2.6))); if (S.exposure !== want) busy = true; S.fresh = false; renderer.toneMappingExposure = S.exposure; U.uIn.value = inside() ? clamp(1.25 - l.V * 3, 0, 1) : 0; paper();
    scene.fog.near = rig.dist + 45; scene.fog.far = rig.dist + 230; day.u.C.value.copy(rig.cam.position); day.u.C.value.x -= 10.75; day.u.C.value.z += 9.5; day.u.F.value.set(Math.max(0.3, rig.cam.position.y), scene.fog.near, scene.fog.far); return busy;
  }
  function draw(dt) {
    const l = place(); renderer.info.reset(); renderer.render(scene, rig.cam); if (!$('tags').hidden) overlay.update(rig.cam, W, H);
    const lv = map.level, fov = 2 * Math.atan(Math.tan((rig.lens * Math.PI) / 360) * rig.aspect), more = map.draw(S.mode === 'plan' ? null : { x: walker.pos.x, y: -walker.pos.z, yaw: S.yaw, fov, level: l }, dt); if (map.level !== lv) ui(); return more;
  }
  const measure = () => { W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); rig.resize(W, H); map.resize(); if (!inside()) { room(); rig.goal.H = rig.home(S.mode).H; } wake(3); }; addEventListener('resize', measure); addEventListener('orientationchange', () => setTimeout(measure, 250));
  function tick(now) {
    requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; const busy = step(dt); if (busy) wake(1); if (need <= 0) { streak = 0; return; } need--; if (draw(dt)) wake(1);
    // if a phone cannot hold the pace, give up a little sharpness, never the frame rate
    if (window.villa.hold) return; if (streak++ > 12) { slow = slow * 0.95 + dt * 0.05; if (streak > 70 && slow > 1 / 48 && ratio > 1.2) { ratio = Math.max(1.2, ratio * 0.86); renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); streak = 0; slow = 0; } } else slow = 1 / 60;
  }

  // ---- go -------------------------------------------------------------------------------------
  Object.assign(S, { goalTones: { open: 0, clay: 0, mute: 0 } }); window.villa = { S, plan, model, walker, tour, rig, day, nav, world, renderer, scene, section, baked, setMode, setSun, suns, go, hop, play, step, draw, wake, dress, ui, hold: false, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, ratio }) };
  measure(); setSun(suns[2].az, suns[2].el); dress(); ui(); step(0); await renderer.compileAsync(scene, rig.cam).catch(() => {}); draw(1); bar(1); villa.ms = Math.round(performance.now() - t0);
  $('load').classList.add('off'); setTimeout(() => $('load').remove(), 700); requestAnimationFrame(tick); hint(touch ? 'Left thumb walks. Right thumb looks.' : 'W A S D to walk. Drag to look.', 9000);
  // in idle moments: get the cut-open shaders and the route cells ready, a few milliseconds at a time
  renderer.domElement.addEventListener('webglcontextrestored', () => { setSun(day.az, day.el); wake(5); });
  setTimeout(async () => { if (cutNow === null) { section.set(20); await renderer.compileAsync(scene, rig.cam).catch(() => {}); if (cutNow === null) section.set(null); wake(); } const warm = nav.warm(walker.pos); (function more() { if (need <= 0) { const t = performance.now(); while (performance.now() - t < 5) if (warm.next().done) return; } setTimeout(more, 40); })(); }, 1500);
}
start().catch((e) => { fail(`The model could not start: ${e.message}`); throw e; });
