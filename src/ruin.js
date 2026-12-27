// What lay about in the house when nobody lived there any more, and a few small things for the bathroom.
// Known: in the war the house served as a hay store, windows were shot out, and by 1959 it stood empty and in ruins (Rene Burri photographed it).
// Where every heap, board and leaf lies is this model's own choice. All groups called "ruin:" are drawn only in that year.
// They throw no light and no shade on the house of 1931, but receive the light that is there.
import { DEG, ball, chair, folded } from './pieces.js';
import { SHEET } from './print.js';

// Triangles with their own direction: a, b, c in the placement of the kit, seen from the side n points to
const face = (k, mat, pts, n) => { const m = k.mesh(mat, 'small', k.group), id = pts.map((p) => k.v(m, p, n, [p[0], p[1]])); for (let i = 1; i + 1 < id.length; i++) k.tri(m, id[0], id[i], id[i + 1]); };
// A leaf that has fallen, a splinter of glass, a stalk: flat things on the floor, a little tilted, seen from above
const leaf = (k, x, y) => { const l = 0.035 + 0.03 * k.rnd(), w = l * (0.4 + 0.25 * k.rnd()), t = 0.02 * k.rnd(), mat = ['rust', 'straw', 'bark', 'terracotta'][Math.floor(k.rnd() * 4)]; k.at(x, y, 0.004 + 0.006 * k.rnd(), 360 * k.rnd(), () => face(k, mat, [[-l, 0, 0], [0, -w, t], [l, 0, 0.004], [0, w, t * 0.4]], [0.1, 0.1, 1])); };
const splinter = (k, x, y) => { const s = 0.02 + 0.09 * k.rnd() ** 2; k.at(x, y, 0.003, 360 * k.rnd(), () => face(k, 'water', [[0, 0, 0], [s * 1.6, s * 0.2 * k.rnd(), 0.004], [s * (0.3 + 0.8 * k.rnd()), s * 0.7, 0.002]], [0.05, 0.02, 1])); };
const stalk = (k, x, y, z, up = 0) => { const l = 0.07 + 0.12 * k.rnd(), b = 0.03 * (k.rnd() - 0.5), h = up * l * k.rnd(); k.at(x, y, z, 360 * k.rnd(), () => face(k, 'hay', [[-l, -0.0035, 0.004], [0, b - 0.004, 0.006 + h * 0.6], [l, 0.001, 0.004 + h], [0, b + 0.004, 0.006 + h * 0.6]], [0, 0, 1])); };
// A lump of plaster come down from a wall: an uneven slab, white on one side, grey underneath
const lump = (k, x, y) => { const s = 0.02 + 0.075 * k.rnd() ** 2.2, h = s * (0.25 + 0.3 * k.rnd()), n = 4 + Math.floor(k.rnd() * 2), up = k.rnd() < 0.6, P = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283, r = s * (0.65 + 0.5 * k.rnd()); return [Math.cos(a) * r, Math.sin(a) * r * 0.8]; }), z = P.map(() => h * (0.7 + 0.5 * k.rnd())); k.at(x, y, 0, 360 * k.rnd(), () => { face(k, up ? 'stucco' : 'concrete', P.map((p, i) => [p[0] * 0.92, p[1] * 0.92, z[i]]), [0, 0, 1]); P.forEach((p, i) => { const q = P[(i + 1) % n], a = Math.atan2(p[1] + q[1], p[0] + q[0]); face(k, 'concrete', [[...p, 0], [...q, 0], [q[0] * 0.92, q[1] * 0.92, z[(i + 1) % n]], [p[0] * 0.92, p[1] * 0.92, z[i]]], [Math.cos(a), Math.sin(a), 0.2]); }); }); };
// Hay: a low heap with an uneven skirt, stalks standing out all over
function heap(k, x, y, R, H, n = 90) {
  const m = k.mesh('hay', 'small', k.group), S = 26, T = 7, ph = [k.rnd() * 6, k.rnd() * 6, k.rnd() * 6], edge = (a) => 1 + 0.16 * Math.sin(2 * a + ph[0]) + 0.1 * Math.sin(5 * a + ph[1]) + 0.05 * Math.sin(11 * a + ph[2]), top = (t, a) => H * (Math.cos(Math.min(1, t) * Math.PI) * 0.5 + 0.5) * (1 + 0.2 * Math.sin(3 * a + ph[1] + t * 5) * t + 0.1 * Math.min(1, t * 6) * Math.sin(7 * a + t * 9)), at = (t, a) => { const r = R * t * edge(a); return [r * Math.cos(a), r * Math.sin(a), top(t, a)]; };
  k.at(x, y, 0.002, 0, () => { const id = []; for (let j = 0; j <= T; j++) for (let i = 0; i <= S; i++) { const t = (j / T) ** 0.9, a = (i / S) * 6.283, p = at(t, a), u = at(t + 0.03, a), v = at(Math.max(t, 0.05), a + 0.08), w = at(Math.max(t, 0.05), a), du = u.map((q, c) => q - p[c]), dv = v.map((q, c) => q - w[c]), l = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]]; id.push(k.v(m, p, j ? l.map((q) => q * Math.sign(l[2] || 1)) : [0, 0, 1], [p[0], p[1] + p[2]])); }
    for (let j = 0; j < T; j++) for (let i = 0; i < S; i++) { const o = j * (S + 1) + i; k.quad(m, id[o], id[o + 1], id[o + S + 2], id[o + S + 1]); }
    for (let i = 0; i < n; i++) { const t = Math.sqrt(k.rnd()) * 1.25, a = k.rnd() * 6.283, p = at(t, a); stalk(k, p[0], p[1], t < 1 ? p[2] : 0, t < 1 ? 1.2 : 0.1); } });
}
const bale = (k) => { k.box('hay', -0.46, -0.23, 0, 0.46, 0.23, 0.36, { r: 0.035 }); for (const x of [-0.2, 0.2]) k.tube('bark', [[x, -0.235, 0.02], [x, -0.235, 0.35], [x, -0.2, 0.364], [x, 0.2, 0.364], [x, 0.235, 0.35], [x, 0.235, 0.02]], 0.004, 4); for (let i = 0; i < 34; i++) stalk(k, 0.95 * (k.rnd() - 0.5), 0.46 * (k.rnd() - 0.5), 0.355, 0.7); for (let i = 0; i < 16; i++) { const s = i & 1 ? 1 : -1; k.at(0.9 * (k.rnd() - 0.5), s * 0.232, 0.05 + 0.28 * k.rnd(), s > 0 ? 0 : 180, () => stalk(k, 0, 0, 0, 1), -90); } };
const board = (k, l, w = 0.14) => k.box('deal', 0, -w / 2, 0, l, w / 2, 0.022, { r: 0.002, grain: 0 });
// Weeds out of the joints: thin blades in a tuft
const tuft = (k, x, y, h) => k.at(x, y, 0, 360 * k.rnd(), () => { const n = 7 + Math.floor(k.rnd() * 5); for (let i = 0; i < n; i++) { const l = h * (0.5 + 0.6 * k.rnd()); k.at(0.02 * (k.rnd() - 0.5), 0.02 * (k.rnd() - 0.5), 0, i * 137, () => k.leaf(i % 3 ? 'weed' : 'straw', l, 0.014, l * 0.25), 0, -(52 + 30 * k.rnd())); } });

