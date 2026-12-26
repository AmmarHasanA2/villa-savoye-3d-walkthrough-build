// Procedural PBR surfaces. Each recipe fills three seamless 512 x 512 maps (albedo, roughness, bump) from
// deterministic noise and measured patterns, so the same build always produces the same pixels.
import { CanvasTexture, Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';

export const SIZE = 512;

// ---- periodic noise -----------------------------------------------------------------------------
const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const mod = (a, n) => ((a % n) + n) % n;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// One octave of value noise with cx by cy cells across the tile, precomputed to a full field.
function field(cx, cy, seed, out = new Float32Array(SIZE * SIZE), gain = 1) {
  const g = new Float32Array(cx * cy); for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) g[j * cx + i] = hash(i, j, seed) * 2 - 1;
  const ix = new Int32Array(SIZE), fx = new Float32Array(SIZE);
  for (let x = 0; x < SIZE; x++) { const u = (x / SIZE) * cx, i = Math.floor(u), f = u - i; ix[x] = i; fx[x] = f * f * (3 - 2 * f); }
  for (let y = 0, o = 0; y < SIZE; y++) {
    const v = (y / SIZE) * cy, j = Math.floor(v), t = v - j, fy = t * t * (3 - 2 * t), r0 = (j % cy) * cx, r1 = ((j + 1) % cy) * cx;
    for (let x = 0; x < SIZE; x++, o++) { const a = ix[x], b = (a + 1) % cx, f = fx[x]; out[o] += gain * mix(mix(g[r0 + a], g[r0 + b], f), mix(g[r1 + a], g[r1 + b], f), fy); }
  }
  return out;
}
function fbm(cx, cy, octaves, seed, falloff = 0.5) { const out = new Float32Array(SIZE * SIZE); let g = 1, sum = 0; for (let k = 0; k < octaves; k++) { field(Math.min(cx << k, SIZE), Math.min(cy << k, SIZE), seed + k * 17, out, g); sum += g; g *= falloff; } for (let i = 0; i < out.length; i++) out[i] /= sum; return out; }

// Scattered angular chips (stone in terrazzo, gravel). fn(pixel index, distance 0..1 from centre, chip id).
function chips(count, rMin, rMax, seed, fn) {
  for (let k = 0; k < count; k++) {
    const cx = hash(k, 1, seed) * SIZE, cy = hash(k, 2, seed) * SIZE, r = mix(rMin, rMax, hash(k, 3, seed) ** 2.2), a = hash(k, 4, seed) * 6.283, sq = 0.6 + 0.4 * hash(k, 5, seed), n = 5 + Math.floor(hash(k, 6, seed) * 3);
    const cuts = Array.from({ length: n }, (_, j) => { const t = a + (j / n) * 6.283 + (hash(k, 10 + j, seed) - 0.5) * 0.7; return [Math.cos(t), Math.sin(t), 0.72 + 0.28 * hash(k, 20 + j, seed)]; });
    const R = Math.ceil(r) + 1;
    for (let y = Math.floor(cy) - R; y <= cy + R; y++) for (let x = Math.floor(cx) - R; x <= cx + R; x++) {
      const dx = (x - cx) / r, dy = (y - cy) / (r * sq); let d = 0; for (const [c, s, l] of cuts) d = Math.max(d, (dx * c + dy * s) / l);
      if (d < 1) fn(mod(y, SIZE) * SIZE + mod(x, SIZE), d, k);
    }
  }
}

// ---- recipes ------------------------------------------------------------------------------------
// tile: metres covered by one repeat [u, v]. bump: relief strength. Each fn returns {c:[r,g,b] sRGB 0..1, r, h}.
const setter = () => { const c = new Float32Array(SIZE * SIZE * 3), r = new Float32Array(SIZE * SIZE), h = new Float32Array(SIZE * SIZE); return { c, r, h, set(i, R, G, B, ro, he) { c[i * 3] = R; c[i * 3 + 1] = G; c[i * 3 + 2] = B; r[i] = ro; h[i] = he; } }; };
const each = (fn) => { for (let y = 0, i = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, i++) fn(i, x, y); };
// distance in metres to the nearest joint of a regular grid with `n` cells across the tile
const joint = (p, n) => { const u = (p + 0.5) * (n / SIZE), f = u - Math.floor(u); return (Math.min(f, 1 - f) * SIZE) / n; };

