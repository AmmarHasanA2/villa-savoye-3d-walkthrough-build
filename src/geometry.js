// Builds the whole villa from the blueprint. Pure geometry: runs the same in the browser and in Node.
// Four outputs per solid: what you see (finely divided, buried faces left out), what a section plane caps
// (closed and coarse), what you bump into, and the 2D linework for the minimap.
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { treeGeometry } from './tree.js';
import { Mesher, circle, rectPts, stitch } from './mesher.js';
import { channel, furnish, paint } from './furniture.js';

const DEG = Math.PI / 180;
const FIN = 0.02; // floor finish thickness, taken out of the slab so finished levels stay exactly on the JSON elevations
const CELL = 0.8, OPEN_CELL = 1.9; // largest light cell indoors and on open roof or facade, metres

export const FLOOR_MATERIAL = {
  pale_terrazzo: 'terrazzo', brushed_concrete: 'concrete', ceramic_tile_white: 'ceramic', oak_parquet: 'oak',
  warm_oak_plank: 'oak', concrete_pavers_grid: 'pavers', cobalt_blue_mosaic_tile: 'cobalt', gravel_and_planter_deck: 'gravel',
};
const LIT = new Set(['wall', 'slab', 'finish', 'ramp', 'apron', 'fixture']); // roles divided finely enough to hold a light gradient

// cells: divide faces so that light can be stored at their corners. 'joints': divide them only where another wall touches, so that the
// strip hidden in the joint can be left out; used when the light sits in a picture of its own.
export function buildModel(plan, { cells = true } = {}) {
  const walls = []; // boxes of every straight wall, recorded in a first pass, then used as hard light boundaries
  if (cells) { build(plan, walls, true); const { center: [x, y], radius_m: r } = plan.arc, w = plan.rooms.gf_garage.y1 + plan.wallT / 2, e = x - Math.sqrt(r * r - (w - y) ** 2); walls.push([e, w - 0.02, plan.Z.GF + 0.3, e, w + 0.02, plan.ceil.GF - 0.3]); } // where the curved glass meets the garage the paint changes from white to green
  return build(plan, walls, false, cells);
}

