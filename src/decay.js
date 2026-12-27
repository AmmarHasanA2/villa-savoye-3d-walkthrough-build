// What years without anybody do to a house, for the renderer: one picture of noise that tells where paint has come off and where dirt has run
// down, how each pane of glass is broken, and the colours that change. Nothing of this is worked out until the visitor asks for that year.
import { LAYERS, MATS } from './finish.js';

const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
// S x S, closing on itself. n: cells of the coarsest layer, k: layers, each twice as fine; g: how much weaker each is than the one before
const cloud = (S, n, k, g, seed) => { const o = new Float32Array(S * S); let a = 1, sum = 0; for (let l = 0; l < k; l++, n *= 2, a *= g) { sum += a; const L = new Float32Array(n * n); for (let i = 0; i < L.length; i++) L[i] = hash(i % n, Math.floor(i / n), seed + l) * a; const f = n / S; for (let y = 0; y < S; y++) { const w = y * f, j = Math.floor(w), b = w - j, q = b * b * (3 - 2 * b), r0 = j * n, r1 = ((j + 1) % n) * n; for (let x = 0; x < S; x++) { const u = x * f, i = Math.floor(u), i1 = (i + 1) % n, c = u - i, p = c * c * (3 - 2 * c), t = L[r0 + i] + (L[r0 + i1] - L[r0 + i]) * p, m = L[r1 + i] + (L[r1 + i1] - L[r1 + i]) * p; o[y * S + x] += t + (m - t) * q; } } } for (let i = 0; i < o.length; i++) o[i] /= sum; return o; };
// Every value from 0 to 1 equally often: then "a third of the paint is gone" needs no trying out
const even = (a) => { const B = 4096, h = new Uint32Array(B + 1); for (const v of a) h[Math.min(B - 1, Math.floor(v * B)) + 1]++; for (let i = 1; i <= B; i++) h[i] += h[i - 1]; return a.map((v) => h[Math.min(B - 1, Math.floor(v * B)) + 1] / a.length); };
// red: height of the paint over the wall, green and blue: its slope to the right and upwards, alpha: soft noise for dirt
export function weather(S) { const p = even(cloud(S, 6, 6, 0.56, 401)), d = even(cloud(S, 5, 6, 0.6, 733)), o = new Uint8Array(S * S * 4), m = S - 1; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, at = (a, b) => p[((y + b) & m) * S + ((x + a) & m)], s = (v) => Math.max(0, Math.min(255, 128 + v * 900)); o[i * 4] = p[i] * 255; o[i * 4 + 1] = s(at(1, 0) - at(-1, 0)); o[i * 4 + 2] = s(at(0, 1) - at(0, -1)); o[i * 4 + 3] = d[i] * 255; } return o; }

// Each pane by itself: how far a corner lies from the place that was hit, how large the hole is, and a number of its own. Every fifth pane is whole
export function panes([P, , I]) {
  const n = P.length / 3, up = Array.from({ length: n }, (_, k) => k), root = (a) => (up[a] === a ? a : (up[a] = root(up[a]))), out = new Float32Array(n * 4), sets = new Map(); for (let t = 0; t < I.length; t += 3) { up[root(I[t])] = root(I[t + 1]); up[root(I[t + 2])] = root(I[t + 1]); }
  for (let v = 0; v < n; v++) { const r = root(v); (sets.get(r) ?? sets.set(r, []).get(r)).push(v); }
  let c = 0; for (const l of sets.values()) { c++; const p = (v, k) => P[3 * v + k], far = (k) => { const a = l.map((v) => p(v, k)); return [Math.min(...a), Math.max(...a)]; }, [x0, x1] = far(0), [y0, y1] = far(1), [z0, z1] = far(2), L = Math.hypot(x1 - x0, z1 - z0) || 1, along = (v) => { const a = l[0]; let e = [x1 - x0, z1 - z0]; if ((p(l[1], 0) - p(a, 0)) * (p(l[1], 2) - p(a, 2)) < 0 || l.some((q) => (p(q, 0) - p(a, 0)) * (p(q, 2) - p(a, 2)) < -1e-6)) e = [x1 - x0, z0 - z1]; return ((p(v, 0) - (x0 + x1) / 2) * e[0] + (p(v, 2) - (z0 + z1) / 2) * e[1]) / L; };
    const R = hash(c, 1, 5), hu = (hash(c, 2, 5) - 0.5) * L * 0.6, hv = y0 + (y1 - y0) * (0.25 + 0.5 * hash(c, 3, 5)), small = Math.min(L, y1 - y0), r = R < 0.34 ? 0 : R < 0.7 ? small * (0.14 + 0.32 * hash(c, 4, 5)) : small * (0.62 + 0.5 * hash(c, 4, 5)); for (const v of l) out.set([along(v) - hu, p(v, 1) - hv, r, hash(c, 6, 5) * 64], v * 4); }
  return out;
}