export const RECIPES = {
  stucco: { tile: [2, 2], bump: 0.3, make() {
    const o = setter(), broad = fbm(3, 3, 3, 11), sweep = fbm(6, 40, 3, 12), sweep2 = fbm(40, 7, 3, 13), grain = fbm(128, 128, 3, 14);
    each((i) => { const s = mix(sweep[i], sweep2[i], smooth(-0.25, 0.25, broad[i])), v = 0.905 + broad[i] * 0.012 + s * 0.008 + grain[i] * 0.01; o.set(i, v, v * 0.992, v * 0.968, 0.86 + s * 0.04 - grain[i] * 0.03, 0.5 + s * 0.22 + grain[i] * 0.2); });
    return o; } },
  terrazzo: { tile: [1, 1], bump: 0.06, make() {
    const o = setter(), cloud = fbm(4, 4, 4, 21), fine = fbm(170, 170, 2, 22);
    each((i) => { const v = 0.80 + cloud[i] * 0.02 + fine[i] * 0.025; o.set(i, v, v * 0.985, v * 0.95, 0.36 + fine[i] * 0.04, 0.5); });
    const tones = [[0.90, 0.89, 0.86], [0.70, 0.67, 0.61], [0.56, 0.54, 0.51], [0.83, 0.78, 0.69], [0.42, 0.41, 0.40], [0.76, 0.74, 0.71]];
    chips(5200, 1.1, 5.2, 23, (i, d, k) => { const t = tones[Math.floor(hash(k, 7, 23) * 5.99)], j = (hash(k, 8, 23) - 0.5) * 0.05, e = smooth(1, 0.8, d); for (let m = 0; m < 3; m++) o.c[i * 3 + m] = mix(o.c[i * 3 + m], t[m] + j, e * 0.85); o.r[i] = 0.31 + hash(k, 9, 23) * 0.06; o.h[i] = 0.55; });
    return o; } },
  pavers: { tile: [1.2, 1.2], bump: 0.9, make() {
    const o = setter(), cloud = fbm(5, 5, 4, 31), grain = fbm(160, 160, 2, 32), pits = field(210, 210, 33);
    each((i, x, y) => { const id = Math.floor(x / 256) + 2 * Math.floor(y / 256), d = Math.min(joint(x, 2), joint(y, 2)) * (1200 / SIZE), g = smooth(2.2, 5.2, d), pit = smooth(0.72, 0.9, pits[i]); // millimetres from the joint
      const v = 0.665 + (hash(id, 3, 34) - 0.5) * 0.035 + cloud[i] * 0.035 + grain[i] * 0.03 - pit * 0.06, q = mix(0.36, v, g); o.set(i, q, q * 0.985, q * 0.955, mix(0.92, 0.72 + grain[i] * 0.05, g), g * (0.8 + grain[i] * 0.05 - pit * 0.12)); });
    return o; } },
  concrete: { tile: [2.4, 2.4], bump: 0.25, make() {
    const o = setter(), cloud = fbm(3, 3, 5, 41, 0.6), broom = fbm(5, 256, 2, 42), grain = fbm(150, 150, 2, 43);
    each((i) => { const v = 0.60 + cloud[i] * 0.05 + broom[i] * 0.022 + grain[i] * 0.02; o.set(i, v, v * 0.992, v * 0.97, 0.66 + broom[i] * 0.08 + cloud[i] * 0.05, 0.5 + broom[i] * 0.3 + grain[i] * 0.1); });
    return o; } },
  oak: { tile: [2.4, 1.2], bump: 0.3, make() { // ten boards of 120 mm, joints along u, staggered butt ends
    const o = setter(), wave = fbm(3, 10, 3, 51), fibre = fbm(6, 256, 2, 52), pore = field(48, 512, 53), P = 10;
    each((i, x, y) => {
      const b = Math.floor((y * P) / SIZE), off = hash(b, 1, 54), u = (x / SIZE + off) % 1, end = Math.min(u, 1 - u, Math.abs(u - 0.5)) * 2400, long = joint(y, P) * (1200 / SIZE), piece = b * 2 + (u < 0.5 ? 0 : 1);
      const tone = (hash(piece, 2, 54) - 0.5) * 0.11, v = (y * P) / SIZE - b, ring = Math.sin((v * (5 + 6 * hash(piece, 3, 54)) + wave[i] * 2.4 + hash(piece, 4, 54) * 9) * 3.1);
      const po = smooth(0.35, 0.9, pore[i]), g = smooth(0.5, 1.9, Math.min(long, end)), t = tone + ring * 0.022 + fibre[i] * 0.035 - po * 0.05;
      o.set(i, mix(0.30, 0.715 + t, g), mix(0.21, 0.56 + t * 0.95, g), mix(0.13, 0.385 + t * 0.8, g), mix(0.8, 0.5 + fibre[i] * 0.07 + po * 0.14 - ring * 0.025, g), g * (0.75 + fibre[i] * 0.08 - po * 0.16)); });
    return o; } },
  cobalt: { tile: [0.8, 0.8], bump: 0.55, make() { // 25 mm glazed mosaic, 2 mm grout
    const o = setter(), glaze = fbm(24, 24, 3, 61), N = 32;
    each((i, x, y) => { const tx = Math.floor((x * N) / SIZE), ty = Math.floor((y * N) / SIZE), d = Math.min(joint(x, N), joint(y, N)) * (800 / SIZE), g = smooth(0.7, 2.1, d), k = hash(tx, ty, 62), q = hash(tx, ty, 63), l = 0.82 + k * 0.36 + glaze[i] * 0.07;
      o.set(i, mix(0.62, (0.075 + q * 0.03) * l, g), mix(0.65, (0.205 + q * 0.055) * l, g), mix(0.68, 0.52 * l, g), mix(0.82, 0.16 + k * 0.08 + glaze[i] * 0.03, g), g * (0.8 + (q - 0.5) * 0.12 + 0.12 * smooth(0, 11, d))); });
    return o; } },
  ceramic: { tile: [1.2, 1.2], bump: 0.45, make() { // 150 mm white tiles, 3 mm joints
    const o = setter(), glaze = fbm(10, 10, 3, 71), N = 8;
    each((i, x, y) => { const t = hash(Math.floor((x * N) / SIZE), Math.floor((y * N) / SIZE), 72), d = Math.min(joint(x, N), joint(y, N)) * (1200 / SIZE), g = smooth(1.2, 3.4, d), v = 0.885 + (t - 0.5) * 0.025 + glaze[i] * 0.008; o.set(i, mix(0.62, v, g), mix(0.61, v * 0.995, g), mix(0.585, v * 0.978, g), mix(0.85, 0.24 + t * 0.05, g), g * 0.8); });
    return o; } },
  gravel: { tile: [1.2, 1.2], bump: 1.6, make() {
    const o = setter(), n = fbm(90, 90, 2, 81), broad = fbm(3, 3, 3, 83);
    each((i) => { const v = 0.56 + n[i] * 0.06; o.set(i, v, v * 0.965, v * 0.9, 0.95, 0.12); });
    chips(6500, 2.6, 6.8, 82, (i, d, k) => { const v = 0.70 + (hash(k, 7, 82) - 0.5) * 0.18 + broad[i] * 0.02, w = hash(k, 8, 82) * 0.04, e = smooth(1, 0.7, d), top = 0.35 + hash(k, 9, 82) * 0.25 + (1 - d) * 0.4; o.set(i, v * mix(0.72, 1, e), (v * 0.975 - w * 0.3) * mix(0.72, 1, e), (v * 0.935 - w) * mix(0.72, 1, e), 0.9, top); });
    return o; } },
  grass: { tile: [4, 4], bump: 0.9, make() {
    const o = setter(), tuft = fbm(60, 60, 3, 92), blade = fbm(256, 200, 1, 93), clump = fbm(14, 14, 3, 94);
    each((i) => { const t = tuft[i] * 0.05 + blade[i] * 0.05 + clump[i] * 0.022, dry = smooth(0, 0.5, clump[i]) * 0.02; o.set(i, 0.435 + t + dry, 0.475 + t, 0.315 + t * 0.7, 0.95, 0.5 + tuft[i] * 0.3 + blade[i] * 0.3); });
    return o; } },
  steel: { tile: [0.5, 0.12], bump: 0.03, make() { // brushed along the pipe
    const o = setter(), brush = fbm(4, 256, 2, 101), soft = fbm(4, 4, 3, 102);
    each((i) => { const v = 0.70 + brush[i] * 0.045 + soft[i] * 0.02; o.set(i, v, v * 1.0, v * 1.005, 0.36 + brush[i] * 0.09, 0.5 + brush[i] * 0.4); });
    return o; } },
};

