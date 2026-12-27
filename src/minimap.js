// The drawing in the corner: a true plan of the storey, made from the same numbers as the building. Tap it to go there.
let INK, GLASS, FAINT, MARK, PAPER; const inks = (dark) => { [INK, GLASS, FAINT, MARK, PAPER] = dark ? ['#e9dfcd', '#7fa6b0', '#756c60', '#e0703f', '#17130f'] : ['#23262a', '#5f8791', '#a7a49b', '#a5402b', '#f6f3ec']; }; inks(false); const LEVELS = ['GF', '1F', 'RF'];

export class Minimap {
  constructor(canvas, mark, plan, model, onTap) {
    this.mark = mark; this.old = ''; this.c = canvas; this.g = canvas.getContext('2d'); this.plan = plan; this.level = 'GF'; this.follow = true; this.view = null; this.goal = null; this.layers = {};
    for (const l of LEVELS) this.layers[l] = this.build(model.lines[l], l);
    canvas.addEventListener('click', (e) => { const r = canvas.getBoundingClientRect(), v = this.view; if (!v) return; onTap(v.x + ((e.clientX - r.left) / r.width) * v.w, v.y + v.h - ((e.clientY - r.top) / r.height) * v.h, this.level); });
  }
  build(L, id) {
    const P = () => new Path2D(), walls = P(), glass = P(), cols = P(), thin = P(), dash = P(), { fp } = this.plan, poly = (p, q) => { q.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); };
    for (const [a, b, c, d] of L.walls) walls.rect(a, b, c - a, d - b); for (const [a, b, c, d] of L.glass) { glass.moveTo(a, b); glass.lineTo(c, d); }
    for (const [x, y] of L.columns) { cols.moveTo(x + 0.2, y); cols.arc(x, y, 0.2, 0, 7); }
    if (id === 'GF') dash.rect(fp.x0, fp.y0, fp.x1 - fp.x0, fp.y1 - fp.y0); // outline of the storey above
    for (const v of L.voids) if (id !== 'GF') poly(dash, v);
    for (const f of L.fixtures ?? []) thin.rect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);
    for (const t of L.things ?? []) poly(thin, t); // furniture
    const s = this.plan.stair; for (let k = 0; k < 18; k++) { const a = (k / 18) * 6.2832; thin.moveTo(s.x + 0.12 * Math.cos(a), s.y + 0.12 * Math.sin(a)); thin.lineTo(s.x + (s.r - 0.05) * Math.cos(a), s.y + (s.r - 0.05) * Math.sin(a)); } thin.moveTo(s.x + s.r, s.y); thin.arc(s.x, s.y, s.r, 0, 6.2832);
    for (const r of L.ramps) { thin.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); const x = (r.x0 + r.x1) / 2, up = r.zb > r.za, [a, b] = up ? [r.y0 + 0.6, r.y1 - 0.6] : [r.y1 - 0.6, r.y0 + 0.6], h = Math.sign(b - a) * 0.6; thin.moveTo(x, a); thin.lineTo(x, b); thin.moveTo(x - 0.35, b - h); thin.lineTo(x, b); thin.lineTo(x + 0.35, b - h); } // arrows point uphill
    if (L.landing) thin.rect(L.landing.x0, L.landing.y0, L.landing.x1 - L.landing.x0, L.landing.y1 - L.landing.y0);
    let arc = null; if (L.arc) { arc = P(); L.arc.pts.forEach(([x, y], i) => (i ? arc.lineTo(x, y) : arc.moveTo(x, y))); }
    return { walls, glass, cols, thin, dash, arc, t: L.arc?.t };
  }
  // light lines on dark, or dark on light
  dark(on) { if (on === this.night) return; this.night = on; inks(on); this.old = this.cone = ''; }
  resize() { const r = this.c.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!r.width) return; this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d); this.d = d; this.view = null; this.old = this.cone = ''; }
  // me: { x, y, yaw, fov, level } in blueprint axes, or null when nobody is standing in the building
  draw(me, dt = 1) {
    const { c, g, plan: { fp } } = this; if (!c.width) return false; if (this.follow && me) this.level = me.level;
    // the frame holds the house, and opens up when the visitor stands outside it
    let x0 = fp.x0 - 1.4, x1 = fp.x1 + 1.4, y0 = fp.y0 - 1.4, y1 = fp.y1 + Math.max(1.4, (22 * (x1 - x0) * this.d) / c.width); /* above the house at least 22 dots stay free for the button */ if (me && me.level === 'GF' && this.level === 'GF') { x0 = Math.min(x0, me.x - 2); x1 = Math.max(x1, me.x + 2); y0 = Math.min(y0, me.y - 2); y1 = Math.max(y1, me.y + 2); }
    const asp = c.width / c.height; let w = x1 - x0, h = y1 - y0; if (w / h < asp) w = h * asp; else h = w / asp; const want = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h }, v = (this.view ??= { ...want }), e = 1 - Math.exp(-dt * 6); let busy = false; for (const k of ['x', 'y', 'w', 'h']) { if (Math.abs(want[k] - v[k]) > 0.01) busy = true; v[k] += (want[k] - v[k]) * e; }
    if (me) this.point(me, c.width / v.w, v); this.mark.hidden = !me; const goal = this.goal && this.goal.level === this.level ? this.goal : null, now = `${this.level}|${v.x.toFixed(3)}|${v.y.toFixed(3)}|${v.w.toFixed(3)}|${goal?.x}|${goal?.y}`; if (now === this.old) return busy; this.old = now;
    const s = c.width / v.w, L = this.layers[this.level], px = this.d / s; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(s, 0, 0, -s, -v.x * s, c.height + v.y * s); g.lineJoin = 'round';
    g.strokeStyle = FAINT; g.lineWidth = 0.8 * px; g.setLineDash([4 * px, 2.5 * px]); g.stroke(L.dash); g.setLineDash([]); g.stroke(L.thin); g.strokeStyle = GLASS; g.lineWidth = 1.2 * px; g.stroke(L.glass); g.fillStyle = INK; g.fill(L.walls); g.fill(L.cols); if (L.arc) { g.strokeStyle = INK; g.lineWidth = Math.max(L.t, 1.4 * px); g.stroke(L.arc); }
    if (goal) { g.strokeStyle = MARK; g.lineWidth = 1.4 * px; g.beginPath(); g.arc(goal.x, goal.y, 4.5 * px, 0, 7); g.stroke(); }
    return busy;
  }
  // the visitor: a dot with the angle of view, drawn once and then only moved and turned
  point(me, s, v) {
    const m = this.mark, d = this.d, R = Math.max(5 * s, 26 * d), n = Math.ceil(R + 4 * d), key = `${n}|${me.fov.toFixed(2)}`; if (key !== this.cone) { this.cone = key; m.width = m.height = 2 * n; m.style.width = m.style.height = `${(2 * n) / d}px`; m.style.margin = `${-n / d}px 0 0 ${-n / d}px`; const g = m.getContext('2d'), f = me.fov / 2; g.translate(n, n);
      const q = g.createRadialGradient(0, 0, 0, 0, 0, R); q.addColorStop(0, `${MARK}6b`); q.addColorStop(1, `${MARK}00`); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, -Math.PI / 2 - f, -Math.PI / 2 + f); g.closePath(); g.fill(); g.fillStyle = MARK; g.beginPath(); g.arc(0, 0, 3.4 * d, 0, 7); g.fill(); g.strokeStyle = PAPER; g.lineWidth = 1.1 * d; g.stroke(); }
    m.style.opacity = me.level === this.level ? 1 : 0.35; m.style.transform = `translate(${(((me.x - v.x) * s) / d).toFixed(2)}px,${(((v.y + v.h - me.y) * s) / d).toFixed(2)}px) rotate(${(-me.yaw).toFixed(4)}rad)`;
  }
}