// Plants without water, fruit left lying, cloth in the sun: colour of a finish then, over what it was
const lin = (h) => [16, 8, 0].map((s) => { const v = ((h >> s) & 255) / 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), THEN = { green: [0x4c6a35, 0x6b5330], orange: [0xd8832c, 0x33200f], bread: [0xb17a42, 0x3d3425], red: [0x7e2c25, 0x704a3c], indigo: [0x3a5470, 0x55606a], butter: [0xdca62e, 0xb38f42], grass: [0x808080, 0x8a7f62], globe: [0xffffff, 0x8a8578] };
export function faded(tint) { const t = new Float32Array(tint); for (const n in THEN) { const i = MATS.indexOf(n) * 4, [a, b] = THEN[n].map(lin); for (let c = 0; c < 3; c++) t[i + c] *= b[c] / a[c]; } return t; }

// Young trees and scrub that nobody has cut, close to the walls: x, y, size, turn. The front is left open far enough to see the house
export const wild = (fp) => { let s = 77; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), out = [], W = fp.x1 - fp.x0, D = fp.y1 - fp.y0, put = (x, y, k) => out.push([x + (rnd() - 0.5) * 0.8, y + (rnd() - 0.5) * 0.8, k * (0.88 + 0.24 * rnd()), rnd() * 6.283]);
  for (const [t, d, k] of [[0.06, 3.4, 1.0], [0.2, 2.6, 0.55], [0.36, 3.6, 0.95], [0.52, 2.4, 0.5], [0.72, 3.5, 1.05], [0.9, 2.8, 0.6]]) { put(fp.x0 - d, fp.y0 + t * D, k); put(fp.x1 + d + 0.3, fp.y0 + ((t + 0.07) % 1) * D, k * 0.95); } for (const [t, d, k] of [[0.04, 3.0, 0.9], [0.22, 3.4, 1.0], [0.4, 2.4, 0.5], [0.55, 3.7, 1.05], [0.76, 2.7, 0.6], [0.93, 3.4, 1.0]]) put(fp.x0 + t * W, fp.y0 - d, k); for (const [t, d, k] of [[-0.04, 3.2, 0.95], [0.1, 2.8, 0.42], [0.86, 3.0, 0.45], [1.04, 3.4, 1.0]]) put(fp.x0 + t * W, fp.y1 + d, k); return out; };

// High grass round the house: one tuft of eleven blades, drawn many times. Per corner: the middle of the blade there, which way is sideways, how far up, how dry
export function tufts(fp) {
  let s = 41; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), blade = [], place = [], W = fp.x1 - fp.x0, D = fp.y1 - fp.y0, put = (x, y, h) => place.push(x, -0.05, -y, h, rnd() * 6.283);
  for (let i = 0; i < 11; i++) { const a = rnd() * 6.283, l = 0.45 + 0.75 * rnd(), out = l * (0.15 + 0.45 * rnd()), c = Math.cos(a), q = Math.sin(a), x = 0.3 * (rnd() - 0.5), z = 0.3 * (rnd() - 0.5), dry = rnd() < 0.45 ? 0.7 + 0.3 * rnd() : 0.3 * rnd(), mid = [x + c * out * 0.35, l * 0.62, z + q * out * 0.35], tip = [x + c * out, l, z + q * out], v = (p, w, t) => blade.push(...p, -q * w, c * w, t, dry); const A = [[x, 0, z], 1, 0], B = [[x, 0, z], -1, 0], C = [mid, 0.75, 0.62], E = [mid, -0.75, 0.62]; for (const e of [A, B, C, B, E, C, E, [tip, 0, 1], C]) v(...e); }
  for (let i = 0; i < 900; i++) { const u = rnd() * 2 * (W + D), d = 0.2 + 6.4 * rnd() ** 1.3, h = 0.3 + 0.7 * rnd(), [x, y] = u < W ? [fp.x0 + u, fp.y0 - d] : u < 2 * W ? [fp.x0 + u - W, fp.y1 + d] : u < 2 * W + D ? [fp.x0 - d, fp.y0 + u - 2 * W] : [fp.x1 + d, fp.y0 + u - 2 * W - D]; if (y > fp.y1 && Math.abs(x - W / 2) < 1.2) continue; put(x, y, h); }
  for (let i = 0; i < 160; i++) { const e = rnd() < 0.5; put(e ? fp.x0 + 0.4 + 3 * rnd() : fp.x0 + W * rnd(), e ? fp.y0 + D * rnd() : fp.y1 - 0.3 - 1.1 * rnd(), 0.15 + 0.3 * rnd()); } // under the house, where no lawn is
  return { blade: new Float32Array(blade), place: new Float32Array(place) };
}

