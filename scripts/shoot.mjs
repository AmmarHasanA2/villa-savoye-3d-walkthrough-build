// Renders dist/index.html in Chromium and saves pictures.  node scripts/shoot.mjs outDir WxH[@dpr][t] name=script ...
// `script` runs in the page with `v` = window.villa; helpers: look(x,y,z, tx,ty,tz) places the eye, settle(seconds) lets animations finish. t = touch device.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire('/')('playwright'), [dir, size, ...shots] = process.argv.slice(2), [, w, h, dpr, t] = size.match(/^(\d+)x(\d+)(?:@([\d.]+))?(t)?$/); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(dpr ?? 1), hasTouch: !!t, isMobile: !!t }), p = await c.newPage(); let bad = 0;
p.on('console', (m) => { if (/error|warn/i.test(m.type()) && !/GPU stall|GL Driver|swiftshader|KHR_parallel/i.test(m.text())) { bad++; console.log('console:', m.text().slice(0, 600)); } }); let stop; const failed = new Promise((_, no) => { stop = no; }); failed.catch(() => {}); p.on('pageerror', (e) => { bad++; console.log('pageerror:', e.message); stop(e); });
await p.goto(pathToFileURL(resolve('dist/index.html')).href); await Promise.race([p.waitForFunction(() => window.villa?.ms, null, { timeout: 60000 }), failed]).catch(async (e) => { await b.close(); console.log(e.message.slice(0, 300)); process.exit(1); }); await p.waitForFunction(() => !document.getElementById('load'), null, { timeout: 20000 });
await p.evaluate(() => { const v = window.villa; v.hold = true; window.requestAnimationFrame = () => 0; // the test drives time itself
  window.settle = (s) => { for (let k = 0; k < s * 20; k++) v.step(0.05); }; window.look = (x, y, z, tx, ty, tz) => { v.walker.place(x, z - 1.63, -y); v.walker.eyeY = v.walker.pos.y + 1.63; const S = v.S, dx = tx - x, dy = ty - y; S.yaw = S.lookY = Math.atan2(-dx, dy); S.pitch = S.lookP = Math.atan2(tz - z, Math.hypot(dx, dy)); S.fresh = true; }; window.sun = (id) => { const q = v.suns.find((s) => s.id === id); v.setSun(q.az, q.el); S0(); }; window.S0 = () => { v.S.fresh = true; }; });
for (const s of shots) { const i = s.indexOf('='), name = s.slice(0, i); await p.evaluate((code) => { const v = window.villa; new Function('v', code)(v); window.settle(4); v.draw(2); v.draw(2); document.getElementById('veil').className = ''; }, s.slice(i + 1)); await p.screenshot({ path: `${dir}/${name}.png` }); }
console.log(JSON.stringify(await p.evaluate(() => ({ ...villa.info(), startMs: villa.ms, baked: villa.baked })))); await b.close(); process.exit(bad ? 1 : 0);