// Along the walls of a room x0, y0, x1, y1: lumps of plaster at their foot. Leaves blow into the corners, a few into the middle
function litter(k, [x0, y0, x1, y1], { lumps = 14, leaves = 16, windows = '' } = {}) {
  const W = x1 - x0, D = y1 - y0, side = (off) => { const u = k.rnd() * (2 * W + 2 * D); return u < W ? [x0 + u, y0 + off] : u < 2 * W ? [x0 + u - W, y1 - off] : u < 2 * W + D ? [x0 + off, y0 + u - 2 * W] : [x1 - off, y0 + u - 2 * W - D]; };
  for (let i = 0; i < lumps; i++) lump(k, ...side(0.05 + 0.5 * k.rnd() ** 2.5)); for (let i = 0; i < leaves; i++) leaf(k, ...(k.rnd() < 0.65 ? side(0.05 + 0.7 * k.rnd() ** 2) : [x0 + 0.2 + (W - 0.4) * k.rnd(), y0 + 0.2 + (D - 0.4) * k.rnd()]));
  for (const w of windows) for (let i = 0; i < 9; i++) { const d = 0.08 + 0.9 * k.rnd() ** 1.6, a = k.rnd(); splinter(k, ...(w === 'n' ? [x0 + a * W, y1 - d] : w === 's' ? [x0 + a * W, y0 + d] : w === 'e' ? [x1 - d, y0 + a * D] : [x0 + d, y0 + a * D])); }
}
const papers = (k, list) => { for (const [x, y, r, s] of list) k.at(x, y, 0.004 + 0.002 * k.rnd(), r, () => { const [, , w, h] = SHEET[s], b = s === 'paper' ? 0.4 : 0.2; k.print([-b / 2, (-b * h) / w / 2, 0], [b, 0, 0.004], [0, (b * h) / w, 0], SHEET[s]); }); };

