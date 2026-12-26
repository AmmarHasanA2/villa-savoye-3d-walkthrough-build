// Sun, sky and camera exposure. The sun's place in the sky and its colour are calculated; the sky gradient follows its height.
import { BackSide, Color, DirectionalLight, Mesh, NoToneMapping, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Solar position on the longest day at a given solar hour: azimuth clockwise from north and height above the horizon, degrees.
const DECL = 23.44;
export function solar(lat, hour) {
  const H = (hour - 12) * 15 * RAD, p = lat * RAD, d = DECL * RAD, el = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H)), c = (Math.sin(d) - Math.sin(el) * Math.sin(p)) / (Math.cos(el) * Math.cos(p));
  const az = Math.acos(clamp(c, -1, 1)) / RAD; return { az: hour > 12 ? 360 - az : az, el: el / RAD };
}
const hourAt = (lat, el) => 12 + Math.acos((Math.sin(el * RAD) - Math.sin(lat * RAD) * Math.sin(DECL * RAD)) / (Math.cos(lat * RAD) * Math.cos(DECL * RAD))) / RAD / 15; // evening
export const presets = (lat) => [{ id: 'morning', name: 'Morning', ...solar(lat, 7) }, { id: 'noon', name: 'High sun', ...solar(lat, 12.001) }, { id: 'golden', name: 'Golden hour', ...solar(lat, hourAt(lat, 11)) }, { id: 'blue', name: 'Blue hour', ...solar(lat, hourAt(lat, -5)) }];

// Direct sunlight after the atmosphere: Rayleigh scattering, haze and ozone along the slanted path (Kasten-Young air mass).
export function sunColour(el) {
  if (el < -0.5) return [0, 0, 0];
  const h = Math.max(el, 0.1), m = 1 / (Math.sin(h * RAD) + 0.50572 * (h + 6.07995) ** -1.6364), tau = [0.0421 + 0.099 + 0.01, 0.1 + 0.13 + 0.025, 0.249 + 0.174 + 0.001], white = [1, 1.09, 1.27]; // white: the camera is balanced for high sun
  return tau.map((t, i) => 3.8 * white[i] * Math.exp(-m * t) * smooth(-0.5, 1.2, el));
}

// Sky by sun height: overhead, at the horizon, glow round the sun. Linear light.
const KEYS = [
  [-12, [0.004, 0.008, 0.026], [0.012, 0.018, 0.045], [0.01, 0.006, 0.004]], [-5, [0.02, 0.043, 0.125], [0.12, 0.15, 0.25], [0.3, 0.13, 0.05]], [-1, [0.055, 0.095, 0.21], [0.34, 0.27, 0.27], [0.75, 0.32, 0.12]],
  [4, [0.12, 0.2, 0.37], [0.66, 0.52, 0.4], [1.2, 0.62, 0.26]], [11, [0.17, 0.29, 0.53], [0.8, 0.75, 0.66], [1.1, 0.78, 0.44]], [25, [0.2, 0.35, 0.66], [0.8, 0.87, 0.93], [0.8, 0.72, 0.58]], [65, [0.2, 0.37, 0.74], [0.76, 0.87, 0.98], [0.7, 0.68, 0.62]]];
function skyAt(el) { let k = 0; while (k < KEYS.length - 2 && KEYS[k + 1][0] < el) k++; const a = KEYS[k], b = KEYS[k + 1], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1); return [1, 2, 3].map((c) => a[c].map((v, i) => v + (b[c][i] - v) * t)); }

const SKY = `uniform vec3 S, Z, H, G, E; vec3 sky( vec3 v ){ float t = pow( 1. - max( v.y, 0. ), 3.4 ), c = max( dot( v, S ), 0. );
  return mix( Z, H, t ) + G * ( .32 * pow( c, 6. ) + .9 * pow( c, 90. ) ) * ( .3 + .7 * t ); }`;
const CALM = 0.42; // how much of the sky's colour reaches the walls: the eye discounts part of the blue in shade

