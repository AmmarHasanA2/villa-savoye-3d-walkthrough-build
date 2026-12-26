// What the house does when somebody lives in it: doors, lamps, fire, water, seats, clocks and the passing of the day.
// Every change is made once and then left alone; only things that are moving right now ask for new pictures.
import { Matrix4, Vector3 } from 'three';
import { solar } from './daylight.js';

const DEG = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const HOUR = 30; // seconds that one hour of the day takes when it is left to pass; the night goes by six times as fast

export class Home {
  // o: { view, day, house, plan, world, walker, sound, S (what the visitor is doing), wake, relight (after a switch), sunAt (put the sun somewhere at once) }
  constructor(o) {
    Object.assign(this, o); this.v = new Vector3(); this.hour = 19.5; this.live = false; this.t = 0; this.fire = this.day.on[this.day.ch.indexOf('fire')]; this.water = 0; this.seat = null; this.pick = null; const Z = this.plan.Z.F1;
    this.things = this.house.things.map((t) => ({ ...t, p: new Vector3(t.at[0], t.at[2], -t.at[1]) })); this.doors = this.things.filter((t) => t.kind === 'door').map((t) => Object.assign(t, { open: true, a: t.rest, mid: t.p.clone() })); this.clocks = this.things.filter((t) => t.kind === 'clock'); this.hearth = this.things.find((t) => t.kind === 'fire'); this.tap = this.things.find((t) => t.kind === 'tap'); this.floor = Z;
    for (const d of this.doors) this.swing(d); this.setClocks();
  }
  // ---- things that turn ------------------------------------------------------------------------------
  turn(name, x, y, z, axis, a) { const m = (this.view.set.turn[name] ??= new Matrix4()), r = new Matrix4().makeRotationAxis(axis, a), t = new Matrix4(); m.makeTranslation(x, y, z).multiply(r).multiply(t.makeTranslation(-x, -y, -z)); }
  swing(d) { this.turn(`door:${d.id}`, d.hinge[0], 0, -d.hinge[1], UP, (d.a - d.rest) * DEG); const a = d.a * DEG, r = d.w * 0.8; d.mid.set(d.hinge[0] + Math.cos(a) * r, this.floor + 1.05, -(d.hinge[1] + Math.sin(a) * r)); }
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
  word(t) { const on = t.ch ? this.isOn(t.ch) : 0; return { lamp: `${t.name} ${on ? 'off' : 'on'}`, fire: this.isOn('fire') ? 'Let the fire die down' : 'Light the fire', tap: this.water > 0 || this.running ? 'Turn off the tap' : 'Turn on the tap', music: this.sound?.playing ? 'Lift the needle' : 'Play the record', door: t.open ? 'Close the door' : 'Open the door', clock: 'What time is it?' }[t.kind] ?? t.name; }
  isOn(ch) { return this.day.on[this.day.ch.indexOf(ch)] > 0.5; }
  use(t) {
    const s = this.sound; if (t.kind === 'lamp') { this.day.hand[t.ch] = this.isOn(t.ch) ? 0 : 1; this.day.switches(); this.relight(); s?.click(t.p); }
    else if (t.kind === 'fire') { this.day.hand.fire = this.isOn('fire') ? 0 : 1; this.day.switches(); s?.match(t.p, this.day.hand.fire); }
    else if (t.kind === 'tap') { this.running = !this.running; s?.squeak(t.p); } else if (t.kind === 'music') { s?.record(t.p); } else if (t.kind === 'door') { t.open = !t.open; t.held = !t.open; s?.latch(t.mid, t.open); }
    else if (t.kind === 'clock') { const h = Math.floor(this.hour) % 24, m = Math.floor((this.hour % 1) * 60); this.say?.(`${h}:${String(m).padStart(2, '0')} by the sun`, 2600); } else if (t.kind === 'sit' || t.kind === 'lie') this.sit(t); this.wake(3);
  }