export function ruin(k, plan) {
  const { GF, F1, RF } = plan.Z, g = (n) => { k.group = `ruin:${n}`; };
  k.at(0, 0, F1, 0, () => {
    g('salon'); litter(k, [0.33, 5.62, 6.0, 18.66], { lumps: 46, leaves: 70, windows: 'wne' }); heap(k, 1.55, 10.2, 1.05, 0.5, 170); heap(k, 4.75, 13.9, 0.75, 0.24, 110); heap(k, 2.7, 11.9, 0.5, 0.1, 70); for (let i = 0; i < 150; i++) stalk(k, 0.6 + 5.2 * k.rnd(), 8.2 + 7.5 * k.rnd(), 0);
    k.at(5.3, 12.05, 0, 84, () => bale(k)); k.at(5.25, 11.1, 0, 97, () => bale(k)); k.at(5.28, 11.62, 0.362, 80, () => bale(k)); k.at(4.45, 11.75, 0, 20, () => { k.at(0, 0, 0.23, 0, () => bale(k), 90); });
    k.at(4.95, 9.3, 0.215, 150, () => k.at(0, 0, 0, 0, () => chair(k), -96)); k.at(0.42, 13.3, 0.02, 62, () => board(k, 1.9)); k.at(0.7, 13.1, 0.02, 48, () => board(k, 1.5, 0.11)); k.at(0.4, 9.0, 0, 90, () => k.at(0, 0, 0.02, 0, () => board(k, 1.9, 0.16), 0, -66));
    papers(k, [[2.4, 9.75, 20, 'letter'], [2.9, 13.2, 118, 'paper'], [4.2, 15.3, 72, 'letter'], [1.4, 12.9, -30, 'letter'], [3.9, 10.4, 200, 'letter'], [5.2, 16.2, 14, 'paper'], [3.5, 6.4, 95, 'letter']]);
    g('kitchen'); litter(k, [0.33, 0.9, 5.9, 5.4], { lumps: 30, leaves: 26, windows: 'ws' }); k.at(2.7, 3.6, 0.215, 35, () => k.at(0, 0, 0, 0, () => chair(k), -96)); papers(k, [[3.4, 2.9, 40, 'letter'], [2.2, 2.3, 100, 'calendar']]); for (let i = 0; i < 9; i++) { const a = k.rnd() * 6.283, r = 0.35 * k.rnd(); k.at(4.4 + r * Math.cos(a), 3.0 + r * Math.sin(a), 0, 360 * k.rnd(), () => k.lathe('enamel', [[0.03, 0.002], [0.1, 0.014], [0.1, 0.017], [0.03, 0.006]], 8, { arc: [0, 50 + 60 * k.rnd()] })); }
    g('bedroom'); litter(k, [15.6, 9.62, 21.16, 18.66], { lumps: 36, leaves: 44, windows: 'en' }); heap(k, 19.7, 15.7, 0.7, 0.2, 90); for (let i = 0; i < 40; i++) stalk(k, 17.8 + 3.2 * k.rnd(), 13.5 + 4 * k.rnd(), 0); papers(k, [[18.9, 13.1, 15, 'letter'], [19.6, 11.9, 80, 'paper'], [17.2, 14.6, 140, 'letter']]); k.at(18.2, 17.9, 0.02, 12, () => board(k, 1.7));
    g('bathroom'); litter(k, [15.6, 4.85, 21.16, 9.4], { lumps: 26, leaves: 30, windows: 'e' }); for (let i = 0; i < 26; i++) { const a = k.rnd() * 6.283, r = 0.5 * Math.sqrt(k.rnd()); k.at(17.0 + r * Math.cos(a), 6.9 + r * Math.sin(a), 0.001, 360 * k.rnd(), () => k.box('cobalt', -0.022, -0.022, 0, 0.022, 0.022, 0.007, { r: 0.001, no: '-z', flat: false })); }
    g('gallery'); litter(k, [6.1, 3.55, 15.4, 5.25], { lumps: 34, leaves: 30 }); papers(k, [[9.6, 4.5, 20, 'letter'], [12.4, 4.1, 95, 'paper'], [11.2, 4.8, 60, 'letter']]);
    g('son'); litter(k, [6.1, 0.55, 10.65, 3.35], { lumps: 18, leaves: 22, windows: 's' }); papers(k, [[8.5, 2.1, 30, 'letter'], [9.1, 1.7, 120, 'map']]);
    g('guest'); litter(k, [10.85, 0.55, 15.4, 3.35], { lumps: 18, leaves: 22, windows: 's' });
    g('study'); litter(k, [15.6, 0.55, 20.9, 4.65], { lumps: 24, leaves: 34, windows: 'se' }); papers(k, [[18.0, 3.2, 10, 'letter'], [18.5, 2.5, 75, 'letter'], [17.4, 2.2, 130, 'letter'], [19.2, 3.6, -20, 'paper'], [18.9, 1.6, 48, 'letter']]);
    g('terrace'); litter(k, [6.3, 5.7, 9.0, 18.6], { lumps: 12, leaves: 90 }); litter(k, [9.3, 15.6, 15.0, 18.6], { lumps: 8, leaves: 50 }); for (let i = 0; i < 34; i++) { const a = k.rnd() < 0.6, x = a ? 6.35 + 2.6 * Math.round(k.rnd() * 4) / 4 : 9.3 + 5.6 * k.rnd(), y = a ? 5.9 + 12.5 * k.rnd() : k.rnd() < 0.5 ? 18.5 - 0.2 * k.rnd() : 15.7 + 2.8 * k.rnd(); tuft(k, x + 0.05 * k.rnd(), y, 0.14 + 0.28 * k.rnd()); }
  });
  k.at(0, 0, GF, 0, () => {
    g('hall'); litter(k, [4.4, 9.7, 15.4, 14.25], { lumps: 40, leaves: 40 }); for (let i = 0; i < 40; i++) leaf(k, 6 + 9 * k.rnd(), 14.5 + 2.4 * k.rnd()); for (let i = 0; i < 26; i++) { const a = (200 - 220 * k.rnd()) * DEG; splinter(k, 10.75 + 6.2 * Math.cos(a), 11.9 + 6.2 * Math.abs(Math.sin(a)) - 0.3 * k.rnd()); } papers(k, [[10.2, 15.6, 40, 'paper'], [12.0, 16.4, 110, 'letter']]);
    g('garage'); litter(k, [1.6, 2.6, 8.4, 14.15], { lumps: 34, leaves: 26 }); heap(k, 6.9, 4.0, 0.9, 0.42, 120); k.at(7.6, 5.3, 0, 12, () => bale(k)); g('laundry'); litter(k, [14.35, 2.6, 19.4, 9.4], { lumps: 22, leaves: 8 }); g('staff'); litter(k, [8.6, 1.6, 14.15, 3.35], { lumps: 16, leaves: 8 });
  });
  k.at(0, 0, RF, 0, () => { g('deck'); for (let i = 0; i < 60; i++) leaf(k, 11 + 4.8 * k.rnd(), 6.4 + 9.2 * k.rnd()); for (let i = 0; i < 16; i++) tuft(k, 11 + 4.8 * k.rnd(), 6.6 + 9 * k.rnd(), 0.15 + 0.3 * k.rnd()); });
}

