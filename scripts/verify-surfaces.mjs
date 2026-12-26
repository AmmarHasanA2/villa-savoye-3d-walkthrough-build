// Reads the surface pictures back from the graphics chip, as the finished page made them: seamless edges, roughness as asked,
// reflectance equal to the one the light was traced with, and the light pictures unpacked.  node scripts/verify-surfaces.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { ALBEDO, FINISH, LAYERS, TINT } from '../src/finish.js';
const { chromium } = createRequire('/')('playwright'), b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(), ROUGH = { stucco: 0.86, terrazzo: 0.35, pavers: 0.72 }; let bad = 0;
const check = (ok, m) => { if (!ok) bad++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${m}`); };
await p.goto(pathToFileURL(resolve('dist/index.html')).href); await p.waitForFunction(() => window.villa?.ms, null, { timeout: 60000 });
const out = await p.evaluate(() => { const v = villa.view, gl = v.gl, n = v.size, f = gl.createFramebuffer(), r = []; villa.hold = true; gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  for (let L = 0; L < 15; L++) { const px = {}; for (const k of 'AN') { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, v.tex[k], 0, L); px[k] = new Uint8Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px[k]); }
    let seam = 0; for (const k of 'AN') for (const d of [0, 1]) { const step = (c) => { let s = 0; const e = (c + 1) % n; for (let j = 0; j < n; j++) s += Math.abs(px[k][(d ? c * n + j : j * n + c) * 4 + 1] - px[k][(d ? e * n + j : j * n + e) * 4 + 1]); return s / n; }; let m = 0; for (let c = 0; c < n - 1; c++) m = Math.max(m, step(c)); seam = Math.max(seam, step(n - 1) / (m || 1)); }
    const lin = (q) => { q /= 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; }, c = [0, 0, 0], h = new Uint32Array(256); for (let i = 0; i < n * n; i++) { for (let q = 0; q < 3; q++) c[q] += lin(px.A[i * 4 + q]); h[px.N[i * 4 + 2]]++; } let s = 0, med = 0; while ((s += h[med]) < (n * n) / 2) med++; r.push({ seam, c: c.map((q) => q / n / n), med: med / 255 }); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { r, n, err: gl.getError() }; });
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
out.r.forEach((q, L) => { const n = FINISH.findIndex((f) => f.layer === L), k = LAYERS[L], a = lum(q.c.map((v, i) => v * TINT[4 * n + i])), t = lum(ALBEDO[FINISH[n].name]), metal = k === 'steel'; check(q.seam <= 1.05 && (metal || Math.abs(a - t) < 0.05) && (!ROUGH[k] || Math.abs(q.med - ROUGH[k]) < 0.03), `${k.padEnd(9)} reflectance ${a.toFixed(3)}${metal ? '' : ` (traced with ${t.toFixed(3)})`}, median roughness ${q.med.toFixed(2)}${ROUGH[k] ? ` (asked ${ROUGH[k]})` : ''}, edge step ${q.seam.toFixed(2)}x of the largest inside, colour ${q.c.map((v) => v.toFixed(2)).join(' ')}`); });
check(!out.err, `no graphics error, pictures ${out.n} x ${out.n}`); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0);
