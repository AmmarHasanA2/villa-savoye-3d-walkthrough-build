// Checks each baked map: seamless edges, plausible reflectance, roughness on target. No browser needed.
import { bake, RECIPES, SIZE } from '../src/materials.js';
const target = { stucco: 0.86, terrazzo: 0.35, pavers: 0.72 }; let bad = 0;
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
for (const name of Object.keys(RECIPES)) {
  const t = performance.now(), p = bake(name), ms = performance.now() - t; let worst = 0;
  // a seam shows up as an edge step larger than the steps found inside the tile
  for (const map of Object.values(p)) for (const dir of ['x', 'y']) { const step = (k) => { let s = 0; for (let j = 0; j < SIZE; j++) { const a = dir === 'x' ? j * SIZE + k : k * SIZE + j, b = dir === 'x' ? j * SIZE + ((k + 1) % SIZE) : ((k + 1) % SIZE) * SIZE + j; s += Math.abs(map[a * 4 + 1] - map[b * 4 + 1]); } return s / SIZE; }; let m = 0; for (let k = 0; k < SIZE - 1; k++) m = Math.max(m, step(k)); worst = Math.max(worst, step(SIZE - 1) / (m || 1)); }
  let L = 0; const rs = []; for (let i = 0; i < SIZE * SIZE; i++) { L += 0.2126 * lin(p.albedo[i * 4]) + 0.7152 * lin(p.albedo[i * 4 + 1]) + 0.0722 * lin(p.albedo[i * 4 + 2]); rs.push(p.rough[i * 4]); }
  rs.sort((a, b) => a - b); const med = rs[rs.length >> 1] / 255, refl = L / (SIZE * SIZE), ok = worst <= 1.05 && refl < 0.86 && refl > 0.02 && (!target[name] || Math.abs(med - target[name]) < 0.03); if (!ok) bad++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name.padEnd(9)} reflectance ${refl.toFixed(2)}, median roughness ${med.toFixed(2)}${target[name] ? ` (asked ${target[name]})` : ''}, edge step ${worst.toFixed(2)}x of the largest inside, ${ms.toFixed(0)} ms`);
}
process.exit(bad ? 1 : 0);