// The bathroom as somebody left it this morning: bottles in the sun on the ledge, a towel over the edge of the bath, a celluloid duck that floats when there is water
export function morning(k, plan) {
  const { tub } = plan.bath, my = (tub.y0 + tub.y1) / 2; k.group = 'bathroom'; k.at(0, 0, plan.Z.F1, 0, () => {
    k.at(21.07, tub.y1 + 0.02, 1.0445, 0, () => {
      k.at(0, 0, 0, 0, () => k.loose('lotion', 'bottle', 'glass', [0.034, 0.17], () => { k.lathe('bottle', [[0, 0], [0.032, 0], [0.034, 0.01], [0.034, 0.1], [0.026, 0.122], [0.012, 0.13], [0.012, 0.15], [0, 0.151]], 14); k.lathe('beech', [[0.011, 0.15], [0.011, 0.17], [0, 0.171]], 8); }, { top: 0.35 })); k.at(-0.02, -0.105, 0, 0, () => k.loose('medicine', 'medicine bottle', 'glass', [0.03, 0.134], () => { k.lathe('amber', [[0, 0], [0.028, 0], [0.03, 0.008], [0.03, 0.075], [0.022, 0.092], [0.011, 0.097], [0.011, 0.112], [0, 0.113]], 14); k.lathe('black', [[0.014, 0.112], [0.014, 0.134], [0, 0.135]], 10); }, { top: 0.45 }));
      k.at(0.01, -0.2, 0, 0, () => k.loose('jar', 'jar', 'clay', [0.039, 0.073], () => k.lathe('enamel', [[0, 0], [0.036, 0], [0.038, 0.01], [0.036, 0.055], [0.039, 0.057], [0.039, 0.07], [0, 0.074]], 16))); k.at(0.0, 0.12, 0, 0, () => { k.lathe('amber', [[0, 0], [0.022, 0], [0.024, 0.06], [0.01, 0.085], [0.011, 0.1], [0, 0.098]], 12); for (const [a, b] of [[0.03, 0.02], [-0.03, 0.03], [0.005, -0.035]]) k.tube('beech', [[0, 0, 0.03], [a, b, 0.24]], 0.0022, 4); });
    });
    k.at(tub.x0 + 0.62, tub.y0 + 0.065, tub.rim_m, 0, () => { const W = 0.23, z = 0.012; k.soft('sheer', -W, -0.085, 0.001, W, 0.085, 0.016, { puff: 0.003, n: 4, round: 0.7 }); k.curtain('sheer', [-W, -0.083], [W, -0.083], -0.36, z, 3, 0.006, { rows: 2, flare: 1.4 }); });
    k.at(tub.x0 + 0.95, my + 0.12, 0.0605, 200, () => k.loose('duck', 'duck', 'rubber', [0.11, 0.07, 0.07], () => { // 13 cm long
      k.at(0, 0, 0.026, 0, () => k.at(-0.052, 0, 0, 0, () => k.lathe('butter', [[0, 0], [0.012, 0.003], [0.03, 0.02], [0.038, 0.045], [0.034, 0.07], [0.02, 0.09], [0, 0.098]], 14, { squash: 1.05, sharp: 60 }), 0, 90)); k.at(0.03, 0, 0.05, 0, () => ball(k, 'butter', 0.0235)); k.at(-0.055, 0, 0.032, 0, () => k.lathe('butter', [[0.016, 0], [0.008, 0.02], [0, 0.026]], 9), 0, -55);
      k.box('orange', 0.048, -0.011, 0.068, 0.073, 0.011, 0.074, { r: 0.002, flat: false }); for (const s of [-1, 1]) k.at(0.044, s * 0.014, 0.08, 0, () => ball(k, 'black', 0.0028)); }, { r: 0.075 }));
  });
}