// ---- the shaders' part -------------------------------------------------------------------------------
const L = (n) => `${LAYERS.indexOf(n)}.`;
// vP: the place on the thing itself, so that a stain stays where it is when a door turns. col, rough, metal, n: what was there in 1931
export const RUIN = `
  highp vec3 fx = dFdx( vP ), fy = dFdy( vP ); vec3 f0n = abs( normalize( cross( fx, fy ) ) ); bool flat_ = f0n.y > .7; highp vec2 w = flat_ ? vP.xz : f0n.x > f0n.z ? vP.zy : vP.xy + vec2( .3, .9 );
  vec4 A = texture( uW, w * .47 ), B = texture( uW, w * .113 + .37 ); float run = texture( uW, vec2( w.x * 1.7 + .05 * A.r, w.y * .19 ) + .11 ).a, foot = vP.y - ( vP.y > uFloor.y - .05 ? uFloor.y : vP.y > uFloor.x - .05 ? uFloor.x : 0. ), damp = .26 * smoothstep( 1.1, 0., foot ) + .16 * smoothstep( 2.2, 2.75, foot ), dirt = .55 * A.a + .45 * B.a, rain = smoothstep( .45, .85, open ); /* a wall outside is washed by the rain: more streaks, less bare plaster */ vec2 lift = vec2( 0. ); run = flat_ ? 0. : smoothstep( .5, 1., run ) * smoothstep( .1, .7, B.r );
  if( vK.x == ${L('grass')} ) col *= mix( vec3( 1.05, .95, .8 ), vec3( .62, .6, .5 ), A.a );
  else if( flat_ && g.y > .5 ){ // dust and dirt settle on whatever faces up: thick on the floor, a grey film on furniture
#ifdef BEND
    float d = clamp( .58 + .9 * ( dirt - .4 ), .3, .95 ); col = mix( col * .6, vec3( .17, .152, .125 ) * ( .7 + .6 * A.r ), d );
#else
    float d = clamp( .5 + 1.5 * ( dirt - .42 ) + .4 * ( A.r - .5 ), .12, .97 ); col = mix( col * .7, vec3( .205, .175, .135 ) * ( .65 + .7 * A.r ), d );
#endif
    rough = mix( rough, 1., min( 1., d * 1.4 ) ); if( metal > 0. ) metal *= 1. - d; }
  else if( metal > .5 ){ float r = smoothstep( .36, .62, dirt + damp * .6 ); col = mix( col * .5, vec3( .13, .05, .022 ) * ( .55 + A.r ), r ); rough = mix( max( rough, .34 ), 1., r ); metal *= 1. - r; }
  else if( vK.x == ${L('stucco')} || vK.x == ${L('plain')} && vTint.w > .3 ){ // damp gets behind the paint and lifts it: most near the floor and under the ceiling. Old paint shows first, then the bare wall, or rust
    float h = A.r * .5 + B.r * .28 + texture( uW, w * 1.9 + .2 ).r * .22, t = .33 + damp * .9 - .16 * rain + ( vK.x == 0. ? 0. : -.05 ), old = smoothstep( t + .055, t + .045, h ), bare = smoothstep( t - .035, t - .047, h ), edge = max( 1. - abs( h - t - .05 ) * 34., 0. ) + max( 1. - abs( h - t + .041 ) * 34., 0. );
    vec3 wall = vK.x == 0. ? mix( vec3( .27, .23, .175 ), vec3( .43, .395, .33 ), A.a ) : vec3( .1, .048, .024 ) * ( .6 + .8 * A.a ); col = mix( col, col * vec3( .8, .75, .64 ) + .012, old ); col = mix( col, wall, bare ); col *= 1. - .3 * min( edge, 1. ) * ( 1. - old ); lift = ( A.gb - .502 ) * edge * 5.; rough = mix( rough, 1., max( old * .7, bare ) );
    col *= mix( vec3( 1. ), vec3( .5, .42, .31 ), clamp( run * ( .3 + .6 * A.a + .3 * rain ) + damp * B.a, 0., .8 ) ); col *= mix( vec3( .86, .82, .74 ), vec3( .6, .54, .45 ), smoothstep( .45, .95, B.a ) ); }
  else { col *= mix( vec3( .74, .68, .58 ), vec3( .3, .25, .19 ), smoothstep( .3, .8, dirt + run * .35 + damp ) ) * ( .75 + .5 * A.r ); rough = mix( rough, 1., .3 + .5 * dirt ); }
  k += vec2( 0. ); vec3 bent = lift.x * ( flat_ || f0n.x <= f0n.z ? vec3( 1., 0., 0. ) : vec3( 0., 0., 1. ) ) + lift.y * ( flat_ ? vec3( 0., 0., 1. ) : vec3( 0., 1., 0. ) );
`;
// a torn curtain: the lower edge and some holes are eaten away
export const TORN = 'if( texture( uW, vec2( vP.x + vP.z, vP.y ) * .55 ).r * .62 + texture( uW, vec2( vP.x + vP.z, vP.y ) * 1.9 + .3 ).r * .38 < .2 + .4 * smoothstep( uTear.x + .9, uTear.x, vP.y ) ) discard;';
// A pane somebody has thrown a stone at. The hole is a polygon round the place that was hit, from each of its corners a crack runs outwards. What is left is dirty,
// and dirt on glass throws light forwards: looking towards the sun the whole pane shines
export const SHARDS = `
  float num = vQ.w, hole = 0., line = 0.; highp vec2 z = vQ.xy; float len = length( z ); if( vQ.z > 0. ){ float a = atan( z.y, z.x ) + 3.14159, i = floor( a * 1.43239 ); vec2 ia = vec2( i, i < 8. ? i + 1. : 0. ), u = vec2( i, i + 1. ) * .698132 - 3.14159;
    vec2 r = vQ.z * ( .35 + 1.1 * fract( sin( ia * 78.233 + num ) * 143.76 ) ), q0 = vec2( cos( u.x ), sin( u.x ) ), q1 = vec2( cos( u.y ), sin( u.y ) ), c0 = r.x * q0, c1 = r.y * q1, e2 = c1 - c0, to = z - c0; float side = ( e2.x * to.y - e2.y * to.x ) / max( length( e2 ), 1e-4 ), px = max( fwidth( len ), 1e-4 ); if( side > 0. ) discard; line = smoothstep( .002 + px, .001, -side ) * .4; float crack = min( abs( q0.x * z.y - q0.y * z.x ), abs( q1.x * z.y - q1.y * z.x ) ); line = max( line, smoothstep( .8 * px, .0, crack - .0008 ) * min( .3, .0016 / px ) * smoothstep( vQ.z * ( 1.5 + 1.6 * fract( num * 1.7 + i * .39 ) ), vQ.z, len ) ); }
  vec4 dA = texture( uW, z * .55 + num * .13 ), dB = texture( uW, vec2( z.x * 1.3 + .06 * dA.r, z.y * .3 ) + num * .29 ); float film = clamp( .14 + .5 * dA.a * dB.a + .22 * smoothstep( .5, 1., dB.a ) * dA.r + .3 * smoothstep( .75, 1., dA.r ), 0., .75 ), fwd = max( -dot( e, uSunD ), 0. );
  vec3 lit = vec3( .5, .44, .34 ) * ( uSky * .16 + uSunC * ( .015 + .1 * fwd * fwd * fwd + .55 * pow( fwd, 24. ) ) * step( 0., -dot( e, n ) * dot( uSunD, n ) ) ); O = O * ( 1. - .6 * film ) + vec4( tone( lit ), 1. ) * film; O = mix( O, vec4( tone( uSky * .5 + uSunC * .12 ), 1. ) * .8, line );
`;