// Runs a recipe and packs it to bytes. No DOM needed, so the maps can be checked in Node.
export function bake(name) {
  const { c, r, h } = RECIPES[name].make(), n = SIZE * SIZE, b = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const albedo = new Uint8ClampedArray(n * 4), rough = new Uint8ClampedArray(n * 4), bump = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const k = i * 4; albedo[k] = b(c[i * 3]); albedo[k + 1] = b(c[i * 3 + 1]); albedo[k + 2] = b(c[i * 3 + 2]); rough[k] = rough[k + 1] = rough[k + 2] = b(r[i]); bump[k] = bump[k + 1] = bump[k + 2] = b(h[i]); albedo[k + 3] = rough[k + 3] = bump[k + 3] = 255; }
  return { albedo, rough, bump };
}

function texture(px, size, tile, aniso, srgb) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; cv.getContext('2d').putImageData(new ImageData(px, size, size), 0, 0);
  const t = new CanvasTexture(cv); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(1 / tile[0], 1 / tile[1]); t.anisotropy = aniso; if (srgb) t.colorSpace = SRGBColorSpace; return t;
}

// Values shared by every material: light levels from the sky, and how far the study modes are blended in.
export const uniforms = () => ({ uMean: { value: new Color() }, uLampA: { value: new Color() }, uLampE: { value: new Color() }, uOpen: { value: 0 }, uClay: { value: 0 }, uIn: { value: 0 } });