  // ---- sitting and lying -----------------------------------------------------------------------------
  // the body stays where it stood; only the eyes move to the seat, so getting up always works
  sit(t, now = false) { const S = this.S, yaw = t.front - Math.PI / 2, lie = t.kind === 'lie'; this.seat = t; this.sat = now ? 1 : 0; this.eyes = new Vector3(t.p.x, this.floor + t.eye, t.p.z); this.back = 0; S.lookY = S.yaw + wrap(yaw - S.yaw); S.lookP = lie ? 0.12 : -0.06; if (now) { S.yaw = S.lookY; S.pitch = S.lookP; } if (!now) this.sound?.cloth(t.p); this.say?.(now ? 'Good morning. Walk to get up.' : 'Walk to get up.', now ? 6000 : 2600); }
  stand() { if (this.seat && !this.back) { this.back = 1; this.sound?.cloth(this.seat.p); } }
  // where the eyes are: between standing and the seat
  eye(stand, dt) { if (!this.seat) return stand; if (this.back) { this.sat -= dt / 0.8; if (this.sat <= 0) { this.seat = null; this.back = 0; return stand; } } else this.sat = Math.min(1, this.sat + dt / 1.1); const k = ease(clamp(this.sat, 0, 1)); return stand.lerp(this.eyes, k); }

  // ---- each frame: returns true while something is moving --------------------------------------------
  step(dt, eye, indoors) {
    let busy = false; this.t += dt; const S = this.view.set, near = (p, r) => p.distanceTo(eye) < r;
    for (const d of this.doors) { const c = this.v.set((d.hinge[0] + Math.cos(d.shut * DEG) * d.w * 0.5), this.floor + 1.2, -(d.hinge[1] + Math.sin(d.shut * DEG) * d.w * 0.5)), close = c.distanceTo(eye) < 1.25; // a shut door opens for whoever walks up to it
      if (!d.open && close && !d.held) { d.open = true; this.sound?.latch(d.mid, true); } if (d.held && !close) d.held = false; const goal = d.open ? d.rest : d.shut, was = d.a; if (Math.abs(goal - d.a) > 0.05) { d.a += clamp(goal - d.a, -170 * dt, 170 * dt) * Math.min(1, 0.25 + Math.abs(goal - d.a) / 30); this.swing(d); busy = true; if (Math.abs(goal - d.a) <= 0.05 || was === d.rest || was === d.shut) this.view.recast(); } else if (d.a !== goal) { d.a = goal; this.swing(d); this.view.recast(); busy = true; } }
    const want = this.day.on[this.day.ch.indexOf('fire')], f = this.fire; if (Math.abs(want - f) > 0.004) { this.fire += clamp(want - f, -dt * 0.35, dt * 0.45); busy = true; } else this.fire = want;
    // flames flicker only where they can be seen; everywhere else the fire is a steady glow and the picture can come to rest
    const seen = this.fire > 0.02 && indoors && near(this.hearth.p, 13); const t = this.t, flick = seen ? 0.86 + 0.07 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 14.7 + 1) + 0.05 * Math.sin(t * 23.3 + 2) : 0.86; S.fire = this.fire * flick; S.flames = seen || this.fire > 0.02 ? [this.hearth.p.x, this.floor + 0.3, this.hearth.p.z, this.fire] : null; S.time = t; if (seen) busy = true;
    if (this.running || this.water > 0.01) { this.water += ((this.running ? 1 : 0) - this.water) * Math.min(1, dt * 9); if (near(this.tap.p, 9)) busy = true; } S.water = this.water > 0.02 ? [this.tap.p.x, this.floor + 0.7, this.tap.p.z, this.water] : null;
    if (this.live) { busy = true; this.pass(dt); }
    this.sound?.follow(this, eye, dt); return busy;
  }
  // The day goes by. Each step of the sun is worked out by the renderer in small pieces (View.work); the next begins when it is done.
  pass(dt) { const V = this.view; this.lag = (this.lag ?? 0) + dt; if (V.jobs.sun) return; const h = this.hour, night = h > 21.5 || h < 3.6; this.hour = (h + (Math.min(this.lag, 0.5) / HOUR) * (night ? 6 : 1)) % 24; this.lag = 0; const s = solar(this.plan.bp.project.latitude_deg, Math.max(0.01, this.hour)); this.day.set(s.az, s.el); this.setClocks(); V.queue('sun', V.sunStep({ ...this.day })); if (!V.jobs.light) V.queue('light', V.lightStep({ ...this.day }, 16)); this.turned?.(); }
  halt() { this.live = false; this.view.jobs = {}; }
}
const UP = new Vector3(0, 1, 0);