export class Daylight {
  constructor(renderer, scene, plan, U) {
    this.r = renderer; this.scene = scene; this.U = U; this.dir = new Vector3(); this.centre = new Vector3(10.75, 2, -9.5);
    const u = (this.u = { S: { value: this.dir }, Z: { value: new Color() }, H: { value: new Color() }, G: { value: new Color() }, E: { value: new Color() }, disc: { value: new Color() }, haze: { value: new Color() }, F: { value: new Vector3(3, 40, 200) }, C: { value: new Vector3() }, tone: { value: new Color(1, 1, 1) }, mute: { value: 0 } });
    const vertexShader = 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1. ); gl_Position = p.xyww; }';
    this.dome = new Mesh(new SphereGeometry(1, 32, 24), new ShaderMaterial({ side: BackSide, depthWrite: false, depthTest: true, uniforms: u, vertexShader, fragmentShader: `varying vec3 d; uniform vec3 disc, tone, haze, F, C; uniform float mute; ${SKY}
      void main(){ vec3 v = normalize( d ), c = sky( v ); c += disc * smoothstep( .99985, .99996, dot( v, S ) ); c = mix( c, haze, smoothstep( .1, 0., v.y ) ); if( v.y < 0. ) c = mix( E, haze, smoothstep( F.y, F.z, F.x / max( 1e-4, -v.y ) ) ); { vec2 q = C.xz, w = v.xz; float A = dot( w, w ) + 1e-6, B = dot( q, w ), t = ( -B + sqrt( max( 0., B * B - A * ( dot( q, q ) - 4900. ) ) ) ) / A, y = C.y + v.y * t, a = atan( q.x + w.x * t, q.y + w.y * t ); // the woods behind the meadow: a ring 70 m out
        float top = 7.4 + 1.9 * abs( sin( a * 21. ) ) + 1.1 * abs( sin( a * 47. + 1. ) ) + .5 * abs( sin( a * 113. ) ); c = mix( c, mix( E * vec3( .55, .68, .5 ), haze, .1 + .012 * max( y, 0. ) ), smoothstep( top + .3, top - .3, y ) * smoothstep( -.4, .1, y ) ); } c = mix( c, tone, mute ); gl_FragColor = vec4( c, 1. );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - .5 ) / 255.; }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1.5; this.dome.name = 'sky'; scene.add(this.dome); // drawn after the building, so hidden sky costs nothing
    this.env = new Scene(); this.env.add(new Mesh(new SphereGeometry(100, 32, 24), new ShaderMaterial({ side: BackSide, uniforms: u, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: `varying vec3 d; ${SKY} void main(){ vec3 v = normalize( d ), c = mix( sky( v ), E, smoothstep( 0., -.045, v.y ) ); gl_FragColor = vec4( mix( vec3( dot( c, vec3( .2126, .7152, .0722 ) ) ), c, ${CALM} ), 1. ); }` })));
    this.pmrem = new PMREMGenerator(renderer);
    const sun = (this.sun = new DirectionalLight(0xffffff, 1)); sun.target.position.copy(this.centre); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; this.box = [plan.fp.x0 - 0.1, plan.fp.x1 + 0.1, -0.15, plan.Z.RF + plan.windbreak.height_m + 0.1, -plan.fp.y1 - 0.1, -plan.fp.y0 + 0.1]; sun.shadow.bias = -0.00025; scene.add(sun, sun.target);
  }
  // az clockwise from north, el above the horizon, degrees
  set(az, el) {
    this.az = az; this.el = el; const a = az * RAD, e = el * RAD, u = this.u; this.dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    const sun = sunColour(el), [Z, H, G] = skyAt(el), up = Math.max(0, Math.sin(e)), mean = [0, 0, 0]; let w = 0;
    // mean brightness of the upper half, weighted for a level surface
    for (let i = 0; i < 12; i++) for (let j = 0; j < 16; j++) { const y = (i + 0.5) / 12, r = Math.sqrt(1 - y * y), f = (j / 16) * 6.2832, x = r * Math.cos(f), z = r * Math.sin(f), t = (1 - y) ** 3.4, c = Math.max(0, x * this.dir.x + y * this.dir.y + z * this.dir.z), g = (0.32 * c ** 6 + 0.9 * c ** 90) * (0.3 + 0.7 * t); for (let k = 0; k < 3; k++) mean[k] += y * (Z[k] + (H[k] - Z[k]) * t + G[k] * g); w += y; }
    const lawn = [0.15, 0.165, 0.115], ground = mean.map((m, k) => lawn[k] * (m / w + (sun[k] * up) / Math.PI)), sky = mean.map((m) => m / w);
    u.Z.value.setRGB(...Z); u.H.value.setRGB(...H); u.G.value.setRGB(...G); u.E.value.setRGB(...ground); u.disc.value.setRGB(...sun.map((v) => v * 9));
    const lamp = smooth(5, -2, el); // evening lamps come on as the sun goes down
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], calm = (c) => c.map((v) => lum(c) + (v - lum(c)) * CALM), mean3 = calm(sky.map((s, k) => 0.72 * s + 0.28 * ground[k])).map((v, k) => v + 0.07 * sun[k] * Math.max(up, 0.12)); this.U.uMean.value.setRGB(...mean3); this.U.uLampA.value.setRGB(1.25, 1.09, 0.88); this.U.uLampE.value.setRGB(2.3 * lamp, 2.02 * lamp, 1.66 * lamp); this.lamp = lamp;
    const top = Math.max(...sun, 1e-6); this.sun.color.setRGB(...sun.map((v) => v / top)); this.sun.intensity = top < 1e-5 ? 0 : top; this.sun.visible = true; this.sun.position.copy(this.dir).setY(Math.max(this.dir.y, 0.02)).normalize().multiplyScalar(90).add(this.centre);
    { // the shadow picture is fitted to the house as the sun sees it; at a low sun that is a flat strip, so none of its pixels are wasted
      const back = this.sun.position.clone().sub(this.centre).normalize(), side = new Vector3(0, 1, 0).cross(back).normalize(), up3 = back.clone().cross(side), B = this.box, c = this.sun.shadow.camera, q = new Vector3(); let l = 1e9, r = -1e9, b = 1e9, t = -1e9, n = 1e9, f = -1e9;
      for (let k = 0; k < 8; k++) { q.set(B[k & 1], B[2 + ((k >> 1) & 1)], B[4 + (k >> 2)]).sub(this.sun.position); const x = q.dot(side), y = q.dot(up3), z = -q.dot(back); l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); n = Math.min(n, z); f = Math.max(f, z); }
      const m = 0.25; Object.assign(c, { left: l - m, right: r + m, bottom: b - m, top: t + m, near: Math.max(1, n - m), far: f + 80 }); c.updateProjectionMatrix(); this.sun.shadow.bias = -0.045 / (c.far - c.near); // 4.5 cm along the ray, whatever the depth range
    }
    this.level = { sky: lum(sky), sun: lum(sun) * Math.max(up, 0.22), mean: lum(mean3) };
    this.fog = new Color(); u.haze.value = this.fog; this.fog.setRGB(...H.map((h, k) => h * 0.92 + G[k] * 0.05)); this.r.shadowMap.needsUpdate = true;
  }
  // Rebuilds the light the sky casts on everything. Kept apart from set() so that dragging a slider can do it less often.
  bake() { const t = this.r.toneMapping; this.r.toneMapping = NoToneMapping; const old = this.target; this.target = this.pmrem.fromScene(this.env, 0.015, 1, 200); this.scene.environment = this.target.texture; old?.dispose(); this.r.toneMapping = t; }
  // Exposure for a place that receives light l = { V, B, A, E }: like an eye, it opens in the dark, but not all the way.
  exposure(l) { const n = this.level, L = l.V * (n.sky + (0.4 * n.sun) / Math.PI) + l.B * n.mean + 0.3 * l.A + 0.36 * l.E * this.lamp; return clamp(0.86 * Math.max(L, 1e-3) ** -0.7, 0.5, 5.5); }
}