// Adds the baked light. Three.js would light a cellar as brightly as a roof, because its sky light ignores walls;
// here each point gets only the share of sky it can see, plus what bounces, plus the lamps.
function lit(m, U, { clay = 0.8, fixed = false } = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uTone: { value: clay } }, fixed && { uClay: { value: 0 } });
    s.vertexShader = s.vertexShader.replace(/void main\(\)\s*\{/, `varying vec4 vLit;
      #ifdef USE_INSTANCING
      attribute vec4 litA, litB;
      #else
      attribute vec4 lit;
      #endif
      void main() {
      #ifdef USE_INSTANCING
      vLit = mix( litA, litB, clamp( position.y + .5, 0., 1. ) );
      #else
      vLit = lit;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace(/void main\(\)\s*\{/, 'varying vec4 vLit; uniform vec3 uMean, uLampA, uLampE; uniform float uOpen, uClay, uTone;\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( uTone, uTone * .992, uTone * .975 ), uClay );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, .92, uClay ); metalnessFactor *= 1. - uClay;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      { vec4 q = vLit * vLit; q.x = mix( q.x, .22 + .78 * sqrt( min( 1., q.x + q.y ) ), uOpen );
        float nv = saturate( dot( geometryNormal, geometryViewDir ) ), so = saturate( pow( nv + q.x, exp2( -16. * material.roughness - 1. ) ) - 1. + q.x );
        vec3 inner = PI * uMean * q.y * 1.2 + uLampA * q.z + uLampE * q.w;
        irradiance = mix( PI * uMean, irradiance, q.x ) * q.x + inner; // deep indoors, daylight comes from the side, not from above
        radiance = radiance * so + inner * ( .25 * ( 1. - so ) ); }`);
  };
  return m;
}

// Clear glass without the cost of a transmission pass: opacity follows the Fresnel curve, so a pane is
// almost invisible face-on and turns into a mirror of the sky at grazing angles.
function glass(U) {
  const g = new MeshStandardMaterial({ color: 0x9fb4b2, roughness: 0.04, metalness: 0, transparent: true, opacity: 1, side: DoubleSide, forceSinglePass: true, depthWrite: false });
  g.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace(/void main\(\)\s*\{/, 'uniform float uIn;\nvoid main() {').replace('#include <opaque_fragment>', `
    float gF = 0.04 + 0.96 * pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 5.0 );
    diffuseColor.a = clamp( 0.05 + gF * mix( 1., .3, uIn ), 0.0, 0.92 );
    outgoingLight = totalDiffuse * .12 + totalSpecular * mix( 1.7, .4, uIn ) * ( 1.0 - 0.5 * diffuseColor.a );
    #include <opaque_fragment>`); };
  return g;
}

