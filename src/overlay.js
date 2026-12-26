// Drawing layer for the plan, section and structure views: grid lines of the pilotis, their numbers, dimensions and room names.
import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Vector3 } from 'three';

export class Overlay {
  constructor(root, el, plan) {
    const { x_lines: X, y_lines: Y, bay_spacing_m: bay } = plan.grid, p = [], ext = 2.3; this.tags = []; this.v = new Vector3(); this.state = '';
    const line = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (s) => { const t = Math.min(1, s / L); return [a[0] + (b[0] - a[0]) * t, 0, -(a[1] + (b[1] - a[1]) * t)]; }; for (let s = 0; s < L; s += 1.05) p.push(...at(s), ...at(s + 0.72), ...at(s + 0.85), ...at(s + 0.92)); }; // long dash, short dash
    for (const x of X) line([x, -ext], [x, plan.fp.y1 + ext]); for (const y of Y) line([-ext, y], [plan.fp.x1 + ext, y]);
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); this.lines = new LineSegments(g, new LineBasicMaterial({ color: 0x8a4a3c, transparent: true, opacity: 0.8, toneMapped: false, fog: false, depthWrite: false })); this.lines.renderOrder = 4; this.lines.visible = false; root.add(this.lines);
    const tag = (cls, text, x, y, extra = {}) => { const e = document.createElement('span'); e.className = cls; e.textContent = text; e.hidden = true; el.append(e); this.tags.push({ e, x, y, cls, ...extra }); };
    X.forEach((x, i) => tag('ball', String(i + 1), x, -ext - 0.9)); Y.forEach((y, i) => tag('ball', 'ABCDE'[i], -ext - 0.9, y));
    X.slice(1).forEach((x, i) => tag('dim', bay.toFixed(2), (x + X[i]) / 2, plan.fp.y1 + 1.4)); Y.slice(1).forEach((y, i) => tag('dim', bay.toFixed(2), plan.fp.x1 + 1.3, (y + Y[i]) / 2));
    for (const r of plan.bp.levels.flatMap((l) => l.rooms.map((q) => ({ ...q, level: l.id })))) { const [a, b, c, d] = r.bounds; tag('name', r.name.replace(/ \(.*\)/, ''), (a + c) / 2, r.minus && r.level === 'RF' && c - a > 15 ? b + 2.4 : (b + d) / 2, { w: Math.min(c - a, 6), level: r.level }); }
  }
  // show: grid lines and marks. level: storey whose room names are written, or null.
  set(show, level, z) { this.lines.visible = show; this.lines.position.y = z; this.z = z; this.state = `${show}|${level}`; for (const t of this.tags) t.e.hidden = !(show && (!t.level || t.level === level)); }
  update(cam, w, h, clip) {
    if (!this.lines.visible) return; const px = cam.isOrthographicCamera ? w / (cam.right - cam.left) : 0;
    for (const t of this.tags) { if (t.e.hidden) continue; const v = this.v.set(t.x, this.z, -t.y).project(cam), x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, off = v.z > 1 || x < -40 || y < -20 || x > w + 40 || y > h + 20 || (t.cls === 'dim' && !px); t.e.style.visibility = off ? 'hidden' : ''; if (off) continue;
      if (t.w) { const W = Math.max(46, t.w * px - 6); if (t.pw !== W) { t.e.style.maxWidth = `${W}px`; t.pw = W; } } t.e.style.transform = t.cls === 'ball' ? `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` : `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; }
  }
}
