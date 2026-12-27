// What the house does when somebody lives in it: doors, lamps, fire, water, seats, clocks and the passing of the day.
// Every change is made once and then left alone; only things that are moving right now ask for new pictures.
import { Matrix4, Vector3 } from 'three';
import { solar } from './daylight.js';

const DEG = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const HOUR = 30; // seconds that one hour of the day takes when it is left to pass; the night goes by six times as fast

export class Home {
  // o: { view, day, house, plan, world, walker, sound, S (what the visitor is doing), wake, relight (after a switch), sunAt (put the sun somewhere at once) }
  constructor(o) {
    Object.assign(this, o); this.v = new Vector3(); this.hour = 19.5; this.live = false; this.t = 0; this.fire = this.day.on[this.day.ch.indexOf('fire')]; this.seat = null; this.pick = null; const Z = this.plan.Z.F1;
    const { GF, RF } = this.plan.Z; this.things = this.house.things.map((t) => ({ ...t, p: new Vector3(t.at[0], t.at[2], -t.at[1]), base: t.at[2] < Z ? GF : t.at[2] < RF ? Z : RF })); this.doors = this.things.filter((t) => t.kind === 'door').map((t) => Object.assign(t, { open: true, a: t.rest, mid: t.p.clone() })); this.clocks = this.things.filter((t) => t.kind === 'clock'); this.hearth = this.things.find((t) => t.kind === 'fire'); this.taps = this.things.filter((t) => t.kind === 'tap').map((t) => Object.assign(t, { flow: 0, open: false, level: 0, out: new Vector3(t.spout[0], t.spout[2], -t.spout[1]) })); this.tub = this.taps.find((t) => t.pool); this.floor = Z;
    this.raining = false; this.wet = 0; this.drop = -1; this.gust = { at: 5, run: 0, e: 0 }; const span = (n) => this.house.spans.findIndex((s) => s[3] === n), box = (s) => new Vector3((s[4] + s[7]) / 2, (s[5] + s[8]) / 2, (s[6] + s[9]) / 2); this.curtains = this.house.spans.filter((s) => /^cloth/.test(s[3] ?? '')).map((s) => ({ name: s[3], g: span(s[3]), k: /w:salon/.test(s[3]) ? 1 : /e:salon/.test(s[3]) ? 0.3 : 0.4, door: /bedroom/.test(s[3]) ? this.doors.find((d) => d.id === 'terrace-bed') : null })); this.leak = box(this.house.spans[span('rain:hall')]);
    for (const d of this.doors) this.swing(d); this.setClocks();
  }
  // ---- things that turn ------------------------------------------------------------------------------
  turn(name, x, y, z, axis, a) { const m = (this.view.set.turn[name] ??= new Matrix4()), r = new Matrix4().makeRotationAxis(axis, a), t = new Matrix4(); m.makeTranslation(x, y, z).multiply(r).multiply(t.makeTranslation(-x, -y, -z)); }
  swing(d) { this.turn(`door:${d.id}`, d.hinge[0], 0, -d.hinge[1], UP, (d.a - d.rest) * DEG); const a = d.a * DEG, r = d.w * 0.8; d.mid.set(d.hinge[0] + Math.cos(a) * r, d.base + 1.05, -(d.hinge[1] + Math.sin(a) * r)); }
  setClocks() { const h = this.hour; for (const c of this.clocks) { const n = this.v.set(c.axis[0], c.axis[2], -c.axis[1]).normalize(); this.turn(`hand:${c.id}:h`, c.p.x, c.p.y, c.p.z, n, -(h / 12) * 2 * Math.PI); this.turn(`hand:${c.id}:m`, c.p.x, c.p.y, c.p.z, n, -(h % 1) * 2 * Math.PI); } }
  // the hour that belongs to a place of the sun, for the clocks
  setSun(az, el) { let a = 0, b = 24; if (el < -0.5 && az > 180) { a = 12; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; solar(this.plan.bp.project.latitude_deg, m).el > el ? (a = m) : (b = m); } } else for (let k = 0; k < 30; k++) { const m = (a + b) / 2; solar(this.plan.bp.project.latitude_deg, m).az < az ? (a = m) : (b = m); } this.hour = (a + b) / 2; this.setClocks(); }

  // ---- what a visitor can use from here --------------------------------------------------------------
  // eye: where the visitor looks from, dir: which way. Returns the thing nearest to the middle of the view that is within reach
  reach(eye, dir) { const list = []; for (const t of this.things) { if (this.seat && (t === this.seat || t.kind === 'sit' || t.kind === 'lie')) continue; const p = t.kind === 'door' ? t.mid : t.p, v = this.v.copy(p).sub(eye), d = v.length(), far = t.kind === 'sit' || t.kind === 'lie' ? 2.1 : t.kind === 'fire' || t.kind === 'music' ? 3.2 : 2.6; if (d > far + (this.seat ? 1.4 : 0) || d < 0.05) continue; const a = Math.acos(clamp(v.dot(dir) / d, -1, 1)), w = Math.atan(t.r / d); if (a > w + 0.34) continue; const s = Math.max(0, a - w * 0.6) + d * 0.1 + (t.kind === 'door' ? 0.25 : 0) + (t.kind === 'clock' ? 0.12 : 0); list.push([s, t]); } return list.sort((a, b) => a[0] - b[0]).find(([, t]) => this.clear(eye, t))?.[1] ?? null; }
  // no wall or window in between. A seat, a bed and the hearth are solid themselves, so there the last stretch does not count
  clear(eye, t) { const p = t.kind === 'door' ? t.mid : t.p, v = this.v.copy(p).sub(eye), d = v.length(), hit = this.world.first(eye, v.divideScalar(d || 1), d); return hit === null || hit > d - (/sit|lie|fire/.test(t.kind) ? 0.9 : 0.4); }
  // the thing under a finger: nearest whose ball the line of sight meets
  touch(eye, dir) { let best = null, bs = 1e9; for (const t of this.things) { const p = t.kind === 'door' ? t.mid : t.p, v = this.v.copy(p).sub(eye), k = v.dot(dir); if (k < 0.1 || k > 6) continue; const off = Math.sqrt(Math.max(0, v.lengthSq() - k * k)) - t.r - 0.02 * k; if (off > 0) continue; const s = k + (t.kind === 'door' ? 0.8 : 0) + off; if (s < bs) { bs = s; best = t; } } return best && this.clear(eye, best) ? best : null; }
  word(t) { const on = t.ch ? this.isOn(t.ch) : 0; return { lamp: `${t.name} ${on ? 'off' : 'on'}`, fire: this.isOn('fire') ? 'Let the fire die down' : 'Light the fire', tap: t.pool ? (t.open ? 'Stop the water' : t.level > 0.05 ? 'Let the bath empty' : 'Run a bath') : t.open ? 'Turn off the tap' : 'Turn on the tap', music: this.sound?.playing ? 'Lift the needle' : 'Play the record', door: t.open ? 'Close the door' : 'Open the door', clock: 'What time is it?' }[t.kind] ?? t.name; }
  isOn(ch) { return this.day.on[this.day.ch.indexOf(ch)] > 0.5; }
  use(t) {
    const s = this.sound; if (t.kind === 'lamp') { this.day.hand[t.ch] = this.isOn(t.ch) ? 0 : 1; this.day.switches(); this.relight(); s?.click(t.p); }
    else if (t.kind === 'fire') { this.day.hand.fire = this.isOn('fire') ? 0 : 1; this.day.switches(); s?.match(t.p, this.day.hand.fire); }
    else if (t.kind === 'tap') { if (t.pool && !t.open && t.level > 0.05) t.empty = !t.empty; else { t.open = !t.open; t.empty = false; } s?.squeak(t.p); } else if (t.kind === 'horn') s?.klaxon(t.p); else if (t.kind === 'phone') { s?.phone(t.p); } else if (t.kind === 'music') { s?.record(t.p); } else if (t.kind === 'door') { t.open = !t.open; t.held = !t.open; s?.latch(t.mid, t.open); }
    else if (t.kind === 'clock') { const h = Math.floor(this.hour) % 24, m = Math.floor((this.hour % 1) * 60); this.say?.(`${h}:${String(m).padStart(2, '0')} by the sun`, 2600); } else if (t.kind === 'sit' || t.kind === 'lie') this.sit(t); this.wake(3);
  }

  // ---- sitting and lying -----------------------------------------------------------------------------
  // the body stays where it stood; only the eyes move to the seat, so getting up always works
  sit(t, now = false) { const S = this.S, yaw = t.front - Math.PI / 2, lie = t.kind === 'lie'; this.seat = t; this.sat = now ? 1 : 0; this.eyes = new Vector3(t.p.x, t.base + t.eye, t.p.z); this.back = 0; S.lookY = S.yaw + wrap(yaw - S.yaw); S.lookP = lie ? 0.12 : -0.06; if (now) { S.yaw = S.lookY; S.pitch = S.lookP; } if (!now) this.sound?.cloth(t.p); this.say?.(now ? 'Good morning. Walk to get up.' : 'Walk to get up.', now ? 6000 : 2600); }
  stand() { if (this.seat && !this.back) { this.back = 1; this.sound?.cloth(this.seat.p); } }
  // where the eyes are: between standing and the seat
  eye(stand, dt) { if (!this.seat) return stand; if (this.back) { this.sat -= dt / 0.8; if (this.sat <= 0) { this.seat = null; this.back = 0; return stand; } } else this.sat = Math.min(1, this.sat + dt / 1.1); const k = ease(clamp(this.sat, 0, 1)); return stand.lerp(this.eyes, k); }

  // ---- each frame: returns true while something is moving --------------------------------------------
  step(dt, eye, indoors) {
    let busy = false; this.t += dt; const S = this.view.set, near = (p, r) => p.distanceTo(eye) < r;
    for (const d of this.doors) { const c = this.v.set((d.hinge[0] + Math.cos(d.shut * DEG) * d.w * 0.5), d.base + 1.2, -(d.hinge[1] + Math.sin(d.shut * DEG) * d.w * 0.5)), close = c.distanceTo(eye) < 1.25; // a shut door opens for whoever walks up to it
      if (!d.open && close && !d.held) { d.open = true; this.sound?.latch(d.mid, true); } if (d.held && !close) d.held = false; const goal = d.open ? d.rest : d.shut, was = d.a; if (Math.abs(goal - d.a) > 0.05) { d.a += clamp(goal - d.a, -170 * dt, 170 * dt) * Math.min(1, 0.25 + Math.abs(goal - d.a) / 30); this.swing(d); busy = true; if (Math.abs(goal - d.a) <= 0.05 || was === d.rest || was === d.shut) this.view.recast(); } else if (d.a !== goal) { d.a = goal; this.swing(d); this.view.recast(); busy = true; } }
    const want = this.day.on[this.day.ch.indexOf('fire')], f = this.fire; if (Math.abs(want - f) > 0.004) { this.fire += clamp(want - f, -dt * 0.35, dt * 0.45); busy = true; } else this.fire = want;
    // flames flicker only where they can be seen; everywhere else the fire is a steady glow and the picture can come to rest
    const seen = this.fire > 0.02 && indoors && near(this.hearth.p, 13); const t = this.t, flick = seen ? 0.86 + 0.07 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 14.7 + 1) + 0.05 * Math.sin(t * 23.3 + 2) : 0.86; S.fire = this.fire * flick; S.flames = seen || this.fire > 0.02 ? [this.hearth.p.x, this.floor + 0.3, this.hearth.p.z, this.fire] : null; S.time = t; if (seen) busy = true;
    // water: each tap runs by itself; the tub fills in a minute, holds what its overflow lets it, and empties in half of one
    S.water.length = 0; for (const t of this.taps) { if (t.open || t.flow > 0.01) { t.flow += ((t.open ? 1 : 0) - t.flow) * Math.min(1, dt * 9); if (near(t.p, 9)) busy = true; } if (t.pool) { const was = t.level; t.level = clamp(t.level + (t.open ? dt / 60 : 0) - (t.empty ? dt / 28 : 0), 0, 1); if (!t.level) t.empty = false; if (t.level !== was) { (this.view.set.turn['water:tub'] ??= new Matrix4()).makeTranslation(0, t.level > 0 ? 0.04 + t.level * t.pool : 0, 0); if (near(t.p, 9)) busy = true; } } if (t.flow > 0.02) { const drop = t.fall - (t.pool ? t.level * t.pool : 0); S.water.push([t.out.x, t.out.y - drop, t.out.z, t.flow, drop, t.pool ? 0.026 : 0.018]); } }
    if (this.weather(dt, eye)) busy = true; if (this.wind(dt)) busy = true;
    if (this.live) { busy = true; this.pass(dt); }
    this.sound?.follow(this, eye, dt); return busy;
  }
  // ---- weather ---------------------------------------------------------------------------------------
  // Clouds come up in steps like those of the passing day. When the last step is done the light is made once more, so that it belongs to the final sky.
  weather(dt, eye) {
    const D = this.day, V = this.view, S = V.set, goal = this.raining ? 1 : 0; let busy = false; if (this.wet !== goal) { this.wet += clamp(goal - this.wet, -dt / 9, dt / 5); busy = true; } S.rain = this.wet; V.soak(Math.round(Math.min(1, this.wet * 1.4) * 24) / 24);
    if (D.cloud !== goal || this.final) { busy = true; this.held = (this.held ?? 0) + dt; if (!this.live && !V.jobs.sun && (D.cloud !== goal || !V.jobs.light)) { const end = D.cloud === goal; this.final = !end; D.cloud = clamp(goal, D.cloud - this.held * 0.22, D.cloud + this.held * 0.22); this.held = 0; D.set(D.az, D.el); if (end) V.steps = 3; V.queue('sun', V.sunStep({ ...D })); if (!V.jobs.light) V.queue('light', V.lightStep({ ...D }, 16)); this.turned?.(true); } else if (this.live) { D.cloud = clamp(goal, D.cloud - this.held * 0.22, D.cloud + this.held * 0.22); this.held = 0; this.final = false; } }
    const blind = /garage|laundry|chauffeur/.test(this.room ?? ''); S.pour = this.wet > 0 && !blind; if (S.pour) busy = true;
    // the leak: a drop lets go every second and a half, falls 2.6 m in 0.73 s and lands in the pail
    S.drip = null; if (this.wet > 0.3 && this.leak.distanceTo(eye) < 11 && eye.y < 3) { const was = this.drop; this.drop = this.t % 1.45; const t = this.drop, x = this.leak.x - 0.07, z = this.leak.z + 0.03, y = 2.9 - 4.905 * t * t; busy = true; if (y > 0.17) S.drip = [2, x, y, z, 0.02 + 0.05 * Math.min(1, t * 2)]; else { if (!this.hit) this.sound?.plink(this.leak); const k = (t - 0.746) / 0.22; if (k < 1) S.drip = [3, x, 0.16, z, k]; } this.hit = y <= 0.17; if (was > t) this.hit = false; }
    return busy;
  }
  // Wind comes in gusts. It gets in where the glass wall of the living room stands open, and into the bedroom as long as its terrace door is open.
  wind(dt) {
    const S = this.view.set, G = this.gust, steady = this.live || this.wet > 0.3, list = S.near ? this.curtains.filter((c) => S.near.has(c.g)) : []; if (!list.length || S.cut !== null) { S.wind = null; return false; }
    if (steady) G.e += (0.5 + 0.28 * Math.sin(this.t * 0.52) + 0.18 * Math.sin(this.t * 1.31 + 1) - G.e) * Math.min(1, dt * 0.8); else { G.at -= dt; if (G.at < 0) { G.at = 15 + 4 * Math.sin(this.t); } const u = G.at > 9 ? 0.75 + 0.25 * Math.sin(this.t * 1.7) : 0; G.e += clamp(u - G.e, -dt * (0.1 + 0.55 * G.e), dt * 0.55); }
    if (G.e < 0.004 && !steady) { G.e = 0; S.wind = null; return false; } G.run += dt * (1.6 + 2.2 * G.e); S.wind = {}; let any = false; for (const c of list) { const o = c.door ? Math.min(1, Math.abs(c.door.a - c.door.shut) / 60) : 1, e = G.e * c.k * o * (1 + 0.35 * this.wet); if (e < 0.004) continue; S.wind[c.name] = [0.3 * e, 0.11 * e, G.run]; any = true; } return any;
  }

  // The day goes by. Each step of the sun is worked out by the renderer in small pieces (View.work); the next begins when it is done.
  pass(dt) { const V = this.view; this.lag = (this.lag ?? 0) + dt; if (V.jobs.sun) return; const h = this.hour, night = h > 21.5 || h < 3.6; this.hour = (h + (Math.min(this.lag, 0.5) / HOUR) * (night ? 6 : 1)) % 24; this.lag = 0; const s = solar(this.plan.bp.project.latitude_deg, Math.max(0.01, this.hour)); this.day.set(s.az, s.el); this.setClocks(); V.queue('sun', V.sunStep({ ...this.day })); if (!V.jobs.light) V.queue('light', V.lightStep({ ...this.day }, 16)); this.turned?.(); }
  halt() { this.live = false; this.view.jobs = {}; }
}
const UP = new Vector3(0, 1, 0);