function leafCard() {
  const S = 128, px = new Uint8ClampedArray(S * S * 4);
  for (let i = 0; i < S * S; i++) { px[i * 4] = 92; px[i * 4 + 1] = 108; px[i * 4 + 2] = 58; }
  for (let k = 0; k < 74; k++) { const a = hash(k, 1, 7) * 6.283, d = Math.sqrt(hash(k, 2, 7)) * 0.42, cx = (0.5 + d * Math.cos(a)) * S, cy = (0.5 + d * Math.sin(a)) * S, t = hash(k, 3, 7) * 6.283, L = 6 + hash(k, 4, 7) * 5, W = L * 0.42, v = 0.8 + hash(k, 5, 7) * 0.4;
    for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) { const u = (x * Math.cos(t) + y * Math.sin(t)) / L, w = (-x * Math.sin(t) + y * Math.cos(t)) / W; if (Math.abs(u) < 1 && Math.abs(w) < 1 - u * u) { const X = Math.round(cx + x), Y = Math.round(cy + y); if (X >= 0 && Y >= 0 && X < S && Y < S) { const i = (Y * S + X) * 4; px[i] = 92 * v; px[i + 1] = 108 * v; px[i + 2] = 58 * v; px[i + 3] = 255; } } } }
  return texture(px, S, [1, 1], 2, true);
}

// One material per surface. Yields between surfaces so the loading line can move.
export async function createMaterials(renderer, U, onProgress) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), out = {}, names = Object.keys(RECIPES), clay = { grass: 0.62, gravel: 0.7, cobalt: 0.7, oak: 0.76, concrete: 0.74 };
  for (const [k, name] of names.entries()) {
    const R = RECIPES[name], p = bake(name);
    out[name] = lit(new MeshStandardMaterial({ name, map: texture(p.albedo, SIZE, R.tile, aniso, true), roughnessMap: texture(p.rough, SIZE, R.tile, 2), bumpMap: texture(p.bump, SIZE, R.tile, 2), bumpScale: R.bump, roughness: 1, metalness: name === 'steel' ? 0.9 : 0 }), U, { clay: clay[name] });
    onProgress?.((k + 1) / names.length); await new Promise((r) => setTimeout(r));
  }
  out.frame = lit(new MeshStandardMaterial({ name: 'frame', color: 0x24272a, roughness: 0.48, metalness: 0.35, side: DoubleSide }), U, { clay: 0.5 });
  out.porcelain = lit(new MeshStandardMaterial({ name: 'porcelain', color: 0xe4e2dc, roughness: 0.18 }), U);
  out.glass = glass(U); out.glass.name = 'glass';
  out.bark = new MeshStandardMaterial({ color: new Color(0x5d5346), roughness: 0.95, name: 'bark' });
  out.leaf = new MeshStandardMaterial({ map: leafCard(), alphaTest: 0.45, side: DoubleSide, roughness: 0.9, name: 'leaf' });
  for (const m of [out.bark, out.leaf]) m.onBeforeCompile = (s) => { s.uniforms.uClay = U.uClay; s.fragmentShader = s.fragmentShader.replace(/void main\(\)\s*\{/, 'uniform float uClay;\nvoid main() {').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( .62, .615, .6 ), uClay );'); };
  out.globe = new MeshBasicMaterial({ name: 'globe', color: 0xffffff });
  // structure study: concrete frame in strong tones, everything it carries as a faint veil
  const rcc = (name, color, extra) => lit(new MeshStandardMaterial({ name, color, roughness: 0.9, ...extra }), U, { fixed: true }), veil = (opacity) => ({ transparent: true, opacity, depthWrite: false });
  out.rccColumn = rcc('rccColumn', 0xa65a48); out.rccSlab = rcc('rccSlab', 0x8d8a84, veil(0.42)); out.rccRamp = rcc('rccRamp', 0xc79a4b); out.ghost = rcc('ghost', 0xe9e6df, veil(0.1));
  for (const m of Object.values(out)) if (m !== out.glass && m !== out.ghost) m.shadowSide = DoubleSide; // both faces cast, so thin joints never leak light
  return out;
}