function build(plan, wallBoxes, dry, cells = false) {
  const { rooms, Z, T, fp, skin, ceil, landing, lower, upper, ext, stair, sky, colR, wallT: WALL, railH: RAIL_H, well } = plan;
  const spine = lower.x1, core = { x0: lower.x0, x1: upper.x1, y0: lower.y0, y1: lower.y1 }, stepBack = Math.min(...well.filter((p) => p[0] < lower.x1 - 0.01).map((p) => p[1])); // y where the floor over the lower leg stops

  // coordinates at which a face is divided: wall faces that touch it (hard), then even steps between them (soft)
  const cuts = (k, box) => {
    const [lo, hi] = box[k], hard = new Set();
    for (const w of wallBoxes) { if ([0, 1, 2].every((a) => w[a] <= box[a][1] + 0.02 && w[a + 3] >= box[a][0] - 0.02)) for (const v of [w[k], w[k + 3]]) if (v > lo + 0.01 && v < hi - 0.01) hard.add(Math.round(v * 1e4) / 1e4); }
    if (k === 2) for (const v of [Z.GF, ceil.GF, Z.F1, ceil.F1, Z.RF]) if (v > lo + 0.006 && v < hi - 0.006) hard.add(v);
    const flat = box[2][1] - box[2][0] < 0.01, outer = (flat && box[2][0] > Z.RF - 0.03) || box.some((b, a) => a < 2 && b[1] - b[0] < 1e-6 && (b[0] <= 0 || b[0] >= (a ? fp.y1 : fp.x1)));
    const step = cells === 'joints' ? 1e3 : outer ? OPEN_CELL : CELL; // 'joints': divided only where another wall touches
    const h = [lo, ...[...hard].sort((a, b) => a - b), hi], out = [];
    for (let j = 0; j + 1 < h.length; j++) { const n = Math.max(1, Math.ceil((h[j + 1] - h[j]) / step)); for (let i = 0; i < n; i++) out.push([h[j] + ((h[j + 1] - h[j]) * i) / n, i === 0 && j > 0]); }
    out.push([hi, false]); return out;
  };
  const parts = {};
  const m = (mat, role) => (parts[`${mat}|${role}`] ??= new Mesher(cells && LIT.has(role) ? cuts : null));
  const col = new Mesher(), cap = new Mesher();
  const inst = { columns: [], mullions: [], edgePosts: [], posts: [], trees: [], lamps: plan.lamps };
  const L2 = () => ({ walls: [], glass: [], columns: [], voids: [], ramps: [] });
  const lines = { GF: L2(), '1F': L2(), RF: L2() };
  const passages = []; // every opening a person walks through, for the clearance check
  // fn draws the same solid into each mesh; `hide` lists heights where the visible mesh has buried horizontal faces
  const solid = (mat, role, fn, hide = null) => { const g = m(mat, role); g.skipZ = hide; fn(g); g.skipZ = null; fn(col); fn(cap); };
  const unseen = (fn) => { fn(col); fn(cap); }; // walked on and cut by sections, but drawn separately
  const xIn = fp.x1 - skin, yIn = fp.y1 - skin;

  // ---- helpers --------------------------------------------------------------------------------
  // Straight wall on a grid line. axis 'x' runs east-west at y = at; axis 'y' runs north-south at x = at.
  // Doors are notched out of the outline and windows are holes in it, so each run is one solid without joints.
  function wall({ axis, at, a, b, z0, z1, t = WALL, lvl, open = [], hide }) {
    const cut = (lvl === 'GF' ? Z.GF : lvl === '1F' ? Z.F1 : Z.RF) + 1.2;
    const line = (p, q) => q - p > 1e-4 && lvl && lines[lvl].walls.push(axis === 'x' ? [p, at - t / 2, q, at + t / 2] : [at - t / 2, p, at + t / 2, q]);
    const run = (p, q, list) => {
      if (q - p < 1e-4) return;
      if (dry) wallBoxes.push(axis === 'x' ? [p, at - t / 2, z0, q, at + t / 2, z1] : [at - t / 2, p, z0, at + t / 2, q, z1]);
      const outline = [[p, z0]], holes = []; let s = p;
      for (const o of list) {
        if (o.sill) holes.push([[o.a, o.sill], [o.b, o.sill], [o.b, o.head], [o.a, o.head]]);
        else outline.push([o.a, z0], [o.a, o.head], [o.b, o.head], [o.b, z0]);
        if ((o.sill ?? z0) <= cut && o.head >= cut) { line(s, o.a); s = o.b; }
      }
      line(s, q);
      outline.push([q, z0], [q, z1], [p, z1]);
      solid('stucco', 'wall', (g) => (axis === 'x' ? g.extrudeY(outline, at - t / 2, at + t / 2, holes) : g.extrudeX(outline, at - t / 2, at + t / 2, holes)), hide);
    };
    let s = a, list = [];
    for (const o of [...open].sort((p, q) => p.a - q.a)) {
      if (o.name) passages.push({ name: o.name, axis, at, a: o.a, b: o.b, z: o.z, head: o.head ?? z1 });
      if (o.head) list.push(o); else { run(s, o.a, list); s = o.b; list = []; } // full-height opening: the wall stops and starts again
    }
    run(s, b, list);
  }
  // Partition on a room boundary; its doorways are looked up in the JSON by position.
  const partition = (lvl, axis, at, a, b, t = WALL, extra = []) => {
    const z = lvl === 'GF' ? Z.GF : Z.F1, zt = lvl === 'GF' ? ceil.GF : ceil.F1;
    const open = plan.doorways[lvl].filter((d) => d.axis === axis && Math.abs(d.at - at) < 1e-6 && d.from >= a && d.to <= b).map((d) => ({ a: d.from, b: d.to, z, head: d.head_m ? z + d.head_m : undefined, name: d.id }));
    wall({ axis, at, a, b, t, lvl, z0: z - FIN, z1: zt, open: [...open, ...extra], hide: [z - FIN, zt] });
  };
  const floor = (mat, pts, z, holes, rot) => solid(mat, 'finish', (g) => g.prism(pts, z - FIN, z, holes, rot), [z - FIN]);
  const area2D = (p) => p.reduce((s, a, k) => { const b = p[(k + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  const span = (prof) => [Math.min(...prof.map((p) => p[0])), Math.max(...prof.map((p) => p[0]))];
  const paneY = (x, prof, lvl) => { m('glass', 'glass').poly(prof, [], ([y, z]) => [x, y, z], [1, 0, 0], area2D(prof) < 0); col.extrudeX(prof, x - 0.02, x + 0.02); if (lvl) lines[lvl].glass.push([x, span(prof)[0], x, span(prof)[1]]); };
  const paneX = (y, prof, lvl) => { m('glass', 'glass').poly(prof, [], ([x, z]) => [x, y, z], [0, -1, 0], area2D(prof) < 0); col.extrudeY(prof, y - 0.02, y + 0.02); if (lvl) lines[lvl].glass.push([span(prof)[0], y, span(prof)[1], y]); };
  const mullion = (x, y, z0, z1, wx = 0.04, wy = 0.06, rot = 0) => z1 - z0 > 0.03 && inst.mullions.push({ x, y, z: (z0 + z1) / 2, sx: wx, sy: wy, sz: z1 - z0, rot });
  const bar = (...b) => m('frame', 'frame').box(...b);
  const steel = () => m('steel', 'rail');
  const post = (x, y, z0, z1, r = 0.012) => inst.posts.push({ x, y, z: (z0 + z1) / 2, r, h: z1 - z0 });
  // Pipe handrail with two lower lines and posts.
  function rail(path, { spacing = 1.2, heights = [RAIL_H, 0.63, 0.31] } = {}) {
    heights.forEach((h, k) => steel().pipe(path.map(([x, y, z]) => [x, y, z + h]), k ? 0.011 : 0.021));
    for (let s = 0; s < path.length - 1; s++) {
      const [p, q] = [path[s], path[s + 1]], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / spacing)), w = 0.015;
      for (let k = s ? 1 : 0; k <= n; k++) { const c = p.map((v, j) => v + ((q[j] - v) * k) / n); post(c[0], c[1], c[2], c[2] + RAIL_H, 0.014); }
      if (Math.abs(p[0] - q[0]) < 1e-6) col.extrudeX([[p[1], p[2]], [q[1], q[2]], [q[1], q[2] + RAIL_H], [p[1], p[2] + RAIL_H]], p[0] - w, p[0] + w);
      else col.extrudeY([[p[0], p[2]], [q[0], q[2]], [q[0], q[2] + RAIL_H], [p[0], p[2] + RAIL_H]], p[1] - w, p[1] + w);
    }
  }

  // ---- floor plates ---------------------------------------------------------------------------
  const stairHole = circle(stair.x, stair.y, stair.r);
  const skyPoly = [[sky.x0, sky.y0], [sky.x1, sky.y0], [sky.x1, sky.slotY1], [sky.slotX0, sky.slotY1], [sky.slotX0, sky.y1], [sky.x0, sky.y1]];
  const inner = rectPts({ x0: skin, y0: skin, x1: xIn, y1: yIn });
  solid('stucco', 'slab', (g) => g.prism(inner, ceil.GF, Z.F1 - FIN, [well, stairHole]), [Z.F1 - FIN]);
  solid('stucco', 'slab', (g) => g.prism(inner, ceil.F1, Z.RF - FIN, [skyPoly, stairHole]), [Z.RF - FIN]);
  lines['1F'].voids.push(well, stairHole); lines.RF.voids.push(skyPoly, stairHole);

  // ---- pilotis --------------------------------------------------------------------------------
  const cylinder = (g, x, y, z0, z1) => g.arcWall(x, y, 0, colR, 0, 360, z0, z1, 20);
  const post2 = plan.grid.facade_posts;
  for (const y of plan.grid.y_lines) for (const x of plan.grid.x_lines) {
    const edge = y === fp.y0 || y === fp.y1; // these stand half outside the wall above, so they stop at its underside
    const top = edge ? ceil.GF : ceil.GF + 0.2;
    inst.columns.push({ x, y, z0: Z.GF - 0.03, z1: top, r: colR, level: 'GF' }); lines.GF.columns.push([x, y]);
    for (const g of [col, cap]) cylinder(g, x, y, Z.GF - 0.03, top);
    if (edge) { // the roof edge above stands on steel posts inside the facade
      const py = y === fp.y0 ? skin / 2 : fp.y1 - skin / 2, r = plan.ribbons.find((q) => q.side === 'south');
      inst.edgePosts.push({ x, y: py, z: Z.F1 + (r.sill_m + r.head_m) / 2, sx: post2.size_x_m, sy: post2.size_y_m, sz: r.head_m - r.sill_m, rot: 0 });
      cap.box(x - post2.size_x_m / 2, py - post2.size_y_m / 2, Z.F1 + r.sill_m, x + post2.size_x_m / 2, py + post2.size_y_m / 2, Z.F1 + r.head_m); continue;
    }
    inst.columns.push({ x, y, z0: ceil.GF + 0.2, z1: ceil.F1 + 0.2, r: colR, level: '1F' }); lines['1F'].columns.push([x, y]);
    for (const g of [col, cap]) cylinder(g, x, y, ceil.GF + 0.2, ceil.F1 + 0.2);
  }

  // ---- ground floor ---------------------------------------------------------------------------
  const { gf_garage: G, gf_laundry: L, gf_chauffeur: C } = rooms, h = WALL / 2, EW = plan.eastWall;
  const [acx, acy] = plan.arc.center, ar = plan.arc.radius_m, onArc = (a, r = ar) => [acx + r * Math.cos(a * DEG), acy + r * Math.sin(a * DEG)];
  const aEast = plan.arc.start_deg, aWest = 180 - Math.asin((G.y1 + h - acy) / ar) / DEG, aFloor = 180 - Math.asin((G.y1 - acy) / ar) / DEG;
  const arcPts = Array.from({ length: 49 }, (_, k) => onArc(aEast + ((aFloor - aEast) * k) / 48));
  floor(FLOOR_MATERIAL[rooms.gf_foyer.floor], [...arcPts, [G.x1, G.y1], [G.x1, C.y1], [L.x0, C.y1], [L.x0, L.y1], [EW.x, L.y1]], Z.GF);
  for (const r of [G, L, C]) floor(FLOOR_MATERIAL[r.floor], rectPts(r), Z.GF);
  const GD = plan.garageDoor;
  partition('GF', 'y', G.x0, G.y0 - h, G.y1 + h, WALL, [{ a: GD.y0, b: GD.y1, head: GD.head_m }]);
  solid('frame', 'wall', (g) => g.box(GD.x - 0.03, GD.y0, Z.GF, GD.x + 0.03, GD.y1, GD.head_m));
  for (let y = GD.y0 + 0.435; y < GD.y1 - 0.2; y += 0.435) bar(GD.x - 0.045, y - 0.012, Z.GF, GD.x - 0.03, y + 0.012, GD.head_m);
  partition('GF', 'x', G.y0, G.x0 + h, G.x1 - h);
  partition('GF', 'y', G.x1, C.y0 - h, G.y1 + h);
  partition('GF', 'x', G.y1, G.x0 + h, G.x1 - h);
  partition('GF', 'x', C.y0, C.x0 + h, C.x1 - h);
  partition('GF', 'y', L.x0, C.y0 - h, L.y1 + h);
  partition('GF', 'x', C.y1, C.x0 + h, C.x1 - h);
  partition('GF', 'x', L.y0, L.x0 + h, L.x1 - h);
  partition('GF', 'y', L.x1, L.y0 - h, L.y1 + h);
  partition('GF', 'x', L.y1, L.x0 + h, L.x1 - h);
  partition('GF', 'y', EW.x, EW.y0 + h, EW.y1);

  // curved glazing: flat panes between slim steel mullions, split either side of the entry door
  const D = plan.door, half = Math.asin((D.x1 - acx) / ar) / DEG, head = D.head_m;
  for (const [a0, a1] of [[aEast, 90 - half], [90 + half, aWest]]) {
    const n = Math.round(((a1 - a0) * DEG * ar) / 0.6);
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n, p = onArc(a); mullion(p[0], p[1], Z.GF, ceil.GF, 0.07, 0.035, a * DEG);
      if (k < n) { const q = onArc(a0 + ((a1 - a0) * (k + 1)) / n); m('glass', 'glass').quad([...p, Z.GF], [...q, Z.GF], [...q, ceil.GF], [...p, ceil.GF]); lines.GF.glass.push([...p, ...q]); }
    }
    col.arcWall(acx, acy, ar - 0.02, ar + 0.02, a0, a1, Z.GF - FIN, ceil.GF, 5);
    for (const [z0, z1] of [[Z.GF, Z.GF + 0.06], [ceil.GF - 0.06, ceil.GF]]) m('frame', 'frame').arcWall(acx, acy, ar - 0.035, ar + 0.035, a0, a1, z0, z1, 4);
  }
  for (const [x, s] of [[D.x0, -1], [D.x1, 1]]) {
    solid('frame', 'frame', (g) => g.box(Math.min(x, x + s * 0.06), D.y0, Z.GF, Math.max(x, x + s * 0.06), D.y1, ceil.GF)); // jambs outside the clear width
    const lx = x + s * 0.03, w = (D.x1 - D.x0) / 2; // leaves stand open at 90 degrees, folded back past the jamb line
    for (const b of [[D.y0 - w, Z.GF + 0.01, D.y0 - w + 0.06, head], [D.y0 - 0.06, Z.GF + 0.01, D.y0, head], [D.y0 - w + 0.06, Z.GF + 0.01, D.y0 - 0.06, 0.12], [D.y0 - w + 0.06, head - 0.07, D.y0 - 0.06, head]]) bar(lx - 0.02, b[0], b[1], lx + 0.02, b[2], b[3]);
    m('glass', 'glass').quad([lx, D.y0 - w + 0.06, 0.12], [lx, D.y0 - 0.06, 0.12], [lx, D.y0 - 0.06, head - 0.07], [lx, D.y0 - w + 0.06, head - 0.07]);
    col.box(lx - 0.02, D.y0 - w, Z.GF, lx + 0.02, D.y0, head); lines.GF.glass.push([lx, D.y0 - w, lx, D.y0]);
  }
  solid('frame', 'frame', (g) => g.box(D.x0, D.y0, head, D.x1, D.y1, head + 0.07));
  paneX((D.y0 + D.y1) / 2, [[D.x0, head + 0.07], [D.x1, head + 0.07], [D.x1, ceil.GF], [D.x0, ceil.GF]]);
  passages.push({ name: 'Main entry door', axis: 'x', at: (D.y0 + D.y1) / 2, a: D.x0, b: D.x1, z: Z.GF, head });

  // washbasin on a pedestal
  const [bx, by] = plan.basin.center, br = plan.basin.radius_m, bz = plan.basin.rim_height_m;
  solid('porcelain', 'fixture', (g) => g.arcWall(bx, by, 0, 0.09, 0, 360, Z.GF, bz - 0.18, 20));
  solid('porcelain', 'fixture', (g) => g.arcWall(bx, by, 0, br, 0, 360, bz - 0.18, bz - 0.14, 15));
  m('porcelain', 'fixture').arcWall(bx, by, br - 0.03, br, 0, 360, bz - 0.14, bz, 15);
  steel().pipe([[bx - 0.2, by, bz], [bx - 0.2, by, bz + 0.22], [bx - 0.05, by, bz + 0.22]], 0.012);

  // ---- ramps ----------------------------------------------------------------------------------
  const flight = (f, mat, inset = 0) => {
    const { x0, x1 } = f, cutY = f.za - T < -0.05 ? f.yAt(T - 0.05) : null;
    const body = cutY ? [[f.y0, -0.05], [cutY, -0.05], [f.y1, f.zb - T], [f.y1, f.zb - FIN], [f.y0, f.za - FIN]] : [[f.y0, f.za - T], [f.y1, f.zb - T], [f.y1, f.zb - FIN], [f.y0, f.za - FIN]];
    if (inset) unseen((g) => g.extrudeX(body, x0, x1)); else solid('stucco', 'ramp', (g) => g.extrudeX(body, x0, x1), [-0.05]);
    solid(mat, 'ramp', (g) => g.extrudeX([[f.y0, f.za - FIN], [f.y1, f.zb - FIN], [f.y1, f.zb], [f.y0, f.za]], x0 + inset, x1 - inset));
  };
  flight(lower, 'terrazzo'); flight(upper, 'terrazzo');
  solid('stucco', 'ramp', (g) => g.box(landing.x0, landing.y0, landing.z - T, landing.x1, landing.y1, landing.z - FIN), [landing.z - FIN]);
  solid('terrazzo', 'ramp', (g) => g.box(landing.x0, landing.y0, landing.z - FIN, landing.x1, landing.y1, landing.z), [landing.z - FIN]);
  lines.GF.ramps.push({ ...lower, up: 1 }, { ...upper, up: -1 }); lines.GF.landing = landing; lines['1F'].ramps.push({ ...ext, up: 1 });
  const e = 0.04;
  rail([[lower.x0 + e, lower.y0, lower.za], [lower.x0 + e, lower.y1, lower.zb], [lower.x0 + e, landing.y1 - e, landing.z], [upper.x1 - e, landing.y1 - e, landing.z], [upper.x1 - e, upper.y1, landing.z], [upper.x1 - e, upper.y0 + 0.3, upper.z(upper.y0 + 0.3)]]);
  // the lower leg's inner rail runs until its top meets the underside of the upper leg
  const meet = (upper.z(0) - T - RAIL_H - lower.z(0)) / (lower.slope - upper.slope);
  rail([[lower.x1 - e, lower.y0, lower.za], [lower.x1 - e, meet - 0.05, lower.z(meet - 0.05)]]);
  rail([[upper.x0 + e, upper.y0 + 0.3, upper.z(upper.y0 + 0.3)], [upper.x0 + e, upper.y1, landing.z]]);

  // exterior ramp: paving between solid white parapets; parapet, ramp edge and the wall closing the wedge below are one piece
  const PT = ext.parapet, PH = plan.parapet, zc = ceil.F1, z1 = Z.F1, under = (y) => ext.z(y) - T, y1w = sky.y1, LIP = 0.012, zl = zc - LIP; // upstands end a little below the ceiling they frame, so no two faces share an edge line
  flight(ext, 'pavers', PT);
  const fascia = [[ext.y0, z1 - FIN], [stepBack, z1 - FIN], [stepBack, under(stepBack)], [y1w, under(y1w)], [y1w, ext.z(y1w) + PH], [ext.y0, ext.za + PH]];
  for (const x of [ext.x0, ext.x1 - PT]) unseen((g) => g.extrudeX(fascia, x, x + PT));
  unseen((g) => g.box(ext.x0 + PT, stepBack - PT, z1 - FIN, ext.x1 - PT, stepBack, under(stepBack - PT)));
  { // what is drawn is one continuous skin with nothing hidden inside it: a hidden face seen edge-on would win single pixels at the ramp's edge
    const g = m('stucco', 'ramp'), { x0, x1, y0, y1 } = ext, zt = (y) => ext.z(y) - FIN, zp = (y) => ext.z(y) + PH, xa = x0 + PT, xb = x1 - PT;
    const outer = [[y0, z1 - FIN], [stepBack, z1 - FIN], [stepBack, under(stepBack)], [y1, under(y1)], [y1, zt(y1)], [y1w, zt(y1w)], [y1w, zp(y1w)], [y0, zp(y0)]], inner = [[y0, ext.z(y0)], [y1w, ext.z(y1w)], [y1w, zp(y1w)], [y0, zp(y0)]];
    const side = (prof, x, s) => g.poly(prof, [], ([y, z]) => [x, y, z], [s, 0, 0], s < 0), north = (a, b, y, lo, hi) => g.quad([b, y, lo], [a, y, lo], [a, y, hi], [b, y, hi]), south = (a, b, y, lo, hi) => g.quad([a, y, lo], [b, y, lo], [b, y, hi], [a, y, hi]);
    const top = (a, b, p, q, z) => g.quad([a, p, z(p)], [b, p, z(p)], [b, q, z(q)], [a, q, z(q)]);
    side(outer, x0, -1); side(outer, x1, 1); side(inner, xa, 1); side(inner, xb, -1);
    g.quad([x0, stepBack, under(stepBack)], [x0, y1, under(y1)], [x1, y1, under(y1)], [x1, stepBack, under(stepBack)]);
    north(x0, x1, stepBack, z1 - FIN, under(stepBack)); north(x0, x1, y1, under(y1), zt(y1));
    for (const [a, b] of [[x0, xa], [xb, x1]]) { south(a, b, y0, z1 - FIN, zp(y0)); north(a, b, y1w, zt(y1w), zp(y1w)); top(a, b, y0, y1w, zp); top(a, b, y1w, y1, zt); }
  }
  lines['1F'].walls.push([ext.x0, ext.y0, ext.x0 + PT, y1w], [ext.x1 - PT, ext.y0, ext.x1, y1w]);

  // ---- glazing round the ramp well on the first floor -----------------------------------------
  const gx = core.x0 + 0.05, gn = landing.y1 - 0.03, ge = core.x1 - 0.01, gs = ext.x1 - PT / 2, yTri = ext.yAt(zc - PH);
  paneY(gx, [[stepBack, z1], [gn, z1], [gn, under(gn)], [stepBack, under(stepBack)]], '1F');
  paneY(ge, [[ext.y0, z1], [gn, z1], [gn, zc], [ext.y0, zc]], '1F');
  paneX(gn, [[core.x0, z1], [spine, z1], [spine, under(gn)], [core.x0, under(gn)]], '1F');
  paneX(gn, [[spine, z1], [core.x1, z1], [core.x1, zc], [spine, zc]], '1F');
  paneY(gs, [[ext.y0, z1 + PH], [yTri, zc], [ext.y0, zc]]);
  for (let k = 0; k <= 5; k++) { const y = stepBack + ((gn - stepBack) * k) / 5; mullion(gx, y, z1, under(y), 0.05, 0.035); }
  for (let k = 0; k <= 8; k++) { const y = ext.y0 + ((gn - ext.y0) * k) / 8; mullion(ge, y, z1, zc, 0.05, 0.035); }
  for (let k = 0; k <= 4; k++) { const y = ext.y0 + ((yTri - ext.y0) * k) / 5; mullion(gs, y, ext.z(y) + PH, zc, 0.05, 0.035); }
  mullion((core.x0 + spine) / 2, gn, z1, under(gn), 0.035, 0.05); mullion((spine + core.x1) / 2, gn, z1, zc, 0.035, 0.05); mullion(spine, gn, z1, zc, 0.05, 0.05);
  bar(gx - 0.025, stepBack, z1, gx + 0.025, gn, z1 + 0.05); bar(ge - 0.025, ext.y0, z1, ge + 0.025, gn, z1 + 0.05); bar(ge - 0.025, ext.y0, zc - 0.05, ge + 0.025, gn, zc); bar(core.x0, gn - 0.025, z1, core.x1, gn + 0.025, z1 + 0.05);

  // ---- first floor ----------------------------------------------------------------------------
  const { '1f_salon': S, '1f_terrace': W, '1f_kitchen': K, '1f_master': M, '1f_master_bath': MB, '1f_son_bed': SB, '1f_guest_bed': GB, '1f_gallery': GA, '1f_southeast': SE } = rooms;
  const fm = (r) => FLOOR_MATERIAL[r.floor];
  for (const [r, rot] of [[S, true], [K], [M, true], [MB], [SB], [GB], [SE]]) floor(fm(r), rectPts(r), Z.F1, [], rot);
  floor(fm(GA), [[GA.x0, GA.y0], [GA.x1, GA.y0], [GA.x1, W.y0], [core.x1, W.y0], [core.x1, core.y0], [upper.x0, core.y0], [upper.x0, W.y0], [GA.x0, W.y0]], Z.F1);
  floor(fm(W), [[W.x0, W.y0], [upper.x0, W.y0], [upper.x0, stepBack], [core.x0, stepBack], [core.x0, landing.y1], [core.x1, landing.y1], [core.x1, W.y0], [W.x1, W.y0], [W.x1, W.y1], [W.x0, W.y1]], Z.F1, [stairHole]);
  partition('1F', 'y', K.x1, skin, W.y0);
  partition('1F', 'x', K.y1, K.x0, K.x1 - h);
  partition('1F', 'y', W.x1, skin, yIn);
  partition('1F', 'x', SE.y1, SE.x0 + h, SE.x1);
  partition('1F', 'x', MB.y1, MB.x0 + h, MB.x1);
  partition('1F', 'x', GA.y0, GA.x0 + h, GA.x1 - h);
  partition('1F', 'y', GB.x0, skin, GB.y1 - h);
  const GW = plan.galleryWall; partition('1F', 'x', (GW.y0 + GW.y1) / 2, GA.x0 + h, GA.x1 - h, GW.y1 - GW.y0);

  // salon glass wall; its plane sits just clear of the pilotis on the x = 6.00 line
  const SG = plan.slide, gap = SG.open_sliding_gap, sx = W.x0 + colR + 0.02;
  for (const [a, b] of [[SG.y0, gap.y0], [gap.y1, SG.y1]]) {
    paneY(sx, [[a, z1], [b, z1], [b, zc], [a, zc]], '1F');
    const n = Math.round((b - a) / 1.55); for (let k = 0; k <= n; k++) mullion(sx, a + ((b - a) * k) / n, z1, zc, 0.06, 0.045);
  }
  bar(sx - 0.03, SG.y0, zc - 0.07, sx + 0.03, SG.y1, zc); bar(sx - 0.03, SG.y0, z1 - 0.005, sx + 0.03, SG.y1, z1 + 0.012);
  partition('1F', 'y', (SG.x0 + SG.x1) / 2, SG.y1, yIn, SG.x1 - SG.x0);
  passages.push({ name: 'Salon - Terrace sliding gap', axis: 'y', at: sx, a: gap.y0, b: gap.y1, z: z1, head: zc });

  // bath and chaise
  const tub = plan.bath.tub, ch = plan.bath.chaise, rim = tub.rim_m, tw = 0.13, cob = (fn, hide = [z1]) => solid('cobalt', 'fixture', fn, hide);
  cob((g) => g.box(tub.x0, tub.y0, z1, tub.x1, tub.y0 + tw, z1 + rim)); cob((g) => g.box(tub.x0, tub.y1 - tw, z1, tub.x1, tub.y1, z1 + rim));
  cob((g) => g.box(tub.x0, tub.y0 + tw, z1, tub.x0 + tw, tub.y1 - tw, z1 + rim)); cob((g) => g.box(tub.x1 - tw, tub.y0 + tw, z1, tub.x1, tub.y1 - tw, z1 + rim));
  cob((g) => g.box(tub.x0 + tw, tub.y0 + tw, z1, tub.x1 - tw, tub.y1 - tw, z1 + 0.06));
  const prof = [[ch.x1, z1], [ch.x0, z1]], Lc = ch.x1 - ch.x0;
  for (let k = 0; k <= 28; k++) { const t = k / 28; prof.push([ch.x0 + Lc * t, z1 + 0.42 + 0.13 * Math.sin(t * 2 * Math.PI * 1.15 + 0.5) + 0.32 * t ** 5]); }
  cob((g) => g.extrudeY(prof, ch.y0, ch.y1));
  lines['1F'].fixtures = [tub, ch];

  // ---- facade box and ribbon windows ----------------------------------------------------------
  const top = Z.RF + PH;
  for (const r of plan.ribbons) {
    const ns = r.side === 'north' || r.side === 'south', at = { north: fp.y1 - skin / 2, south: fp.y0 + skin / 2, west: fp.x0 + skin / 2, east: fp.x1 - skin / 2 }[r.side];
    const a = ns ? r.x0 : r.y0, b = ns ? r.x1 : r.y1, sill = Z.F1 + r.sill_m, hd = Z.F1 + r.head_m, [ra, rb] = ns ? [fp.x0, fp.x1] : [skin, yIn];
    wall({ axis: ns ? 'x' : 'y', at, a: ra, b: rb, z0: ceil.GF, z1: top, t: skin, lvl: '1F', open: [{ a, b, sill, head: hd }] });
    lines.RF.walls.push(ns ? [ra, at - skin / 2, rb, at + skin / 2] : [at - skin / 2, ra, at + skin / 2, rb]);
    // mullions on quarter bays of the structural grid
    const g0 = ns ? plan.grid.x_lines[0] : plan.grid.y_lines[0], q = plan.grid.bay_spacing_m / 4, un = r.unglazed, stops = [a];
    for (let k = -2; k < 20; k++) { const v = g0 + k * q; if (v > a + 0.2 && v < b - 0.2) stops.push(v); }
    if (un) for (const v of [un.x0, un.x1]) if (!stops.some((s) => Math.abs(s - v) < 0.01)) stops.push(v);
    stops.push(b); stops.sort((p, s) => p - s);
    stops.forEach((s, k) => {
      const post = ns && plan.grid.x_lines.some((x) => Math.abs(x - s) < 1e-6);
      if (!post && !(un && s > un.x0 + 0.01 && s < un.x1 - 0.01)) ns ? mullion(s, at, sill, hd, 0.045, 0.07) : mullion(at, s, sill, hd, 0.07, 0.045);
      if (k === stops.length - 1) return;
      const n = stops[k + 1], pr = [[s, sill], [n, sill], [n, hd], [s, hd]];
      if (un && s >= un.x0 - 1e-6 && n <= un.x1 + 1e-6) return; // the terrace looks out through an unglazed opening
      ns ? paneX(at, pr, '1F') : paneY(at, pr, '1F');
      for (const [u, v] of [[sill, sill + 0.05], [hd - 0.05, hd]]) ns ? bar(s, at - 0.03, u, n, at + 0.03, v) : bar(at - 0.03, s, u, at + 0.03, n, v);
    });
    // the opening itself is closed to the body everywhere, glazed or not
    if (un) col.box(un.x0, at - 0.02, sill, un.x1, at + 0.02, hd);
  }

  // ---- spiral stair ---------------------------------------------------------------------------
  const per = stair.per, storeys = Math.round((stair.z1 - stair.z0) / (Z.F1 - Z.GF)), n = per * storeys, dz = (stair.z1 - stair.z0) / n, da = 360 / per, a0 = stair.entry, ri = 0.08, ro = stair.r - 0.05;
  const gapDeg = 25, sp = (r, a, z) => [stair.x + r * Math.cos(a * DEG), stair.y + r * Math.sin(a * DEG), z];
  for (const g of [m('stucco', 'stair'), cap]) {
    for (let k = 0; k < n; k++) g.arcWall(stair.x, stair.y, ri, ro, a0 + k * da, a0 + (k + 1) * da, k ? stair.z0 + k * dz - 0.05 : -0.03, stair.z0 + (k + 1) * dz, 10);
    g.arcWall(stair.x, stair.y, 0, ri, 0, 360, -0.03, stair.z1 + 1.0, 30);
  }
  col.arcWall(stair.x, stair.y, 0, ri, 0, 360, -0.03, stair.z1 + 1.0, 60);
  const zs = (a) => stair.z0 + ((a - a0) / 360) * per * dz;
  for (let a = a0; a < a0 + 360 * storeys - 1e-6; a += 10) { // smooth helical walking surface along the treads
    const b = a + 10, za = zs(a), zb = zs(b), t = 0.12;
    col.quad(sp(ri, a, za), sp(ro, a, za), sp(ro, b, zb), sp(ri, b, zb)); col.quad(sp(ro, a, za - t), sp(ri, a, za - t), sp(ri, b, zb - t), sp(ro, b, zb - t)); col.quad(sp(ro, a, za - t), sp(ro, b, zb - t), sp(ro, b, zb), sp(ro, a, za));
  }
  const rr = ro - 0.03;
  for (let s = 0; s < storeys; s++) {
    const from = a0 + 360 * s + gapDeg, to = a0 + 360 * (s + 1) - gapDeg, N = 31, path = Array.from({ length: N + 1 }, (_, k) => { const a = from + ((to - from) * k) / N; return sp(rr, a, zs(a) + dz / 2); });
    for (const hh of [RAIL_H, 0.5]) steel().pipe(path.map(([x, y, z]) => [x, y, z + hh]), hh === RAIL_H ? 0.021 : 0.011);
    path.slice(0, -1).forEach(([x, y, z], k) => { const [X, Y, Zz] = path[k + 1]; col.quad([x, y, z - 0.1], [X, Y, Zz - 0.1], [X, Y, Zz + RAIL_H], [x, y, z + RAIL_H]); if (k % 2 === 0) post(x, y, z - 0.05, z + RAIL_H, 0.012); });
  }
  const guardR = stair.r + 0.03;
  for (const z of [Z.F1, Z.RF]) {
    const ring = Array.from({ length: 37 }, (_, k) => sp(guardR, a0 + gapDeg + ((360 - 2 * gapDeg) * k) / 36, z));
    for (const hh of [RAIL_H, 0.63, 0.31]) steel().pipe(ring.map(([x, y, q]) => [x, y, q + hh]), hh === RAIL_H ? 0.021 : 0.011);
    ring.forEach(([x, y], k) => { if (k % 3 === 0) post(x, y, z, z + RAIL_H, 0.014); if (k < 36) { const q = ring[k + 1]; col.quad([x, y, z], [q[0], q[1], z], [q[0], q[1], z + RAIL_H], [x, y, z + RAIL_H]); } });
  }

  // ---- roof -----------------------------------------------------------------------------------
  const k4 = 0.004, E = { x0: sky.x0 - k4, x1: sky.x1 + k4, y0: sky.y0 - k4, y1: sky.y1 + k4 }; // finishes stop 4 mm inside the upstands, never flush with their faces
  const RS = rooms.rf_solarium, zr = Z.RF, zt = zr + plan.framed.height_m;
  floor(fm(RS), [[E.x1, RS.y0], [RS.x1, RS.y0], [RS.x1, RS.y1], [E.x1, RS.y1]], zr, [stairHole]);
  floor(fm(RS), [[RS.x0, RS.y0], [E.x0, RS.y0], [E.x0, E.y1], [sky.slotX0, E.y1], [sky.slotX0, RS.y1], [RS.x0, RS.y1]], zr);
  floor(fm(rooms.rf_garden), inner, zr, [[[RS.x0, RS.y0], [E.x0, RS.y0], [E.x0, E.y0], [E.x1, E.y0], [E.x1, RS.y0], [RS.x1, RS.y0], [RS.x1, RS.y1], [E.x1, RS.y1], [E.x1, sky.slotY1], [sky.slotX0, sky.slotY1], [sky.slotX0, RS.y1], [RS.x0, RS.y1]]]);
  // parapets round the opening, run down over the slab edge
  const F = plan.framed, WC = F.window_cutout, RP = F.ramp_passage;
  const gb = (...b) => { solid('stucco', 'wall', (g) => g.box(b[0], b[1], zl, b[2], b[3], zr + PH)); lines.RF.walls.push(b); if (dry) wallBoxes.push([b[0], b[1], zr, b[2], b[3], zr + PH]); };
  gb(sky.x0 - PT, sky.y0 - PT, sky.x0, sky.y1 + PT); gb(sky.x0, sky.y0 - PT, sky.x1, sky.y0); gb(sky.x1, sky.y0 - PT, sky.x1 + PT, sky.y1); gb(sky.x0, sky.y1, F.x0, sky.y1 + PT);
  const sillZ = zr + WC.sill_m, headZ = zr + WC.head_m;
  solid('stucco', 'wall', (g) => g.extrudeY([[F.x0, zl], [RP.x0, zl], [RP.x0, sillZ], [WC.x0, sillZ], [WC.x0, headZ], [WC.x1, headZ], [WC.x1, sillZ], [RP.x1, sillZ], [RP.x1, zl], [F.x1, zl], [F.x1, zt], [F.x0, zt]], F.y0, F.y1));
  if (dry) wallBoxes.push([F.x0, F.y0, zr, F.x1, F.y1, zt]);
  lines.RF.walls.push([F.x0, F.y0, WC.x0, F.y1], [WC.x1, F.y0, F.x1, F.y1]); lines.RF.glass.push([RP.x1, (F.y0 + F.y1) / 2, WC.x1, (F.y0 + F.y1) / 2]);
  passages.push({ name: 'Exterior ramp through the framed wall', axis: 'x', at: (F.y0 + F.y1) / 2, a: RP.x0, b: RP.x1, z: ext.z((F.y0 + F.y1) / 2), head: headZ });
  // curved windbreak, with a deeper edge where it bridges the opening
  const Wb = plan.windbreak, [wx, wy] = Wb.center, wr = Wb.radius_m, wt = 0.09, aB = 360 - Math.acos((sky.x0 - wx) / wr) / DEG;
  solid('stucco', 'wall', (g) => g.arcWall(wx, wy, wr - wt, wr + wt, Wb.start_deg, Wb.end_deg, zr - FIN, zr + Wb.height_m, 4, [aB, 270]), [zr - FIN]);
  solid('stucco', 'wall', (g) => g.arcWall(wx, wy, wr - wt, wr + wt, aB, 270, zl, zr - FIN, 4), [zr - FIN]);
  lines.RF.arc = { t: wt * 2, pts: Array.from({ length: 41 }, (_, k) => { const a = (Wb.start_deg + ((Wb.end_deg - Wb.start_deg) * k) / 40) * DEG; return [wx + wr * Math.cos(a), wy + wr * Math.sin(a)]; }) };

  // ---- site -----------------------------------------------------------------------------------
  const site = plan.site, cx = (fp.x0 + fp.x1) / 2, cy = (fp.y0 + fp.y1) / 2, R = site.meadow_size_m / 2, loop = site.gravel_driveway_loop, zg = -0.012, up3 = [0, 0, 1];
  const corePoly = [[G.x0, G.y0], [C.x0, G.y0], [C.x0, C.y0], [C.x1, C.y0], [C.x1, L.y0], [L.x1, L.y0], [L.x1, L.y1], [EW.x, L.y1], ...arcPts, [G.x0, G.y1]];
  m('gravel', 'apron').poly(rectPts(fp), [[...corePoly].reverse()], ([x, y]) => [x, y, zg], up3, false);
  // the loop is clipped where it meets the footprint: outer circle at the flanks, inner circle at the north edge
  const [lx, ly] = loop.center, ri2 = loop.inner_radius_m, ro2 = loop.outer_radius_m, aOut = -Math.acos((fp.x1 - lx) / ro2) / DEG, aIn = Math.asin((fp.y1 - ly) / ri2) / DEG;
  const sweep = (r, a, b, k = 64) => Array.from({ length: k + 1 }, (_, i) => { const t = (a + ((b - a) * i) / k) * DEG; return [lx + r * Math.cos(t), ly + r * Math.sin(t)]; });
  m('gravel', 'site').poly([...sweep(ro2, aOut, 180 - aOut), [fp.x0, fp.y1], ...sweep(ri2, 180 - aIn, aIn), [fp.x1, fp.y1]], [], ([x, y]) => [x, y, zg], up3, false);
  const grass = m('grass', 'site'), GN = 12;
  for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++) { const s = (2 * R) / GN, x = cx - R + i * s, y = cy - R + j * s; grass.quad([x, y, -0.05], [x + s, y, -0.05], [x + s, y + s, -0.05], [x, y + s, -0.05]); }
  col.quad([cx - R, cy - R, -0.012], [cx + R, cy - R, -0.012], [cx + R, cy + R, -0.012], [cx - R, cy + R, -0.012]);
  if (site.perimeter_trees) { let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); const n = 84; for (let k = 0; k < n; k++) { const a = ((k + rnd() * 0.8) / n) * 2 * Math.PI, r = R - 2 - rnd() * 10; inst.trees.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), s: 0.75 + rnd() ** 1.5 * 0.85, rot: rnd() * 6.28 }); } }
  if (dry) return null;

  stitch(Object.keys(parts).sort().map((k) => parts[k])); colour(parts, paint(plan));
  const home = furnish((mat, role, group) => (parts[`${mat}|${role}${group ? `|${group}` : ''}`] ??= new Mesher()), col, plan); for (const [l, z] of [['GF', Z.GF], ['1F', Z.F1], ['RF', Z.RF]]) lines[l].things = home.outlines.filter((o) => Math.abs(o.z - z) < 1.2).map((o) => o.c);
  const names = Object.keys(parts).sort(), geometries = Object.fromEntries(names.map((k) => [k, parts[k].geometry()]));
  return {
    geometries, instances: inst, collider: col.geometry(), caps: cap.geometry(), lines, passages, things: home.things,
    unit: { box: new BoxGeometry(1, 1, 1), cylinder: new CylinderGeometry(1, 1, 1, 24, 6, true), post: new CylinderGeometry(1, 1, 1, 6, 1, true), globe: new SphereGeometry(1, 14, 10), tree: treeGeometry() },
    stats: { triangles: names.reduce((s, k) => s + parts[k].triangles, 0), vertices: names.reduce((s, k) => s + parts[k].p.length / 3, 0), colliderTriangles: col.triangles, capTriangles: cap.triangles, parts: names },
  };
}

// Gives painted walls their own finish: every triangle of white wall is asked where it lies and which way it looks.
function colour(parts, rule) {
  const from = parts['stucco|wall'], keep = new Mesher(), to = { null: keep }, at = {}; for (let t = 0; t < from.i.length; t += 3) {
    const v = [0, 1, 2].map((k) => from.i[t + k]), c = [0, 1, 2].map((k) => (from.p[3 * v[0] + k] + from.p[3 * v[1] + k] + from.p[3 * v[2] + k]) / 3), n = [0, 1, 2].map((k) => from.n[3 * v[0] + k]), mat = rule([c[0], -c[2], c[1]], [n[0], -n[2], n[1]]), g = (to[mat] ??= new Mesher()), map = (at[mat] ??= new Map());
    for (const q of v) { let i = map.get(q); if (i === undefined) { map.set(q, (i = g.p.length / 3)); g.p.push(...from.p.slice(3 * q, 3 * q + 3)); g.n.push(...from.n.slice(3 * q, 3 * q + 3)); g.uv.push(from.uv[2 * q], from.uv[2 * q + 1]); } g.i.push(i); } }
  for (const k in to) parts[`${k === 'null' ? 'stucco' : k}|wall`] = to[k];
}
