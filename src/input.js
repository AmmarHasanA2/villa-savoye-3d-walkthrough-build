// Touch, mouse and keyboard, reduced to five things: look, walk, tap, orbit/pan, zoom.
export class Input {
  constructor(el, stick, h) {
    this.p = new Map(); this.keys = new Set(); this.stick = { x: 0, y: 0, run: 0, on: false }; this.h = h; const nub = stick.firstElementChild, R = 52, opt = { passive: false };
    const setStick = (p) => { let x = p.x - p.sx, y = p.y - p.sy; const d = Math.hypot(x, y); if (d > R * 1.5) { p.sx += (x / d) * (d - R * 1.5); p.sy += (y / d) * (d - R * 1.5); x = p.x - p.sx; y = p.y - p.sy; } // the ring follows a thumb that wanders off
      // Nothing in the middle, then from standing still upwards without a jump: half way out is a stroll, the ring a brisk walk, beyond it a run that comes in gradually
      const l = Math.hypot(x, y) / R, k = l > 0.1 ? Math.min(1, (l - 0.1) / 0.9) ** 1.4 / (l * R) : 0; this.stick.x = x * k; this.stick.y = y * k; this.stick.run = Math.min(1, Math.max(0, (l - 1.1) / 0.32)); const m = Math.min(1, R / Math.max(1, Math.hypot(x, y))); stick.style.transform = `translate(${p.sx}px,${p.sy}px)`; nub.style.transform = `translate(${x * m}px,${y * m}px)`; stick.classList.toggle('run', l > 1.1); };
    const freeStick = () => { this.stick.x = this.stick.y = this.stick.run = 0; this.stick.on = false; stick.classList.remove('on', 'run'); };
    el.addEventListener('pointerdown', (e) => { if (e.button > 0 && e.pointerType === 'mouse' && e.button !== 2) return; el.setPointerCapture(e.pointerId); const first = h.first(), role = first && e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.46 && ![...this.p.values()].some((q) => q.role === 'stick') ? 'stick' : 'look', p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, role, pan: e.button === 2 || e.shiftKey, x0: e.clientX, y0: e.clientY, t0: performance.now() }; this.p.set(e.pointerId, p); h.touch(role); if (role === 'stick') { this.stick.on = true; stick.classList.add('on'); setStick(p); } e.preventDefault(); }, opt);
    el.addEventListener('pointermove', (e) => { const p = this.p.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y, all = [...this.p.values()];
      if (h.first()) { p.x = e.clientX; p.y = e.clientY; if (p.role === 'stick') setStick(p); else { const ms = Math.max(4, e.timeStamp - (p.t ?? e.timeStamp - 16)), v = Math.hypot(dx, dy) / ms; p.t = e.timeStamp; p.v = (p.v ?? 0) + (v - (p.v ?? 0)) * Math.min(1, ms / 40); const q = Math.min(1, Math.max(0, (p.v - 0.25) / 1.5)); h.look(dx, dy, e.pointerType === 'mouse', q * q * (3 - 2 * q)); } }
      else if (all.length >= 2) { const [a, b] = all, d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY; const d1 = Math.hypot(a.x - b.x, a.y - b.y); h.zoom(d0 / Math.max(20, d1)); h.pan(dx / 2, dy / 2); }
      else { p.x = e.clientX; p.y = e.clientY; p.pan ? h.pan(dx, dy) : h.orbit(dx, dy); } e.preventDefault(); }, opt);
    const up = (e) => { const p = this.p.get(e.pointerId); if (!p) return; this.p.delete(e.pointerId); if (p.role === 'stick') freeStick(); if (e.type === 'pointerup' && performance.now() - p.t0 < 320 && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 9) h.tap(e.clientX, e.clientY); }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
    el.addEventListener('wheel', (e) => { h.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022)); e.preventDefault(); }, opt);
    for (const t of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName) && /^Arrow/.test(e.code)) return; if (!e.repeat) h.key(e.code, e); this.keys.add(e.code); if (/^(Arrow|Space)/.test(e.code) && e.target === document.body) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.p.clear(); freeStick(); });
  }
  // Wanted movement: x to the right, y forward, length up to 1 at walking pace; run: 0 to 1, how much of a run is added.
  move() { const k = this.keys, d = (...c) => (c.some((q) => k.has(q)) ? 1 : 0); let x = d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), y = d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown'), run = k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    if (!l && this.stick.on) { x = this.stick.x; y = -this.stick.y; run = this.stick.run; } return { x, y, run }; }
}
