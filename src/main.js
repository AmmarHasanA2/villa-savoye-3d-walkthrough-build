import blueprint from '../villa_savoye_blueprint.json';
import data from './house.data.js';
import { readPlan, roomAt } from './blueprint.js';
import { openHouse } from './house.js';
import { View } from './view.js';
import { Daylight, presets, solar } from './daylight.js';
import { Walker, World } from './physics.js';
import { Glide, Nav } from './nav.js';
import { buildTour, tourAt } from './tour.js';
import { Rig } from './rig.js';
import { Input } from './input.js';
import { Minimap } from './minimap.js';
import { Overlay } from './overlay.js';
import { Home } from './home.js';
import { Sound } from './sound.js';
import { Solids } from './loose.js';
import { KNOBS, MOODS, PLAIN, told, turn } from './moods.js';
import { Vector3 } from 'three';

const $ = (id) => document.getElementById(id), pause = () => new Promise((r) => setTimeout(r)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const LEVEL = { GF: 'Ground floor', '1F': 'First floor', RF: 'Roof' }, touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bar = (v) => { document.querySelector('#load u').style.transform = `scaleX(${v})`; };
const fail = (t) => { document.querySelector('#load span').textContent = t; document.querySelector('#load i').hidden = true; };

async function start() {
  const t0 = performance.now(), plan = readPlan(blueprint), house = Object.assign(await openHouse(data), { fp: plan.fp, floors: [plan.Z.F1, plan.Z.RF] }); let view; try { view = new View($('view'), house, touch); } catch { return fail('This browser cannot show 3D graphics (WebGL 2 is missing or switched off).'); } bar(0.2); await pause();
  const V = view.set, day = new Daylight(plan, house.ch), rig = new Rig(plan.player.eye_height_m), overlay = new Overlay(view, $('tags'), plan), section = { on: false, plane: { constant: 100 }, set(z) { const on = z !== null; if (on !== this.on || (on && z !== this.plane.constant)) view.dirty = true; this.on = on; if (on) this.plane.constant = z; V.cut = z; } }; let ratio = Math.min(devicePixelRatio, 2);
  const renderer = { domElement: view.canvas, info: { render: view.stats }, getContext: () => view.gl, render: (k = 0) => (k ? view.still(rig.cam, k) : view.render(rig.cam)) };
  for (const v of view.surfaces()) { bar(0.2 + 0.4 * v); await pause(); } const solid = new Solids(house); for (const _ of solid.build()) await pause(); /* while the light pictures are being unpacked elsewhere */ view.pictures(await house.pics); bar(0.7); await pause();
  const world = new World(house.collider, plan), walker = new Walker(world), nav = new Nav(world), tour = buildTour(plan, world), eye = world.eye; bar(0.9); await pause();

  // ---- state ----------------------------------------------------------------------------------
  const Z = { GF: plan.Z.GF, '1F': plan.Z.F1, RF: plan.Z.RF }, suns = presets(plan.bp.project.latitude_deg), first = plan.stops[0];
  const S = { mode: 'walk', study: 'pbr', sheet: null, cut: 4.5, floor: 'GF', yaw: 0, pitch: 0, lookY: 0, lookP: 0, glide: null, steer: true, tab: 'moods', mood: null, t: 0, playing: false, blend: null, exposure: 0, film: true, tones: { open: 0, clay: 0, film: 1 } }; let need = 3, W = 1, H = 1, cutNow = null;
  const wake = (n = 2) => { need = Math.max(need, n); }, inside = () => S.mode === 'walk' || S.mode === 'tour';
  const aim = (from, at) => { const dx = at[0] - from.x, dz = -at[1] - from.z; S.yaw = S.lookY = Math.atan2(-dx, -dz); S.pitch = S.lookP = Math.atan2(at[2] - from.y - eye, Math.hypot(dx, dz)); };
  walker.place(first.pos[0], 0, -first.pos[1]); aim(walker.pos, first.look_at);

  // ---- light for the exposure: mean of the baked values near any place, on a half-metre raster ----------
  const FX = 46, FY = 41, NL = house.ch.length, Q = NL + 3, top = [1, 1, ...house.sun.top], field = [0, 1, 2].map((l) => Float32Array.from(house.field.subarray(l * FX * FY * Q, (l + 1) * FX * FY * Q), (v, k) => (k % Q === Q - 1 ? v : (v / 255) ** 2 * top[k % Q])));
  const DARK = house.ch.map(() => 0), OPEN = { V: 0.85, B: 0.1, L: DARK }, known = { k: -1, l: null }, lightAt = (x, y, h) => { const a = Math.round(x * 2) + 1, b = Math.round(y * 2) + 1, fl = h < 1.7 ? 0 : h < 4.9 ? 1 : 2, key = (a + 100) * 1000 + (b + 100) + fl * 1e6; if (known.k !== key) { known.k = key; known.l = lookUp(a, b, field[fl]); } return known.l; }, lookUp = (a, b, f) => { const s = new Float32Array(Q); for (let j = b - 3; j <= b + 3; j++) for (let i = a - 3; i <= a + 3; i++) { if (i < 0 || j < 0 || i >= FX || j >= FY) { s[0] += 1; s[Q - 1] += 1; continue; } const o = (j * FX + i) * Q; if (!f[o + Q - 1]) continue; for (let c = 0; c < Q; c++) s[c] += f[o + c]; } const n = s[Q - 1]; return n ? { V: s[0] / n, B: s[1] / n, L: DARK.map((_, k) => s[k + 2] / n) } : OPEN; };

  // ---- light ----------------------------------------------------------------------------------
  let skyDue = 0; const setSun = (az, el, final = true) => { home.halt(); home.setSun(az, el, day.tint.moon); day.set(az, el); const now = performance.now(); if (final || now - skyDue > 50) { view.sky({ ...day }); skyDue = now; } if (final) mirror(); S.sun = suns.find((s) => Math.abs(s.az - az) < 0.6 && Math.abs(s.el - el) < 0.6)?.id; paper(); wake(3); };
  // A lamp or a figure has been changed. The whole light is made anew in eight strips beside the next pictures, and the shown light glides there in a fifth of a second; while a finger slides, the next one
  // begins when this one is done. If a cloud is just coming, it goes on from where it is afterwards. What the room mirrors is taken when the light has arrived
  let again = false; const relight = () => { wake(3); if (view.jobs.light) { again = true; return; } again = false; if (day.cloud !== view.d.cloud) { day.cloud = view.d.cloud; day.set(day.az, day.el); } view.queue('light', view.lightStep({ ...day }, 8)); after(); };
  const after = () => view.queue('room', (function* () { while (view.jobs.light || view.t < 1) yield; yield* view.roomStep(...seen()); })());
  const tune = (tint, hand = null, id = null) => { Object.assign(day.tint, PLAIN, tint); if (hand) { for (const k in day.hand) delete day.hand[k]; Object.assign(day.hand, hand); } S.mood = id; S.fresh = true; };
  const mood = (id) => { const m = MOODS.find((q) => q.id === id); dissolve(); tune(m.tint, m.hand ?? {}, id); setSun(...m.at); ui(); };
  const knob = (id, d) => { if (!turn(day.tint, id, d)) return; S.mood = null; day.set(day.az, day.el); relight(); knobs(); ui(); };
  // what chrome, glaze and window panes reflect indoors: the living room as seen from its middle
  // from one good place in every room; the living room when outside
  const SPOT = { '1f_salon': [3.6, 12.2], '1f_kitchen': [3.2, 1.9], '1f_master': [18.8, 12.2], '1f_master_bath': [17.4, 7.0], '1f_southeast': [18.2, 2.6], '1f_son_bed': [8.6, 2.0], '1f_guest_bed': [13.2, 1.9], '1f_gallery': [9.0, 4.5], gf_foyer: [10.6, 16.9], gf_ramp_hall: [13.3, 7.0], gf_garage: [6.9, 8.6], gf_laundry: [16.6, 7.2], gf_chauffeur: [12.2, 2.6] }; let spot = '1f_salon';
  const seen = () => { const [x, y] = SPOT[spot], z = spot.startsWith('gf') ? plan.Z.GF : plan.Z.F1, l = lookUp(Math.round(x * 2) + 1, Math.round(y * 2) + 1, field[z ? 1 : 0]), d = view.d; return [[x, z + 1.45, -y], l.B * d.level.mean * Math.PI + l.V * d.level.sky + l.L.reduce((s, v, k) => s + v * d.lamps[k][1], 0), day.exposure(l, d)]; }, mirror = () => { view.reflect(...seen()); wake(2); };
  const sight = Object.fromEntries(Object.entries(house.sight).map(([k, l]) => [k, new Set(l.map((g) => g + 8))])); let stood = null; const enter = (id) => { if (id === stood) return; stood = home.room = id; V.near = sight[id] ?? null; if (SPOT[id] && id !== spot) { spot = id; view.queue('room', view.roomStep(...seen())); } };
  // An eye opens until every room looks bright. A film camera is set for the sunny spot and left alone: the rest may be dark. So of the way an eye goes, only part is gone
  const seenBy = (e) => e * (1 - V.film) + V.film * 0.47 * Math.max(0.4, e) ** 0.8;
  // white background for the study models, matched to the current exposure
  const paper = () => { V.mute = S.tones.mute ?? 0; const k = 0.86 / Math.max(0.2, S.exposure || 0.6); V.tone = [0.93 * k, 0.915 * k, 0.88 * k]; };
  // ---- living in it ---------------------------------------------------------------------------
  const sound = new Sound(); const home = new Home({ view, day, house, plan, world, walker, sound, S, wake, calm, solid, relight: () => relight(), say: (t, ms) => hint(t, ms), turned: (still) => { if (still) after(); else if (!view.jobs.room) view.queue('room', view.roomStep(...seen())); if (!still) { S.sun = null; if (S.sheet === 'light') outs(); } } });
  // The day starts where the sun stands. A mood may have put it where it never is on this day in June: then it goes there first, behind a fading picture. When the day stops, light and shadows glide to the end of the last step
  const sunAt = () => solar(plan.bp.project.latitude_deg, Math.max(0.01, home.hour)), live = (on) => { if (on === home.live) return; const at = V.sunAt, s = sunAt(); if (on) { if (day.tint.moon) { dissolve(); tune({}, {}); setSun(s.az, s.el); } else if (Math.hypot(s.el - day.el, (((s.az - day.az + 540) % 360) - 180) * Math.cos((s.el * Math.PI) / 180)) > 1) { dissolve(); setSun(s.az, s.el); } S.sun = null; home.halt(); } else { home.halt(); V.sunAt = at; day.set(s.az, s.el); view.queue('sun', view.sunStep({ ...day })); view.queue('light', view.lightStep({ ...day }, 16, 0.3)); after(); if (at) V.sunAt = [...day.dir]; } home.live = on; ui(); wake(3); };
  // a morning in June, a little after half past five by the sun: in bed, with the light just coming in at the east window
  // To 1959 and back. Behind a black picture: a phone needs a moment the first time, for the programs that draw decay
  let ageing = false; const sharp = {}; /* decay costs the chip more, so each year has its own sharpness, measured once */ const age = async (old) => { if (ageing || old === V.ruin) return; ageing = true; const e = $('dark'); e.className = 'on'; sound.begin(); await new Promise((r) => setTimeout(r, 420)); for (const _ of view.decline()) await pause(); V.ruin = old; home.age(old); const go = home.live; home.halt(); view.sky({ ...day }); mirror(); home.live = go; S.exposure = 0; if (S.study !== 'pbr' || S.mode === 'plan' || S.mode === 'section') { S.study = 'pbr'; if (!inside()) setMode('walk'); } dress(); ui(); sharp[!old] = ratio; if (sharp[old]) ratio = sharp[old]; else if (!window.villa.hold) { S.tones.open = S.tones.clay = V.open = V.clay = 0; gauge(260); step(0); draw(0); } wake(6); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))); e.className = ''; ageing = false; };
  const rise = () => { if (V.ruin) return age(false).then(rise); const bed = home.things.find((t) => t.kind === 'lie'); dissolve(); if (S.mode !== 'walk') { S.mode = 'walk'; S.playing = false; S.glide = null; map.follow = true; dress(); } S.sheet = null; home.hour = 5.6; tune({}, {}); const s = solar(plan.bp.project.latitude_deg, home.hour); $('start').hidden = true; setSun(s.az, s.el); walker.place(18.3, Z['1F'], -12.75); home.sit(bed, true); S.fresh = true; live(true); };
  // what is underfoot, for the sound of steps
  const RUG = [[2.2, 4.5, 14.4, 17.6], [17.2, 18.35, 11.1, 13.6], [7.25, 9.2, 1.75, 2.85], [12.75, 14.6, 1.55, 2.7], [18.05, 20.75, 1.75, 3.85], [17.77, 18.53, 6.35, 7.45]], MAT = [[9.95, 11.55, 17, 18], [10.95, 12.2, 2.1, 2.95]], under = () => { const p = walker.pos, y = -p.z, l = p.y < 1.6 ? 'GF' : p.y < 4.8 ? '1F' : 'RF'; if (l !== 'RF' && (l === '1F' ? RUG : MAT).some(([a, b, c, d]) => p.x > a && p.x < b && y > c && y < d)) return 'rug'; const r = roomAt(plan, p.x, y, l); return r ? r.floor ?? '' : l === 'GF' ? (p.x > plan.fp.x0 && p.x < plan.fp.x1 && y > plan.fp.y0 && y < plan.fp.y1 ? 'gravel' : 'grass') : ''; }; const gait = { at: 0.5, v: 0 };

  // ---- study modes ----------------------------------------------------------------------------
  function dress() {
    const rcc = S.study === 'rcc', plain = S.mode === 'plan'; S.goalTones = { clay: S.study === 'pbr' ? 0 : 1, open: section.on || S.mode === 'section' || S.mode === 'plan' || rcc ? 1 : 0, mute: S.study === 'pbr' ? 0 : 1, film: S.film && S.study === 'pbr' && !plain && S.mode !== 'section' && !section.on ? 1 : 0 }; V.rcc = rcc; V.plain = plain;
    const marks = !inside() && (plain || rcc); overlay.set(marks || (rcc && inside()), plain ? S.floor : null, plain ? Z[S.floor] + 1.25 : 0.03); $('tags').hidden = !marks; view.dirty = true; wake(3);
  }

  // ---- modes ----------------------------------------------------------------------------------
  const veil = $('veil'), vg = veil.getContext('2d');
  // holds the last picture and lets it fade over the next one
  function dissolve() { if (!W || $('load')?.isConnected) return; const k = Math.min(1.5, ratio); veil.width = W * k; veil.height = H * k; renderer.render(); vg.drawImage(renderer.domElement, 0, 0, veil.width, veil.height); veil.className = 'on'; requestAnimationFrame(() => requestAnimationFrame(() => { veil.className = 'off'; })); }
  const room = () => { const d = $('dock').getBoundingClientRect(), m = $('map').getBoundingClientRect(), gone = $('ui').classList.contains('gone'), wide = W > H * 1.15; rig.inset(gone || wide ? 0 : m.bottom, gone || !wide ? 0 : W - m.left, gone ? 0 : H - d.top); };
  function setMode(m) {
    home.seat = null; $('start').hidden = true; if (m === S.mode && m !== 'tour') { if (!inside()) { room(); rig.outside(m, false); } wake(); return; } const was = inside(), old = S.mode; hint(null);
    if (m === 'tour') { if (S.t >= tour.duration - 0.05) S.t = 0; if (old === 'tour') return play(true); if (!was) dissolve(); S.mode = 'tour'; play(true, !was); }
    else { const out = m !== 'walk'; if (was && out) dissolve(); if (!was && !out) { dissolve(); walker.eyeY = walker.pos.y + eye; } if (old === 'tour') S.playing = false; S.glide = null; S.mode = m; }
    S.sheet = m === 'section' || m === 'plan' ? m : null;  if (m === 'plan') { S.floor = map.level; map.follow = false; } else map.follow = true;
    if (m === 'section' && cutNow === null) cutNow = 8.7; ui(); if (!inside()) { room(); rig.outside(m, was); } dress();
  }
  const pose = () => ({ x: walker.pos.x, y: walker.eyeY - eye, z: walker.pos.z, yaw: S.yaw, pitch: S.pitch });
  function play(on, jump = false) {
    S.playing = on; if (on) { S.glide = null; const q = tourAt(tour, S.t), d = Math.hypot(q.x - walker.pos.x, q.z - walker.pos.z), far = Math.abs(q.y - walker.pos.y) > 0.6 || d > 14; if (jump || far) { if (!jump) dissolve(); S.blend = null; } else if (d > 0.5) { const r = nav.route(walker.pos, q); if (r) { S.glide = new Glide(r); S.steer = true; } S.blend = null; } else S.blend = { from: pose(), t: 0 }; if (S.glide) S.blend = { from: null, t: 0 }; }
    else if (S.mode === 'tour') { S.glide = null; } ui(); wake();
  }
  // stop the tour where it is; the visitor can look round and walk on from there
  function halt() { if (S.mode === 'tour' && S.playing) { S.playing = false; S.glide = null; walker.place(walker.pos.x, walker.pos.y, walker.pos.z); S.lookY = S.yaw; S.lookP = S.pitch; ui(); } }
  function hop(d) { home.seat = null; const m = clamp((tourAt(tour, S.t).stop ?? 0) + d, 0, plan.stops.length - 1); dissolve(); S.t = tour.stopT[m] + 0.01; S.glide = S.blend = null; const q = tourAt(tour, S.t); walker.place(q.x, q.y, q.z); S.yaw = S.lookY = q.yaw; S.pitch = S.lookP = q.pitch; ui(); wake(3); }
  function go(x, y, level) {
    home.stand(); const c = nav.nearest(x, Z[level], -y, 16) ?? (level === 'GF' ? { x, y: 0, z: -y } : null); if (!c) return hint('There is no floor at that point on this storey.', 2600);
    if (!inside()) { dissolve(); S.mode = 'walk'; S.sheet = null; map.follow = true; walker.place(c.x, c.y, c.z); S.lookP = S.pitch = 0; ui(); dress(); return; }
    S.mode = 'walk'; S.playing = false; const from = walker.pos, r = nav.route(from, c); if (!r || calm) { dissolve(); walker.place(c.x, c.y, c.z); } else { S.glide = new Glide(r); S.steer = true; map.goal = { x: c.x, y: -c.z, level }; } map.follow = true; big(false); ui(); wake();
  }

  // ---- interface ------------------------------------------------------------------------------
  const map = new Minimap($('plan'), $('me'), plan, house, go), sheet = $('sheet'), PLAY = 'M6.5 4l9 6-9 6z', STOP = 'M7 4.5v11M13 4.5v11', AGAIN = 'M15.5 10a5.5 5.5 0 1 1-1.7-4M15.8 3v3.4h-3.4';
  let hintT = 0; function hint(t, ms = 0) { const e = $('hint'); clearTimeout(hintT); e.hidden = !t; if (t) { e.textContent = t; if (ms) hintT = setTimeout(() => hint(null), ms); } }
  const big = (on) => { free = null; $('map').classList.toggle('big', on); $('ui').classList.toggle('plan', on); $('grow').setAttribute('aria-pressed', on); map.resize(); wake(); };
  const range = (id, label, min, max, step, value, text) => `<label>${label}<input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${text}</output></label>`;
  const compass = (a) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((a % 360) + 360) % 360) / 45) % 8];
  const SHEETS = {
    light: () => [`<div class="row tabs">${[['moods', 'Moods'], ['adjust', 'Adjust'], ['sun', 'Day']].map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}<button data-reset>Reset</button></div>`, S.tab === 'moods' ? `<div class="row">${suns.map((s) => `<button data-sun="${s.id}">${s.name}</button>`).join('')}</div>${[0, 3].map((k) => `<div class="row">${MOODS.slice(k, k + 3).map((m) => (V.ruin && m.lamps ? '' : `<button data-mood="${m.id}">${m.name}</button>`)).join('')}</div>`).join('')}`
      : S.tab === 'adjust' ? `<div class="knobs">${KNOBS.map(([k, n]) => `<div data-knob="${k}" role="group" aria-label="${n}"><button data-turn="-1" aria-label="${/our$/.test(n) ? 'Warmer' : 'Less'}">−</button><span>${n}<output>${told(day.tint, k, day.el)}</output></span><button data-turn="1" aria-label="${/our$/.test(n) ? 'Cooler' : 'More'}">+</button></div>`).join('')}</div>`
      : `<div class="row"><button data-live="rise">Wake up here</button><button data-live="pass">Let the day pass</button><button data-live="rain">Let it rain</button></div>${range('az', day.tint.moon ? 'Moon' : 'Direction', 0, 360, 1, day.az, `${compass(day.az)} ${Math.round(day.az)}°`)}${range('el', 'Height', -12, 64, 0.5, day.el, `${day.el.toFixed(0)}°`)}`],
    look: () => [`<div class="row"><button data-year="1931">1931, lived in</button><button data-year="1959">1959, left empty</button>${home.loose.out ? '<button data-tidy>Tidy up</button>' : ''}</div><div class="row"><button data-film="1">Film camera</button><button data-film="0">Clear eye</button><button data-photo>Save picture</button></div>${V.ruin ? '<p>In the war the house held hay and lost its windows. By 1959 it stood empty. What lies where is our guess.</p>' : ''}`],
    study: () => [`<div class="row">${[['pbr', 'Materials'], ['clay', 'White clay'], ['rcc', 'Structure']].map(([k, n]) => `<button data-study="${k}">${n}</button>`).join('')}</div>${S.study === 'rcc' ? `<p class="key"><span><i style="background:#a03f2f"></i>Pilotis, ${plan.grid.bay_spacing_m.toFixed(2)} m grid</span><span><i style="background:#a9a49a"></i>Slabs, ${plan.T.toFixed(2)} m</span><span><i style="background:#c79a4b"></i>Ramps and stair</span></p>` : ''}`],
    section: () => [range('cut', 'Cut height', 0.4, 8.6, 0.02, S.cut, `${S.cut.toFixed(2)} m`)],
    plan: () => [`<div class="row">${Object.entries(LEVEL).map(([k, n]) => `<button data-plan="${k}">${n}</button>`).join('')}</div>`],
  };
  let shown = null, said = -1; function ui() { $('ui').classList.toggle('floor', S.sheet === 'plan'); const dark = S.film && S.study === 'pbr' && S.mode !== 'plan' && S.mode !== 'section'; document.body.classList.toggle('film', dark); if (map.night !== dark) { map.dark(dark); wake(); }
    const key = S.sheet && `${S.sheet}${S.sheet === 'study' ? S.study : S.sheet === 'look' ? `${V.ruin}${home.loose.out}` : S.sheet === 'light' ? `${S.tab}${V.ruin}${day.tint.moon}` : ''}`; if (key !== shown) { shown = key; sheet.hidden = !S.sheet; if (S.sheet) sheet.innerHTML = SHEETS[S.sheet]().join(''); }
    const on = (q, f) => document.querySelectorAll(q).forEach((b) => { const v = f(b.dataset); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); });
    on('[data-mode]', (d) => d.mode === S.mode); on('[data-study]', (d) => d.study === S.study); on('[data-year]', (d) => (d.year === '1959') === V.ruin); on('[data-film]', (d) => (d.film === '1') === S.film); on('[data-sun]', (d) => d.sun === S.sun && !S.mood); on('[data-mood]', (d) => d.mood === S.mood); on('[data-tab]', (d) => d.tab === S.tab); on('[data-live]', (d) => (d.live === 'pass' && home.live) || (d.live === 'rain' && home.raining)); on('[data-plan]', (d) => d.plan === S.floor); on('[data-floor]', (d) => d.floor === map.level);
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
  sheet.onclick = (e) => { const d = e.target.closest('button')?.dataset; if (!d) return; if (d.tab) { S.tab = d.tab; ui(); } if (d.mood) mood(d.mood); if (d.turn && !held.n) knob(e.target.closest('[data-knob]').dataset.knob, +d.turn); if ('reset' in d) { dissolve(); const low = day.tint.moon; tune({}, {}); low ? setSun(suns[2].az, suns[2].el) : home.live ? relight() : setSun(day.az, day.el); knobs(); ui(); } if ('tidy' in d) { dissolve(); home.loose.tidy(); ui(); wake(3); } if (d.sun) { const s = suns.find((q) => q.id === d.sun); dissolve(); tune({}, S.mood ? {} : null); setSun(s.az, s.el); outs(); ui(); } if (d.live === 'rise') return rise(); if (d.live === 'rain') { home.raining = !home.raining; sound.begin(); ui(); wake(3); } else if (d.live) { live(!home.live); outs(); } if (d.study) { S.study = d.study; dress(); ui(); } if ('photo' in d) photo(); if (d.year) age(d.year === '1959'); if (d.film) { S.film = d.film === '1'; dress(); ui(); wake(3); } if (d.plan) { S.floor = map.level = d.plan; dress(); ui(); } };
  // a finger that stays on a button goes on turning
  const held = { n: 0, t: 0 }, loose = () => clearTimeout(held.t); sheet.onpointerdown = (e) => { const b = e.target.closest('[data-turn]'); loose(); held.n = 0; if (!b) return; const go = (ms) => { held.t = setTimeout(() => { held.n++; knob(b.closest('[data-knob]').dataset.knob, +b.dataset.turn); go(170); }, ms); }; go(420); }; for (const t of ['pointerup', 'pointercancel', 'pointerleave']) sheet.addEventListener(t, loose);
  function knobs() { sheet.querySelectorAll('[data-knob]').forEach((k) => { k.querySelector('output').textContent = told(day.tint, k.dataset.knob, day.el); }); }
  /* the sliders stand where the sun stands, also while it moves by itself */ const outs = () => { knobs(); if ($('az')) { if (home.live) { $('az').value = day.az; $('el').value = day.el; } $('az').nextElementSibling.textContent = `${compass(day.az)} ${Math.round(day.az)}°`; $('el').nextElementSibling.textContent = `${day.el.toFixed(0)}°`; } };
  const slide = (final) => (e) => { if (e.target.id === 'cut') { S.cut = +e.target.value; e.target.nextElementSibling.textContent = `${S.cut.toFixed(2)} m`; wake(); } else if (/^(az|el)$/.test(e.target.id)) { setSun(+$('az').value, +$('el').value, final); outs(); ui(); } }; sheet.oninput = slide(false); sheet.onchange = slide(true);
  $('play').onclick = () => { if (S.playing) halt(); else { if (S.t >= tour.duration - 0.05) S.t = 0; play(true); } }; $('prev').onclick = () => hop(-1); $('next').onclick = () => hop(1); $('grow').onclick = () => big(!$('map').classList.contains('big'));
  $('start').onclick = () => { sound.begin(); rise(); };
  $('sound').onclick = () => { const v = sound.toggle(); $('sound').classList.toggle('on', v); $('sound').setAttribute('aria-pressed', v); }; const chip = $('use'); chip.onclick = () => { if (home.pick) { sound.begin(); home.use(home.pick); } };
  document.addEventListener('visibilitychange', () => { if (sound.on) sound.ctx?.[document.hidden ? 'suspend' : 'resume'](); });
  const bare = (on) => { $('ui').classList.toggle('gone', on); $('show').hidden = !on; room(); wake(); }; $('hide').onclick = () => bare(true); $('show').onclick = () => bare(false);

  const line = (x, y) => new Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(rig.cam).sub(rig.cam.position).normalize(); let dimmed = null; // from the eyes through a place on the screen
  const input = new Input($('view'), $('stick'), {
    first: inside, tap: (x, y) => { if (!inside()) return; const c = rig.cam.position, d = line(x, y); if (home.loose.held) return home.give(c, d); const t = home.touch(c, d); if (t) home.use(t); },
    // a finger that begins on the thing in the hand turns it; one that stays on a lamp dims it
    grip: (x, y) => S.mode === 'walk' && home.loose.under(rig.cam.position, line(x, y)), roll: (dx, dy) => { home.loose.roll(dx, dy); wake(); },
    hold: (x, y) => { const t = inside() && !home.loose.held ? home.touch(rig.cam.position, line(x, y)) : null; if (t?.kind !== 'lamp') return false; dimmed = { t, v: Math.sqrt(home.level(t.ch)) }; home.told2 = true; hint(`${t.name}: slide up or down`); return true; },
    dim: (dy) => { const q = dimmed; q.v = clamp(q.v - dy / (0.4 * H), 0, 1); const v = q.v < 0.06 ? 0 : q.v; home.dim(q.t, v * v); hint(`${q.t.name}: ${v ? `${Math.round(v * 100)} %` : 'off'}`); }, dimmed: () => { dimmed = null; hint(null); }, touch: () => { sound.begin(); halt(); if (S.glide) S.steer = false; if ($('map').classList.contains('big')) big(false); wake(); },
    look: (dx, dy, mouse, quick) => { const k = ((rig.lens * Math.PI) / 180 / Math.min(H, 900)) * (mouse ? 1.5 : 1.7 + 1.5 * quick); /* a slow finger aims, a quick one turns round */ S.lookY -= dx * k; S.lookP = clamp(S.lookP - dy * k * 0.85, -1.25, 1.25); wake(); },
    orbit: (dx, dy) => { S.mode === 'plan' ? rig.pan(dx, dy, H) : rig.drag(dx, dy, H); wake(); }, pan: (dx, dy) => { rig.pan(dx, dy, H); wake(); }, zoom: (f) => { if (!inside()) { rig.zoom(f); wake(); } },
    key: (c) => { const m = { Digit1: 'walk', Digit2: 'tour', Digit3: 'orbit', Digit4: 'section', Digit5: 'plan' }[c]; if (m) setMode(m); else if (c === 'KeyE') { if (home.pick) { sound.begin(); home.use(home.pick); } } else if (c === 'KeyF') full(); else if (c === 'KeyH') bare(!$('ui').classList.contains('gone')); else if (c === 'Space' && S.mode === 'tour' && document.activeElement === document.body) $('play').click(); else if (c === 'Escape') { bare(false); big(false); if (S.mode === 'tour') halt(); } wake(); } });

  // Full screen: the bars of the browser go, a phone turns on its side and does not fall asleep. However it is left, by the button or by the way back of the phone, all of that is undone
  const page = document.documentElement, whole = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null; let awake = null;
  const stayAwake = async () => { awake = whole() && !document.hidden ? await navigator.wakeLock?.request('screen').catch(() => null) : (awake?.release(), null); };
  const full = async () => { try { if (whole()) { await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document); return; } await (page.requestFullscreen ?? page.webkitRequestFullscreen).call(page, { navigationUI: 'hide' }); if (matchMedia('(pointer: coarse)').matches) await screen.orientation?.lock?.('landscape').catch(() => {}); } catch { hint('Full screen is not possible in this window. Open the file in Chrome itself.', 5000); } };
  const filled = () => { const on = !!whole(), e = $('full'); e.setAttribute('aria-pressed', on); e.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); e.querySelector('path').setAttribute('d', on ? 'M7.5 3v4.5H3M17 7.5h-4.5V3M12.5 17v-4.5H17M3 12.5h4.5V17' : 'M3 7.5V3h4.5M12.5 3H17v4.5M17 12.5V17h-4.5M7.5 17H3v-4.5'); if (!on) try { screen.orientation?.unlock?.(); } catch { /* some browsers have no lock to open */ } stayAwake(); measure(); };
  $('full').onclick = full; for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, filled); document.addEventListener('visibilitychange', stayAwake);

  // ---- each frame -----------------------------------------------------------------------------
  const at = new Vector3(), foot = walker.pos.clone(), ahead = new Vector3();
  function step(dt) {
    let busy = false; const mv = input.move();
    if (inside()) {
      const active = Math.hypot(mv.x, mv.y) > 0.01;
      if (active) { hint(null); home.stand(); if (S.mode === 'tour') { halt(); S.mode = 'walk'; ui(); } if (S.glide) { S.glide = null; map.goal = null; } }
      if (S.glide) { busy = true; const st = S.glide.update(walker, dt); if (S.steer) { const g = S.glide, q = g.at(g.s + 1.6), dx = q.x - walker.pos.x, dz = q.z - walker.pos.z; if (Math.hypot(dx, dz) > 0.5 && g.length - g.s > 0.9) { S.lookY += wrap(Math.atan2(-dx, -dz) - S.lookY) * (1 - Math.exp(-dt * 3.4)); S.lookP += (Math.atan2(q.y - walker.pos.y, 1.6) * 0.5 - S.lookP) * (1 - Math.exp(-dt * 2.5)); } }
        if (st !== 'going') { const end = S.glide.r[S.glide.r.length - 1]; if (st === 'stuck') { dissolve(); walker.place(end.x, end.y, end.z); } S.glide = null; map.goal = null; if (S.mode === 'tour' && S.playing) S.blend = { from: pose(), t: 0 }; } }
      else if (S.mode === 'tour' && S.playing) {
        busy = true; if (S.blend) { S.blend.from ??= pose(); S.blend.t = Math.min(1, S.blend.t + dt / 1.1); } else S.t = Math.min(tour.duration, S.t + dt);
        const q = tourAt(tour, S.t), b = S.blend, k = b ? b.t * b.t * (3 - 2 * b.t) : 1, f = b?.from ?? q; walker.pos.set(f.x + (q.x - f.x) * k, f.y + (q.y - f.y) * k, f.z + (q.z - f.z) * k); walker.eyeY = walker.pos.y + eye; walker.eyeV = 0; walker.safe.copy(walker.pos); walker.v.x = walker.v.z = 0; S.yaw = f.yaw + wrap(q.yaw - f.yaw) * k; S.pitch = f.pitch + (q.pitch - f.pitch) * k; S.lookY = S.yaw; S.lookP = S.pitch; if (b && b.t >= 1) S.blend = null; if (S.t >= tour.duration) { S.playing = false; ui(); } speak();
      } else {
        const v = plan.player.walk_speed_mps + (plan.player.sprint_speed_mps - plan.player.walk_speed_mps) * mv.run, s = Math.sin(S.yaw), c = Math.cos(S.yaw); if (active || walker.speed > 0.01 || !walker.grounded || Math.abs(walker.eyeY - walker.pos.y - eye) > 1e-3) { walker.step(dt, (mv.x * c - mv.y * s) * v, (-mv.x * s - mv.y * c) * v); busy = true; }
      }
      const e = 1 - Math.exp(-dt * 48), a = S.lookY - S.yaw, b = S.lookP - S.pitch; if (Math.abs(a) + Math.abs(b) > 1e-4) { S.yaw += a * e; S.pitch += b * e; busy = true; }
      const e2 = home.eye(at.set(walker.pos.x, walker.eyeY, walker.pos.z), dt); rig.first(e2.x, e2.y, e2.z, S.yaw, S.pitch); if (home.seat && home.sat < 1 || home.back) busy = true;
      const went = walker.pos.distanceTo(foot); foot.copy(walker.pos); // The faster somebody goes, the longer the stride: 0.8 m at a stroll, 1.1 m at a brisk walk, on stairs less. Whoever stops sets the other foot down beside the first
      if (dt > 0) gait.v += (Math.min(6, went / dt) - gait.v) * (1 - Math.exp(-dt * 10)); if (went < 0.6) gait.at += went / ((0.45 + 0.26 * gait.v) * (walker.stairs > 0.35 ? 0.65 : 1)); const down = gait.v < 0.3 && gait.at > 0.66; if (gait.at >= 1 || down) { gait.at = down ? 0.5 : gait.at % 1; const f = under(); sound.foot(f, down ? 0.4 : gait.v, /gravel|grass|paver/.test(f) && (f !== 'gravel' || home.open > 0.4) ? home.wet : 0, V.ruin && !/gravel|grass/.test(f) ? 1 : 0); } else if (gait.v < 0.05) gait.at = 0.5;
    } else { if (Math.abs(mv.x) + Math.abs(mv.y) > 0) { rig.pan(-mv.x * dt * 500, mv.y * dt * 500, H); } busy = rig.update(dt) || busy; }
    // where the building is cut
    const goal = S.mode === 'section' ? S.cut : S.mode === 'plan' ? Z[S.floor] + 1.2 : null; if (goal !== null) { cutNow ??= 8.7; const d = goal - cutNow; if (Math.abs(d) > 0.004) { cutNow += d * (1 - Math.exp(-dt * 9)); busy = true; } else if (cutNow !== goal) { cutNow = goal; busy = true; } } else if (cutNow !== null) { if (inside() || cutNow > 8.6) { cutNow = null; section.set(null); dress(); } else { cutNow += (8.8 - cutNow) * (1 - Math.exp(-dt * 7)); busy = true; } }
    section.set(cutNow);
    for (const k of ['open', 'clay', 'mute', 'film']) { const g = S.goalTones[k], v = S.tones[k] ?? 0; if (Math.abs(g - v) > 0.003) { S.tones[k] = v + (g - v) * (1 - Math.exp(-dt * 7)); busy = true; } else S.tones[k] = g; } V.open = S.tones.open; V.clay = S.tones.clay; V.film = S.tones.film;
    // the eye gets used to the light
    const p = walker.pos, l = inside() ? lightAt(p.x, -p.z, p.y) : OPEN; enter(inside() ? roomAt(plan, p.x, -p.z, p.y < 1.6 ? 'GF' : p.y < 4.8 ? '1F' : 'RF')?.id ?? '' : ''); home.open = l.V; if (home.step(dt, rig.cam.position, inside() && p.y > 1.6 && p.y < 4.8)) busy = true; if (home.carry(dt, rig.cam)) busy = true; if (again && !view.jobs.light) relight(); V.day = Math.min(1, view.d.level.mean * 1.6); const open = day.exposure(l, view.d) * (1 + 0.16 * clamp(1.2 - 2.4 * l.V, 0, 1)) * (1 - 0.12 * S.tones.clay) * (1 + 0.2 * home.wet * clamp(l.V * 2 - 0.4, 0, 1)) * (V.ruin ? 1.45 : 1), want = seenBy(open) * day.tint.bright, ex = S.exposure || want; S.exposure = Math.abs(want - ex) < 0.002 ? want : ex + (want - ex) * (1 - Math.exp(-dt * (S.fresh ? 60 : 2.6))); if (S.exposure !== want) busy = true; { const n = day.tint.moon && S.study === 'pbr' && S.mode !== 'plan' && S.mode !== 'section' ? 1 - clamp(day.lamplit * 1.6 - 0.3, 0, 1) : 0, d = n - V.night; /* where lamps light the room the eye sees as by day */ V.night = Math.abs(d) < 0.004 ? n : V.night + d * (1 - Math.exp(-dt * (S.fresh ? 60 : 2.6))); if (V.night !== n) busy = true; } S.fresh = false; V.exposure = S.exposure; V.inside = inside() ? clamp(1.25 - l.V * 3, 0, 1) : 0; paper();
    V.fog = [rig.dist + 45 - 15 * home.wet, rig.dist + 230 - 30 * home.wet]; V.F = Math.max(0.3, rig.cam.position.y); return busy;
  }
  // the label beside the thing that can be used from here
  let shownPick = '', next = null, free = null, wideUse = 0, beat = 0; new ResizeObserver(() => { free = null; wake(); }).observe($('dock')); function offer() { if (beat++ % 4 === 0 || need < 2 || S.mode !== 'walk') { const t = S.mode === 'walk' && !S.glide && S.study === 'pbr' ? home.loose.held ? home.undo : home.reach(rig.cam.position, rig.cam.getWorldDirection(ahead)) : null, sure = t === home.pick || t === next || !home.pick || t === home.undo || home.pick === home.undo || need < 2 || S.mode !== 'walk'; /* another thing has to be the nearer one twice running, or the label hops to and fro between two */ next = t; if (sure) home.pick = t; const w = sure ? (t ? home.word(t) : '') : shownPick; if (w !== shownPick) { shownPick = w; chip.hidden = !t; if (t) { chip.textContent = w; wideUse = chip.offsetWidth; } } } const t = home.pick; if (!t) return; if (!t.p || (t.kind === 'back' && !home.loose.held)) return; const v = ahead.copy(t.kind === 'door' ? t.mid : t.p), hand = t.kind === 'back' ? (home.loose.held.r * H) / (v.distanceTo(rig.cam.position) * 2 * Math.tan((rig.cam.fov * Math.PI) / 360)) + 10 : 0; /* how large the thing in the hand looks: the words stand beside it, on a narrow screen above it */ if (!hand) v.y += Math.min(0.22, t.r); v.project(rig.cam); const side = hand && W > H; if (!free) { const m = $('map').getBoundingClientRect(), d = $('dock').getBoundingClientRect(), t = $('title').getBoundingClientRect(); free = { m, t, d }; } const w2 = wideUse / 2 + 8, x = clamp((v.x * 0.5 + 0.5) * W - (side ? hand + w2 : 0), w2, W - w2), low = free.d.left - w2 < x && x < free.d.right + w2 ? free.d.top - 10 : H - 10, over = (r) => (x + w2 > r.left && x - w2 < r.right ? r.bottom + 50 : 50); chip.style.transform = `translate(${x.toFixed(2)}px,${clamp((0.5 - v.y * 0.5) * H + (side ? 20 : hand ? -hand : -12), Math.min(low, Math.max(over(free.m), over(free.t))), low).toFixed(2)}px) translate(-50%,-100%)`; }
  function draw(dt) {
    fit(); if (walker.pos.y > 1 && !$('start').hidden) $('start').hidden = true; const l = place(); V.drift += dt * (0.004 + 0.006 * home.gust.e) * (home.live ? 5 : 1); if (view.glide(dt)) wake(1); renderer.render(); if (view.left?.gone) wake(1); /* the finer picture is just going: not to stop halfway */ if (view.work()) wake(1); offer(); if (!$('tags').hidden) overlay.update(rig.cam, W, H);
    const lv = map.level, fov = 2 * Math.atan(Math.tan((rig.lens * Math.PI) / 360) * rig.aspect), more = map.draw(S.mode === 'plan' ? null : { x: walker.pos.x, y: -walker.pos.z, yaw: S.yaw, fov, level: l }, dt); if (map.level !== lv) ui(); return more;
  }
  // A canvas that changes its size is empty until something is drawn on it. So it changes only here, in the same moment as the next whole picture is drawn: an empty one never reaches the screen
  const fit = () => { const w = Math.round(W * ratio), h = Math.round(H * ratio), c = view.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } };
  // Standing still there is time: sixteen slightly shifted pictures added up. Then nothing more is drawn. The size stays as it is: changing it
  // would hold up the first step of the next walk.
  let idle = 0, began = 0, series = 16;
  // where the lens is made sharp: at the thing within reach, or else where the look ends
  const sharpen = () => { const f = home.pick && !home.loose.held ? rig.cam.position.distanceTo(home.pick.kind === 'door' ? home.pick.mid : home.pick.p) : world.first(rig.cam.position, rig.cam.getWorldDirection(ahead), 40) ?? 40; V.focus = Math.max(0.35, f); V.lens = inside() && S.mode === 'walk' ? (home.loose.held ? 0.0012 : 0.011) : 0; /* with something close before the eyes the lens is made small, so that both it and the room are sharp */ return view.series(); };
  // What is seen now as a file: every dot of the screen, all shifted pictures of a series at once, without the buttons
  const photo = async () => { hint('Taking the picture.'); await new Promise((r) => setTimeout(r, 60)); const r = ratio; ratio = Math.min(3, Math.max(devicePixelRatio, 1900 / W)); fit(); const n = sharpen(); for (let k = 1; k <= n; k++) renderer.render(k); view.canvas.toBlob((b) => { if (!b) return hint('This browser did not hand out the picture.', 3000); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `villa-savoye-${V.ruin ? 1959 : 1931}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); hint('Picture saved with your downloads.', 3000); }, 'image/jpeg', 0.93); ratio = r; fit(); wake(4); };
  function rest() { if (++idle === 120 && !sure && total > 60 && ratio < 0.75 * Math.min(devicePixelRatio, 2.6) && S.mode === 'walk' && S.study === 'pbr' && !window.villa.hold) { sure = true; const r = ratio, left = view.left; view.left = null; gauge(150); if (ratio < r * 1.06) ratio = r; view.left = left; view.wasAt = null; step(0); draw(0); return wake(2); /* back to the visitor's own eyes and drawn at once: what was drawn to be timed is not for the screen */ } if (idle < 8 || window.villa.hold) return; const n = idle === 8 ? (series = sharpen()) : series; if (idle >= 8 + n) { if (home.small && idle & 1) view.quiet(rig.cam); return; } /* dust and steam: 30 times a second, over the finished picture */ if (idle === 8) began = performance.now(); /* a slow device stops after 3 s with the frames it has */ if (performance.now() - began > 3000 || renderer.render(idle - 7) === false) idle = 99; }
  const measure = () => { free = null; const was = W * H; W = innerWidth; H = innerHeight; if (window.villa?.cost && was > 0) ratio = Math.min(devicePixelRatio, 2.6, Math.max(Math.min(least, ratio), ratio * Math.sqrt(was / (W * H)))); /* a larger window gets the same number of dots, not more work */ rig.resize(W, H); map.resize(); if (!inside()) { room(); rig.goal.H = rig.home(S.mode).H; } wake(3); }; addEventListener('resize', measure); addEventListener('orientationchange', () => setTimeout(measure, 250));

  // ---- pace -----------------------------------------------------------------------------------
  // A screen may ask for 120 pictures a second. Pictures that take 10 ms would then be on show for one beat, then two, then one: that is what
  // stutters, although the mean looks fine. So each gets the same time, 1/60 s, unless the device is quick enough for every beat.
  const SHARE = 10.5; let gap = 9.6, last = 0, even = 1 / 60, late = 0, drawn = 0, least = 1.1, due = 0, total = 0, sure = false;
  // How long does this device take for a picture of the furnished living room? The sharpness is chosen so that it fits, with room for heat and for the work of the passing day.
  // The first pictures are always slow: shaders and textures are only then made ready, and the graphics chip wakes up from a low clock rate. So the quickest
  // of many counts, and a device is called slow only if none of them was quick. If the result is low, it is checked once more when somebody has stood
  // still for two seconds and everything is warm; then the sharpness can only go up.
  function gauge(ms = 900) {
    const gl = view.gl, px = new Uint8Array(4), top = Math.min(devicePixelRatio, 2.6), near = V.near, time = (r, n, ms) => { ratio = r; fit(); const from = performance.now(); let t = 1e9; for (let k = 0; k < 2 || (k < n && performance.now() - from < (t > 90 ? 2 * ms : ms)); k++) { const a = performance.now(); view.render(rig.cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t = Math.min(t, performance.now() - a); } return t; };
    rig.first(3.4, plan.Z.F1 + 1.6, -11.4, Math.PI - 0.1, -0.16); const r0 = Math.min(top, 1.6), a = (V.near = null, time(r0, 24, ms)); if (a > 90) { V.near = near; ratio = Math.min(devicePixelRatio, 1); return; } const r1 = r0 * 0.6, b = time(r1, 16, ms / 3), each = Math.max(0.02 * a, a - b) / (r0 * r0 - r1 * r1), base = Math.max(0, a - each * r0 * r0); V.near = near;
    ratio = Math.min(top, Math.max(least, Math.sqrt(Math.max(0, SHARE - base) / each))); if (base + each * ratio * ratio < 5.2) gap = 0; window.villa.cost = { base: +base.toFixed(2), each: +each.toFixed(2), ratio: +ratio.toFixed(2) };
  }
  function tick(now) {
    requestAnimationFrame(tick); const since = now - last; if (since < gap) return; last = now; let dt = Math.min(0.1, since / 1000); if (Math.abs(dt - even) < 0.0025) dt = even += (dt - even) * 0.1; else even = dt; // the time stamps tremble a little, the screen does not
    const busy = step(dt); if (busy) wake(1); if (need <= 0) { drawn = late = 0; return rest(); } need--; idle = 0; total++; if (draw(dt)) wake(1);
    // If pictures keep coming late, a little sharpness is given up, never the pace; and that is done in a moment without movement, where it does not show
    if (window.villa.hold || villa.cost === undefined) return; if (++drawn > 20 && since > 21) late++; if (drawn >= 170) { if (late > 14 && ratio > least) { due = Math.max(least, ratio * 0.88); sure = true; } drawn = 20; late = 0; } if (due && (drawn > 110 || (walker.speed < 0.05 && Math.abs(S.lookY - S.yaw) < 0.002))) { ratio = due; due = 0; drawn = 0; wake(2); }
  }

  // ---- go -------------------------------------------------------------------------------------
  Object.assign(S, { goalTones: { open: 0, clay: 0, mute: 0, film: 1 } }); window.villa = { S, plan, house, walker, tour, rig, day, home, sound, live, rise, age, mirror, nav, world, renderer, view, section, setMode, setSun, suns, go, hop, play, step, draw, wake, dress, ui, hold: false, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, surface: view.size, ratio }) };
  measure(); setSun(suns[2].az, suns[2].el); dress(); ui(); view.ready(); bar(0.95); await pause(); gauge(); step(0); draw(1); bar(1); villa.ms = Math.round(performance.now() - t0);
  $('load').classList.add('off'); setTimeout(() => $('load').remove(), 700); requestAnimationFrame(tick); hint(touch ? 'Left thumb walks. Right thumb looks.' : 'W A S D to walk. Drag to look.', 9000);
  // in idle moments: get the cut-open shaders and the route cells ready, a few milliseconds at a time
  // a phone may take the graphics chip away while the page is in the background: give everything back when it returns
  view.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); view.gone = true; view.jobs = {}; });
  view.canvas.addEventListener('webglcontextrestored', async () => { const h = await openHouse(data); view.h = { ...house, ...h }; view.build(); for (const _ of view.surfaces()); view.lines(view.gridData); const pics = await h.pics; view.pictures(pics); view.jobs = {}; view.gone = false; if (V.ruin) for (const _ of view.decline()); setSun(day.az, day.el); wake(5); });
  setTimeout(() => { view.warm(); const warm = nav.warm(walker.pos); (function more() { if (need <= 0) { const t = performance.now(); while (performance.now() - t < 5) if (warm.next().done) return; } setTimeout(more, 40); })(); }, 1500);
}
start().catch((e) => { fail(`The model could not start: ${e.message}`); throw e; });
