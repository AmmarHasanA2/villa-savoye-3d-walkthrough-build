// All sound is worked out here, there are no recordings: steps on each kind of floor, birds and crickets, wind, fire, water, switches,
// doors, clocks and a gramophone with a small waltz of its own. Nothing runs until the visitor has touched the page.
const rnd = Math.random;
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.gone = 0; this.playing = null; this.loops = {}; }
  // browsers allow sound only after a touch or a key
  begin() {
    if (this.ctx || !this.on) { if (this.on) this.ctx?.resume?.(); return; } const A = window.AudioContext ?? window.webkitAudioContext; if (!A) return; const c = (this.ctx = new A({ latencyHint: 'interactive' })), n = c.sampleRate; this.out = c.createGain(); this.out.gain.value = 1.5; const squash = c.createDynamicsCompressor(); this.out.connect(squash).connect(c.destination);
    this.noise = c.createBuffer(1, n * 2, n); { const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
    // a room answers: 0.6 s of fading echo, taken off when standing outside
    const len = Math.floor(n * 0.6), b = c.createBuffer(2, len, n); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * (1 - i / len) ** 2 * Math.exp((-5 * i) / len); } const hall = c.createConvolver(); hall.buffer = b; this.wet = c.createGain(); this.wet.gain.value = 0.2; this.wet.connect(hall).connect(this.out);
    const loop = (name, type, f, q) => { const s = c.createBufferSource(), F = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; s.loopStart = rnd(); F.type = type; F.frequency.value = f; F.Q.value = q; g.gain.value = 0; s.connect(F).connect(g); s.start(); this.loops[name] = { g, F }; return g; };
    loop('wind', 'lowpass', 320, 0.3).connect(this.out); this.fireAt = this.place(); loop('fire', 'lowpass', 420, 0.4).connect(this.fireAt); this.tapAt = this.place(); loop('water', 'bandpass', 2600, 0.7).connect(this.tapAt); loop('drain', 'bandpass', 700, 1.4).connect(this.tapAt); loop('scratch', 'bandpass', 3600, 0.8); this.discAt = this.place(); this.loops.scratch.g.connect(this.discAt);
  }
  toggle() { this.on = !this.on; if (this.on) { this.begin(); this.ctx?.resume(); } else this.ctx?.suspend(); return this.on; }
  // a spot in the house that sound comes from
  place(p, reach = 1.4) { const q = this.ctx.createPanner(); q.panningModel = 'equalpower'; q.distanceModel = 'inverse'; q.refDistance = reach; q.rolloffFactor = 1.3; if (p) this.put(q, p); q.connect(this.out); q.connect(this.wet); return q; }
  put(q, p) { if (q.positionX) { q.positionX.value = p.x; q.positionY.value = p.y; q.positionZ.value = p.z; } else q.setPosition(p.x, p.y, p.z); }
  live() { return this.ctx && this.on && this.ctx.state === 'running'; }
  // a short burst of filtered noise: most of what a house sounds like
  puff(to, at, { type = 'bandpass', f = 1000, q = 1, g = 0.3, up = 0.002, d = 0.06 }) { const c = this.ctx, s = c.createBufferSource(), F = c.createBiquadFilter(), G = c.createGain(); s.buffer = this.noise; F.type = type; F.frequency.value = f; F.Q.value = q; G.gain.setValueAtTime(0, at); G.gain.linearRampToValueAtTime(g, at + up); G.gain.exponentialRampToValueAtTime(1e-4, at + up + d); s.connect(F).connect(G).connect(to); s.start(at, rnd() * 1.8, up + d + 0.02); }
  tone(to, at, f, { g = 0.1, up = 0.004, d = 0.2, type = 'sine', slide = 0 }) { const c = this.ctx, o = c.createOscillator(), G = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, at + up + d); G.gain.setValueAtTime(0, at); G.gain.linearRampToValueAtTime(g, at + up); G.gain.exponentialRampToValueAtTime(1e-4, at + up + d); o.connect(G).connect(to); o.start(at); o.stop(at + up + d + 0.02); }
  spot(p) { const q = this.place(p); setTimeout(() => q.disconnect(), 3000); return q; }
  click(p) { if (!this.live()) return; const q = this.spot(p), t = this.ctx.currentTime; this.puff(q, t, { f: 2600, q: 2, g: 0.7, d: 0.012 }); this.tone(q, t, 340, { g: 0.12, d: 0.025 }); this.puff(q, t + 0.028, { f: 1700, q: 2, g: 0.35, d: 0.014 }); }
  latch(p, open) { if (!this.live()) return; const q = this.spot(p), t = this.ctx.currentTime, late = open ? 0 : 0.75; this.puff(q, t + late, { f: 1500, q: 3, g: 0.6, d: 0.02 }); this.puff(q, t + late + 0.05, { f: 700, q: 2, g: 0.6, d: 0.04 }); if (!open) this.tone(q, t + late, 95, { g: 0.4, d: 0.13, slide: 0.7 }); }
  cloth(p) { if (!this.live()) return; const q = this.spot(p), t = this.ctx.currentTime; for (let k = 0; k < 3; k++) this.puff(q, t + k * 0.13, { type: 'lowpass', f: 900 - k * 200, q: 0.4, g: 0.16, up: 0.05, d: 0.16 }); }
  squeak(p) { if (!this.live()) return; const q = this.spot(p), t = this.ctx.currentTime; this.tone(q, t, 820, { g: 0.03, d: 0.16, type: 'triangle', slide: 1.35 }); this.puff(q, t, { f: 2200, q: 4, g: 0.12, d: 0.06 }); }
  match(p, lit) { if (!this.live()) return; const q = this.spot(p), t = this.ctx.currentTime; if (lit) { this.puff(q, t, { type: 'highpass', f: 3500, q: 0.5, g: 0.35, up: 0.01, d: 0.28 }); this.puff(q, t + 0.18, { type: 'lowpass', f: 500, q: 0.5, g: 0.5, up: 0.12, d: 0.6 }); } else this.puff(q, t, { type: 'highpass', f: 4500, q: 0.4, g: 0.16, up: 0.05, d: 0.9 }); }
  // one step. kind: what the floor is made of
  foot(kind, hard) {
    if (!this.live()) return; const t = this.ctx.currentTime + 0.005, k = 0.75 + rnd() * 0.4, to = (this.feet ??= (() => { const g = this.ctx.createGain(); g.connect(this.out); g.connect(this.wet); return g; })()), g = hard ? 1.25 : 1; to.gain.value = 1.1 * g; // a phone's speaker gives little below 300 Hz, so every step also has its knock above that
    if (/oak/.test(kind)) { this.tone(to, t, 92 * k, { g: 0.42, d: 0.075, slide: 0.65 }); this.tone(to, t, 330 * k, { g: 0.13, d: 0.04, slide: 0.8 }); this.puff(to, t, { f: 620 * k, q: 0.9, g: 0.75, d: 0.045 }); this.puff(to, t + 0.055, { f: 1000 * k, q: 0.8, g: 0.24, d: 0.035 }); if (rnd() < 0.07) this.tone(to, t + 0.03, 300 + rnd() * 160, { g: 0.018, d: 0.14, type: 'sawtooth', slide: 1.25 }); } // now and then a board creaks
    else if (/gravel/.test(kind)) for (let i = 0; i < 9; i++) this.puff(to, t + rnd() * 0.11, { f: 1500 + rnd() * 3200, q: 3, g: 0.2 + rnd() * 0.3, d: 0.012 + rnd() * 0.02 });
    else if (/grass/.test(kind)) { this.puff(to, t, { type: 'highpass', f: 2600, q: 0.3, g: 0.09, up: 0.03, d: 0.1 }); this.puff(to, t, { type: 'lowpass', f: 500, q: 0.5, g: 0.3, up: 0.008, d: 0.06 }); }
    else if (/rug/.test(kind)) this.puff(to, t, { type: 'lowpass', f: 620 * k, q: 0.5, g: 0.45, up: 0.008, d: 0.07 });
    else { this.puff(to, t, { f: 1900 * k, q: 1.1, g: 0.42, d: 0.018 }); this.tone(to, t, 150 * k, { g: 0.16, d: 0.035, slide: 0.7 }); this.puff(to, t + 0.06, { f: 2500 * k, q: 1.2, g: 0.15, d: 0.014 }); }
  }
  // ---- gramophone: a waltz made of a bass note and two chords to the bar, a tune wandering over the chord, played through a small horn
  record(p) {
    if (!this.live()) return; if (this.playing) { this.playing = null; this.loops.scratch.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); this.horn?.disconnect(); this.click(p); return; } const c = this.ctx; this.put(this.discAt, p); const hp = c.createBiquadFilter(), lp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 330; lp.type = 'lowpass'; lp.frequency.value = 2900; lp.Q.value = 1.6; hp.connect(lp).connect(this.discAt); this.horn = hp; this.discAt.refDistance = 2.2; this.loops.scratch.g.gain.setTargetAtTime(0.05, c.currentTime, 0.1); this.playing = { bar: 0, at: c.currentTime + 1.1, last: 4 }; this.click(p);
  }
  waltz() { const P = this.playing, c = this.ctx, beat = 0.36; while (P && P.at < c.currentTime + 0.4) { const C = [[0, 4, 7, 11], [9, 12, 16, 19], [2, 5, 9, 12], [7, 11, 14, 17], [4, 7, 11, 14], [9, 13, 16, 19], [2, 5, 9, 14], [7, 11, 14, 16]][P.bar % 8], hz = (n) => 220 * 2 ** ((n - 2) / 12), t = P.at, slow = 1 + 0.004 * Math.sin(t * 4.1); // the turntable is not quite even
      this.tone(this.horn, t, hz(C[0] - 12) * slow, { g: 0.34, d: 0.42, type: 'triangle' }); for (const b of [1, 2]) for (const k of [1, 2, 3]) this.tone(this.horn, t + b * beat + rnd() * 0.008, hz(C[k]) * slow, { g: 0.085, d: 0.2, type: 'triangle' }); const turn = P.bar % 4 === 3 ? [0] : P.bar % 2 ? [0, 1, 2] : [0, 2]; for (const b of turn) { P.last = Math.min(4, Math.max(0, P.last + Math.round(rnd() * 2.4 - 1.2))); const n = C[P.last % 4] + (P.last > 3 ? 24 : 12); for (const [m, g] of [[1, 0.17], [2, 0.05], [3, 0.03]]) this.tone(this.horn, t + b * beat, hz(n) * m * slow, { g, up: 0.03, d: (turn.length === 1 ? 3 : 1.1) * beat, type: 'sine' }); }
      P.at += beat * 3; P.bar++; } }

  // ---- each frame: where the ears are, and how loud everything around is -------------------------------
  follow(home, eye, dt) {
    if (!this.live()) return; const c = this.ctx, L = c.listener, yaw = home.S.yaw, now = c.currentTime, fx = -Math.sin(yaw), fz = -Math.cos(yaw); if (L.positionX) { L.positionX.value = eye.x; L.positionY.value = eye.y; L.positionZ.value = eye.z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; } else { L.setPosition(eye.x, eye.y, eye.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    const open = home.open ?? 1, light = Math.min(1, home.day.level.mean * 4), set = (n, v) => this.loops[n].g.gain.setTargetAtTime(v, now, 0.25); this.wet.gain.value = 0.06 + 0.3 * (1 - Math.min(1, open * 2.2)); set('wind', (0.05 + 0.03 * Math.sin(home.t * 0.31) + 0.02 * Math.sin(home.t * 0.83)) * (0.15 + 0.85 * open)); this.put(this.fireAt, home.hearth.p); this.put(this.tapAt, home.tap.p); set('fire', home.fire * 0.32); set('water', home.water * 0.22); set('drain', home.water * 0.3); if (this.playing) this.waltz();
    if (home.fire > 0.1 && rnd() < dt * 7) this.puff(this.fireAt, now + rnd() * 0.05, { f: 900 + rnd() * 3500, q: 2, g: 0.2 + 0.7 * rnd() ** 4, d: 0.008 + rnd() * 0.02 });
    // birds by day, crickets after dark, both louder in the open
    const far = 0.02 + 0.05 * open; if (light > 0.25 && rnd() < dt * 0.55) { const q = this.spot({ x: eye.x + (rnd() - 0.5) * 16, y: eye.y + 4, z: eye.z + (rnd() - 0.5) * 16 }), n = 2 + Math.floor(rnd() * 5), f = 2400 + rnd() * 2600, up = rnd() < 0.5 ? 1.25 : 0.8; q.rolloffFactor = 0.4; for (let k = 0; k < n; k++) this.tone(q, now + k * (0.09 + rnd() * 0.05), f * (1 + rnd() * 0.12), { g: far, up: 0.012, d: 0.055, slide: up }); }
    if (light < 0.12 && rnd() < dt * 1.7) { const q = this.spot({ x: eye.x + (rnd() - 0.5) * 24, y: 0.2, z: eye.z + (rnd() - 0.5) * 24 }), f = 4100 + rnd() * 500; q.rolloffFactor = 0.4; for (let k = 0; k < 5; k++) this.tone(q, now + k * 0.045, f, { g: far * 0.5, up: 0.006, d: 0.022 }); }
    const s = Math.floor(home.t); if (s !== this.sec) { this.sec = s; const k = home.clocks.find((q) => q.p.distanceTo(eye) < 4); if (k) this.puff(this.spot(k.p), now, { f: s & 1 ? 3100 : 2600, q: 6, g: 0.1, d: 0.01 }); }
  }
}
