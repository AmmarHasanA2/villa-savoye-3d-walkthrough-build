// Everything the graphics chip runs. Written for tile-based phone chips: few texture reads, short programs, 16-bit numbers
// wherever they are enough, no branches on settings that could be decided beforehand.
import { RUIN, SHARDS, TORN } from './decay.js';
import { FINISH, GLOW, LAYERS } from './finish.js';
const N = FINISH.length, GRASS = LAYERS.indexOf('grass');
const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n', HALF = '#version 300 es\nprecision mediump float; precision highp int; precision mediump sampler2DArray; precision mediump samplerCube;\n'; // HALF: 16-bit numbers unless marked highp; phone chips do twice as many per clock
// Film curve (ACES fit) and screen encoding. The brightest input is held at 60, so that its square still fits a 16-bit number.
// uInk: how steeply each colour falls towards black. Red falls last and blue first, so shadows turn brown; white stays where it is. uDye: the paper white.
export const ACES = `uniform float uExp; uniform vec3 uInk, uDye; vec3 tone( vec3 c ){ c = min( c * ( uExp * 1.66667 ), 60. ); c = mat3( .59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777 ) * c; c = ( c * ( c + .0245786 ) - .0000905 ) / ( c * ( .983729 * c + .432951 ) + .238081 ); c = clamp( mat3( 1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602 ) * c, 0., 1. ); return max( ( 1.055 * pow( c, uInk ) - .055 ) * uDye, 0. ); }
float grain( highp vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }`;
export const SKY = `uniform vec3 S, Z, H, G, E; vec3 sky( vec3 v ){ float t = pow( 1. - max( v.y, 0. ), 3.4 ), c = max( dot( v, S ), 0. ); return mix( Z, H, t ) + G * ( .32 * pow( c, 6. ) + .9 * pow( c, 90. ) ) * ( .3 + .7 * t ); }`;
export const FULL = HEAD + 'out vec2 q; void main(){ vec2 p = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4. - 1.; q = p; gl_Position = vec4( p, 1., 1. ); }'; // one triangle over the whole target, at the far plane

// ---- surfaces, drawn once at start ------------------------------------------------------------------
// out A: colour. out B: height in 16 bits, roughness, shade in crevices. p runs 0..1 over one repeat; every pattern closes on itself.
export const SURFACE = HEAD + `uniform int L; uniform float N; in vec2 q; layout(location=0) out vec4 A; layout(location=1) out vec4 B;
uint hu( ivec3 p ){ uint h = uint( p.x ) * 374761393u + uint( p.y ) * 668265263u + uint( p.z ) * 1274126177u; h = ( h ^ ( h >> 13 ) ) * 1274126177u; return h ^ ( h >> 16 ); }
float hs( ivec2 p, int s ){ return float( hu( ivec3( p, s ) ) & 0xffffffu ) / 16777215.; }
float vn( vec2 p, ivec2 c, int s ){ vec2 u = p * vec2( c ), f = fract( u ); ivec2 i = ivec2( floor( u ) ); f = f * f * f * ( f * ( f * 6. - 15. ) + 10. ); ivec2 a = ( i + c ) % c, b = ( i + 1 + c ) % c; return mix( mix( hs( a, s ), hs( ivec2( b.x, a.y ), s ), f.x ), mix( hs( ivec2( a.x, b.y ), s ), hs( b, s ), f.x ), f.y ) * 2. - 1.; }
float fbm( vec2 p, ivec2 c, int o, int s ){ float v = 0., g = 1., w = 0.; for( int k = 0; k < o; k++ ){ v += g * vn( p, c << k, s + k * 17 ); w += g; g *= .5; } return v / w; }
// broken stones: nearest of the angular chips scattered over a grid. x = 0 at the middle, 1 at the edge; y, z = its own numbers
vec3 chip( vec2 p, int n, int s, float lo, float hi ){ vec2 u = p * float( n ); ivec2 i = ivec2( floor( u ) ); vec3 best = vec3( 9., 0., 0. ); for( int y = -1; y <= 1; y++ ) for( int x = -1; x <= 1; x++ ){ ivec2 c = i + ivec2( x, y ), w = ( c + n ) % n; vec2 o = vec2( hs( w, s ), hs( w, s + 1 ) ), d = u - vec2( c ) - o; float r = mix( lo, hi, pow( hs( w, s + 2 ), 1.8 ) ), t = hs( w, s + 3 ) * 6.283, m = 0.; for( int k = 0; k < 6; k++ ){ float a = t + float( k ) * 1.0472 + ( hs( w, s + 10 + k ) - .5 ) * .8; m = max( m, dot( d, vec2( cos( a ), sin( a ) ) ) / ( .7 + .3 * hs( w, s + 20 + k ) ) ); } m /= r; if( m < best.x ) best = vec3( m, hs( w, s + 4 ), hs( w, s + 5 ) ); } return best; }
float joint( float x, float n ){ float f = fract( x * n ); return min( f, 1. - f ) / n; }
void one( vec2 p, out vec3 c, out float r, out float h, out float o ){ c = vec3( .8 ); r = .8; h = .5; o = 1.;
  if( L == 0 ){ float b = fbm( p, ivec2( 3 ), 4, 11 ), s = mix( fbm( p, ivec2( 5, 34 ), 4, 12 ), fbm( p, ivec2( 34, 6 ), 4, 13 ), smoothstep( -.25, .25, b ) ), g = fbm( p, ivec2( 128 ), 3, 14 ); float pit = smoothstep( .62, .85, vn( p, ivec2( 190 ), 15 ) ); c = ( .905 + b * .013 + s * .009 + g * .008 - pit * .006 ) * vec3( 1., .992, .968 ); r = .86 + s * .05 - g * .03; h = .5 + s * .2 + g * .13 - pit * .07 + b * .1; o = 1. - pit * .03; }
  else if( L == 1 ){ float k = fbm( p, ivec2( 4 ), 4, 21 ), f = fbm( p, ivec2( 170 ), 2, 22 ); c = ( .80 + k * .02 + f * .025 ) * vec3( 1., .985, .95 ); r = .37 + f * .04; for( int j = 0; j < 3; j++ ){ vec3 v = j == 0 ? chip( p, 90, 40, .18, .45 ) : j == 1 ? chip( p, 44, 80, .22, .52 ) : chip( p, 21, 120, .1, .46 ); float t = v.y * 5.99; vec3 e = t < 1. ? vec3( .90, .89, .86 ) : t < 2. ? vec3( .70, .67, .61 ) : t < 3. ? vec3( .56, .54, .51 ) : t < 4. ? vec3( .83, .78, .69 ) : t < 5. ? vec3( .44, .43, .42 ) : vec3( .76, .74, .71 ); float w = smoothstep( 1., .86, v.x ) * step( .25, v.z ); c = mix( c, e + ( v.z - .6 ) * .07 + f * .02, w * .9 ); r = mix( r, .27 + v.z * .07, w ); } h = .5; }
  else if( L == 2 ){ float k = fbm( p, ivec2( 5 ), 5, 31 ), g = fbm( p, ivec2( 160 ), 2, 32 ), d = min( joint( p.x, 2. ), joint( p.y, 2. ) ) * 1200., m = smoothstep( 1.8, 4.6, d ), t = smoothstep( .66, .9, vn( p, ivec2( 210 ), 33 ) ), id = hs( ivec2( p * 2. ), 34 ); c = mix( .36, .665 + ( id - .5 ) * .04 + k * .04 + g * .028 - t * .06, m ) * vec3( 1., .985, .955 ); r = mix( .92, .7 + g * .05 + k * .05, m ); h = m * ( .8 + g * .03 - t * .08 + .06 * smoothstep( 4., 9., d ) ); o = mix( .55, 1., smoothstep( 0., 7., d ) ); }
  else if( L == 3 ){ float k = fbm( p, ivec2( 3 ), 6, 41 ), b = fbm( p, ivec2( 5, 256 ), 2, 42 ), g = fbm( p, ivec2( 150 ), 3, 43 ), t = smoothstep( .7, .9, vn( p, ivec2( 120 ), 44 ) ); c = ( .60 + k * .055 + b * .018 + g * .02 - t * .05 ) * vec3( 1., .992, .97 ); r = .6 + b * .08 + k * .09; h = .5 + b * .16 + g * .08 - t * .2; }
  else if( L == 4 ){ float P = 10., y = p.y * P, b = floor( y ), v = y - b, u = fract( p.x + hs( ivec2( int( b ), 1 ), 54 ) ), half_ = step( .5, u ), e = min( min( u, 1. - u ), abs( u - .5 ) ) * 2400., l = min( v, 1. - v ) * 120.; ivec2 id = ivec2( int( b ), 2 + int( half_ ) ); float a = hs( id, 54 ), z = hs( id, 55 ), w = fbm( p, ivec2( 3, 20 ), 4, 51 ), f = fbm( p, ivec2( 7, 330 ), 3, 52 ), s = smoothstep( .3, .9, vn( p, ivec2( 60, 700 ), 53 ) ), n = v * ( 2.5 + 4. * z ) + w * 1.5 + a * 9., ring = abs( fract( n ) - .5 ) * 2.; ring = smoothstep( .1, .95, ring ); float g = smoothstep( .4, 1.5, min( l, e ) ), t = ( a - .5 ) * .12 - ring * .05 + f * .035 - s * .05; c = mix( vec3( .25, .17, .1 ), vec3( .73, .575, .395 ) + t * vec3( 1., .98, .85 ), g ); r = mix( .8, .42 + f * .06 + s * .16 + ring * .06, g ); h = g * ( .75 + f * .05 - s * .13 - ring * .03 ); o = mix( .6, 1., g ); }
  else if( L == 5 ){ ivec2 i = ivec2( p * 32. ); float k = fbm( p, ivec2( 24 ), 4, 61 ), d = min( joint( p.x, 32. ), joint( p.y, 32. ) ) * 800., g = smoothstep( .8, 2., d ), a = hs( i, 62 ), b = hs( i, 63 ), l = .8 + a * .4 + k * .1; c = mix( vec3( .6, .63, .66 ), vec3( .055 + b * .035, .165 + b * .06, .5 ) * l, g ); r = mix( .8, .1 + a * .08 + k * .03, g ); vec2 t = ( fract( p * 32. ) - .5 ) * ( vec2( a, b ) - .5 ); h = g * ( .75 + ( t.x + t.y ) * .22 + .16 * smoothstep( 0., 9., d ) + k * .02 ); o = mix( .65, 1., g ); }
  else if( L == 6 ){ ivec2 i = ivec2( p * 8. ); float k = fbm( p, ivec2( 10 ), 4, 71 ), a = hs( i, 72 ), d = min( joint( p.x, 8. ), joint( p.y, 8. ) ) * 1200., g = smoothstep( 1.2, 2.8, d ); vec2 t = ( fract( p * 8. ) - .5 ) * ( vec2( a, hs( i, 73 ) ) - .5 ); c = mix( vec3( .6, .59, .565 ), ( .885 + ( a - .5 ) * .03 + k * .01 ) * vec3( 1., .995, .978 ), g ); r = mix( .85, .13 + a * .04 + k * .02, g ); h = g * ( .8 + ( t.x + t.y ) * .06 + k * .02 + .08 * smoothstep( 1., 8., d ) ); o = mix( .7, 1., g ); }
  else if( L == 7 ){ float n = fbm( p, ivec2( 90 ), 2, 81 ); c = ( .44 + n * .05 ) * vec3( 1., .965, .9 ); r = .95; h = .05; o = .55; for( int j = 0; j < 3; j++ ){ vec3 v = j == 0 ? chip( p, 78, 200, .42, .62 ) : j == 1 ? chip( p, 58, 240, .42, .62 ) : chip( p, 40, 280, .22, .56 ); float e = smoothstep( 1., .8, v.x ), t = float( j ) * .12 + .2 + v.y * .2 + ( 1. - v.x * v.x ) * .4; if( v.x < 1. && t > h ){ float l = .65 + ( v.z - .5 ) * .24 + n * .03; c = l * mix( .7, 1., e ) * vec3( 1., .975 - v.y * .015, .935 - v.y * .05 ); h = t; o = mix( .6, 1., e ); r = .86; } } }
  else if( L == 8 ){ float t = fbm( p, ivec2( 60 ), 3, 92 ), k = fbm( p, ivec2( 14 ), 3, 94 ), b = 0.; for( int j = 0; j < 4; j++ ){ float a = float( j ) * .8 + .3; ivec2 m = j == 0 ? ivec2( 300, 60 ) : j == 1 ? ivec2( 60, 300 ) : j == 2 ? ivec2( 240, 110 ) : ivec2( 110, 240 ); b = max( b, vn( p, m, 95 + j ) * ( .7 + .3 * vn( p, m / 5, 99 + j ) ) ); } float v = ( b - .45 ) * .24 + t * .05 + k * .02, y = smoothstep( .05, .6, k ) * .04; c = vec3( .415 + y, .445 + y * .4, .335 ) + v * vec3( .9, 1., .7 ); r = .92; h = .3 + b * .5 + t * .15; o = clamp( .7 + b * .5, 0., 1. ); }
  else if( L == 9 ){ float b = fbm( p, ivec2( 4, 256 ), 2, 101 ), s = fbm( p, ivec2( 4 ), 3, 102 ); c = vec3( .70 + b * .045 + s * .02 ); r = .34 + b * .09 + s * .04; h = .5 + b * .1; }
  else if( L == 11 ){ vec2 w = p + vec2( fbm( p, ivec2( 6 ), 3, 111 ), fbm( p, ivec2( 6 ), 3, 112 ) ) * .004, u = w * 64.; ivec2 i = ivec2( floor( u ) ); vec2 f = fract( u ) - .5; i = ( i + 64 ) % 64; bool over = ( ( i.x + i.y ) & 1 ) == 0; float t = over ? f.x : f.y, l = over ? f.y : f.x, a = hs( ivec2( over ? i.x : i.y, over ? 1 : 2 ), 113 ), b = hs( i, 114 ), d = sqrt( max( 0., 1. - 3.2 * t * t ) ) * ( 1. - 1.3 * l * l ), k = fbm( p, ivec2( 9 ), 3, 115 ), z = fbm( p, over ? ivec2( 200, 48 ) : ivec2( 48, 200 ), 2, 116 ); c = vec3( .845 + ( d - .72 ) * .22 + ( a - .5 ) * .07 + ( b - .5 ) * .05 + k * .03 + z * .04 ); r = .95; h = .15 + d * .75 + z * .06; o = clamp( .62 + d * .5, 0., 1. ); }
  else if( L == 12 ){ vec3 v = chip( p, 60, 300, .75, 1.05 ), w = chip( p, 23, 340, .7, 1.1 ); float k = fbm( p, ivec2( 5 ), 4, 121 ), e = smoothstep( .72, 1., min( v.x, 1. ) ), m = smoothstep( .86, 1., min( w.x, 1. ) ); c = vec3( .845 + k * .05 - e * .07 - m * .05 + ( v.y - .5 ) * .03 ); r = .45 + k * .08 + e * .06; h = .7 - e * .4 - m * .3 + k * .1; o = 1. - e * .16; }
  else if( L == 13 ){ float w = fbm( p, ivec2( 2, 7 ), 4, 131 ), f = fbm( p, ivec2( 6, 260 ), 3, 132 ), s = smoothstep( .35, .9, vn( p, ivec2( 34, 420 ), 133 ) ), n = p.y * 6. + w * 1.7, g = abs( fract( n ) - .5 ) * 2.; g = smoothstep( 0., 1., g ); float g2 = abs( fract( n * 3. + w ) - .5 ) * 2.; c = ( .80 + ( g - .5 ) * .13 + ( g2 - .5 ) * .05 + f * .05 - s * .1 ) * mix( vec3( .97, .95, .92 ), vec3( 1.01, 1., .99 ), g ); r = .95 + f * .1 + s * .3; h = .6 + f * .15 - s * .4; }
  else if( L == 14 ){ float y = p.y * 12., b = floor( y ), x = p.x * 4. + .5 * mod( b, 2. ); ivec2 id = ivec2( int( mod( floor( x ), 4. ) ), int( b ) ); vec2 f = vec2( fract( x ), fract( y ) ), q = abs( f - .5 ) * vec2( .23, .075 ); float k = fbm( p, ivec2( 30 ), 4, 141 ), j = fbm( p, ivec2( 90 ), 3, 142 ), e = min( .115 - q.x, .0375 - q.y ) - .0045 + k * .0016, m = smoothstep( -.0008, .0014, e ), a = hs( id, 143 ), z = hs( id, 144 ), pit = smoothstep( .5, .8, vn( p, ivec2( 170 ), 145 ) ); vec3 br = mix( vec3( .57, .365, .285 ), vec3( .755, .535, .425 ), a ) * ( .96 + z * .1 + k * .09 + j * .05 - pit * .1 ); c = mix( vec3( .73, .70, .645 ) * ( 1. + j * .07 ), br, m ); r = .93; h = mix( .28 + j * .08, .8 + ( z - .5 ) * .16 + k * .1 - pit * .15, m ); o = mix( .72, 1., smoothstep( -.001, .006, e ) ); }
  else c = vec3( 1. ), r = 1.; }
// four looks per dot (two for the three patterns of broken stones, which are the slow ones), spread over it: what is finer than a dot is averaged instead of being hit by chance
void main(){ vec3 c = vec3( 0. ), a; float r = 0., h = 0., o = 0., x, y, z; int n = L == 1 || L == 7 || L == 12 ? 2 : 4; float w = 1. / float( n ); for( int i = 0; i < n; i++ ){ int k = n == 2 ? i + 1 : i;  one( q * .5 + .5 + ( vec2( k == 0 ? -1 : k == 1 ? 3 : k == 2 ? -3 : 1, k == 0 ? -3 : k == 1 ? -1 : k == 2 ? 1 : 3 ) ) / ( 8. * N ), a, x, y, z ); c += pow( clamp( a, 0., 1. ), vec3( 2.2 ) ) * w; r += x * w; h += clamp( y, 0., 1. ) * w; o += z * w; }
  h *= 65535.; A = vec4( c, 1. ); B = vec4( floor( h / 256. ) / 255., mod( floor( h ), 256. ) / 255., r, o ); }`;
export const RELIEF = HEAD + `uniform sampler2D T; uniform vec2 K; in vec2 q; out vec4 O; float h( ivec2 p ){ ivec2 n = textureSize( T, 0 ); vec2 v = texelFetch( T, ( p + n ) % n, 0 ).rg * 255.; return ( v.x * 256. + v.y ) / 65535.; }
void main(){ ivec2 p = ivec2( gl_FragCoord.xy ); float a = h( p + ivec2( -1, 0 ) ), b = h( p + ivec2( 1, 0 ) ), c = h( p + ivec2( 0, -1 ) ), d = h( p + ivec2( 0, 1 ) ); vec3 n = normalize( vec3( ( a - b ) * K.x, ( c - d ) * K.y, 1. ) ); O = vec4( n.xy * .5 + .5, texelFetch( T, p, 0 ).ba ); }`;

// The smaller copies used further off. Each is made from the one before with six weights along u and six along v that keep what still fits and
// remove what no longer does; a plain mean of four would leave threads half visible and at a wrong spacing (moire). uRough: the relief that gets
// lost on the way has made the surface point in many directions, so its gloss widens by just that much.
export const SHRINK = HEAD + `uniform highp sampler2DArray T; uniform int L, uFrom; uniform bool uRough; out vec4 O; float w( int i ){ return i == 0 || i == 5 ? -.0281 : i == 1 || i == 4 ? .1047 : .4234; }
void main(){ ivec2 p = ivec2( gl_FragCoord.xy ) * 2 - 2, n = textureSize( T, uFrom ).xy; vec4 c = vec4( 0. ); vec2 m = vec2( 0. ); float g = 0., v = 0.;
  for( int j = 0; j < 6; j++ ) for( int i = 0; i < 6; i++ ){ vec4 t = texelFetch( T, ivec3( ( p + ivec2( i, j ) + n ) % n, L ), uFrom ); float k = w( i ) * w( j ); c += t * k; k = max( k, 0. ) * ( 1. - t.z ) * ( 1. - t.z ); vec2 d = t.xy * 2. - 1.00392; g += k; m += k * d; v += k * dot( d, d ); } // counted by gloss: a matt joint between shiny tiles does not make the tiles dull
  if( uRough && g > 0. ){ m /= g; c.z = sqrt( sqrt( c.z * c.z * c.z * c.z + max( 0., v / g - dot( m, m ) ) ) ); } O = clamp( c, 0., 1. ); }`;

// ---- light, put together whenever the sun moves ------------------------------------------------------
// X: at half size, one picture each for daylight that bounces about, for every lamp switch, three for its colour, twelve patterns of bounced
// sunlight. C: how much of each pattern this sun position needs. LA: colour and strength of each lamp switch.
export const LAMPS = 12;
export const LIGHT = HEAD + `uniform mediump sampler2DArray X; uniform vec3 M, SU, LA[${LAMPS}]; uniform float C[12], R[12], uK; in vec2 q; out vec4 O; float t( vec2 p, int k ){ return texture( X, vec3( p, float( k ) ) ).r; }
void main(){ vec2 p = q * .5 + .5; float g = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) - .5, b = max( 0., t( p, 0 ) + g / 255. ), s = 0.; vec3 w = vec3( t( p, ${LAMPS + 1} ), t( p, ${LAMPS + 2} ), t( p, ${LAMPS + 3} ) ) * 2.5, l = vec3( 0. ); for( int k = 0; k < 12; k++ ) s += C[k] * R[k] * ( t( p, k + ${LAMPS + 4} ) * 2. - 256. / 255. ); s = max( s, 0. );
  for( int k = 0; k < ${LAMPS}; k++ ) if( LA[k].r > 0. ){ float a = max( 0., t( p, k + 1 ) + g / 255. ); l += LA[k] * a * a; }
  vec3 c = ( 3.14159 * M * b * b * 1.15 + SU * s * s ) * w + l; O = vec4( sqrt( clamp( c * uK, 0., 1. ) ) + g / 1023., 1. ); }`;
// openness, wear and firelight side by side in one picture, so that a pixel gets all three in one look
export const JOIN = HEAD + `uniform sampler2D T, X, Y; in vec2 q; out vec4 O; void main(){ vec2 p = q * .5 + .5; O = vec4( texelFetch( T, ivec2( gl_FragCoord.xy ), 0 ).r, texture( X, p ).r, texture( Y, p ).r, 1. ); }`;
// What shiny things mirror. Step 0 paints the sky all round into uSeen (a room is photographed into it instead). Step 1 blurs that for rougher
// surfaces: every look reads the smaller copy of the picture that fits its share of the directions, so sixteen looks are enough.
export const REFLECT = HEAD + `uniform float uR, uSide; uniform int F, uStep; uniform samplerCube uSeen; uniform bool uRoomy; in vec2 q; out vec4 O; ${SKY} vec3 env( vec3 v ){
  vec3 c = mix( sky( v ), E, smoothstep( 0., -.045, v.y ) ); float a = atan( v.x, v.z ), t = .115 + .028 * abs( sin( a * 21. ) ) + .016 * abs( sin( a * 47. + 1. ) ); c = mix( c, E * vec3( .5, .62, .42 ), smoothstep( t + .012, t - .012, v.y ) * smoothstep( -.02, .005, v.y ) ); return mix( vec3( dot( c, vec3( .2126, .7152, .0722 ) ) ), c, .6 ); }
vec3 look( vec3 v, float l ){ vec3 p = textureLod( uSeen, v, l ).rgb; p *= p; return uRoomy ? p * ( 1. + 3. * p * p ) : p * 4.; } // the film curve pressed the bright parts of a room together; here they are spread out again
void main(){ vec3 n = normalize( F == 0 ? vec3( 1., -q.y, -q.x ) : F == 1 ? vec3( -1., -q.y, q.x ) : F == 2 ? vec3( q.x, 1., q.y ) : F == 3 ? vec3( q.x, -1., -q.y ) : F == 4 ? vec3( q.x, -q.y, 1. ) : vec3( -q.x, -q.y, -1. ) ), c = vec3( 0. ); if( uStep == 0 ){ O = vec4( sqrt( env( n ) * .25 ), 1. ); return; } if( uR == 0. ){ O = vec4( sqrt( look( n, 0. ) * .25 ), 1. ); return; }
  vec3 t = normalize( cross( abs( n.y ) > .9 ? vec3( 1., 0., 0. ) : vec3( 0., 1., 0. ), n ) ), b = cross( n, t ); float a = uR * uR, a2 = a * a, w = 0., whole = 6. * uSide * uSide / 12.566; for( int k = 0; k < 16; k++ ){ float u = ( float( k ) + .5 ) / 16., f = float( k ) * 2.39996, z = sqrt( ( 1. - u ) / ( 1. + ( a2 - 1. ) * u ) ), s = sqrt( 1. - z * z ), e = z * z * ( a2 - 1. ) + 1.; vec3 h = t * s * cos( f ) + b * s * sin( f ) + n * z, l = 2. * dot( n, h ) * h - n; float g = dot( n, l ); if( g > 0. ){ c += look( l, max( 0., .5 * log2( whole * 12.566 * e * e / ( 16. * a2 ) ) + .6 ) ) * g; w += g; } } O = vec4( sqrt( c / max( w, 1e-3 ) * .25 ), 1. ); }`;

// from what one room mirrors to what the next one mirrors: a mixed picture of both, for level l of its smaller copies
export const FADE = HEAD + 'uniform samplerCube uSeen, uNext; uniform float uL; uniform vec2 uK; uniform int F; in vec2 q; out vec4 O; void main(){ vec3 n = F == 0 ? vec3( 1., -q.y, -q.x ) : F == 1 ? vec3( -1., -q.y, q.x ) : F == 2 ? vec3( q.x, 1., q.y ) : F == 3 ? vec3( q.x, -1., -q.y ) : F == 4 ? vec3( q.x, -q.y, 1. ) : vec3( -q.x, -q.y, -1. ), a = textureLod( uSeen, n, uL ).rgb, b = textureLod( uNext, n, uL ).rgb; O = vec4( sqrt( a * a * uK.x + b * b * uK.y ), 1. ); }';

// nearest and farthest depth in each 8 x 8 patch of the shadow picture, then widened by two patches on every side
// What lies in each patch of the shadow picture (PATCH texels wide) and uReach patches round it, just further than any half-shadow extends.
// red: the nearest thing that has an edge there (1: one unbroken surface, so no shadow can begin or end); green: the farthest thing.
// Step 0 sums up the patches, one row more than their own so that a jump between two is seen; steps 1 and 2 spread that sideways and up.
export const PATCH = 4;
export const RANGE = HEAD + `precision highp usampler2D; uniform highp sampler2D D; uniform usampler2D W; uniform int F; uniform ivec2 uReach; uniform float uTol; layout(location=0) out uvec2 O;
void main(){ ivec2 p = ivec2( gl_FragCoord.xy );
  if( F == 0 ){ p *= ${PATCH}; float o = texelFetch( D, p, 0 ).r, gx = ( texelFetch( D, p + ivec2( ${PATCH}, 0 ), 0 ).r - o ) / ${PATCH}., gy = ( texelFetch( D, p + ivec2( 0, ${PATCH} ), 0 ).r - o ) / ${PATCH}., a = 1., b = 0., e = 0.;
    for( int j = 0; j <= ${PATCH}; j++ ) for( int i = 0; i <= ${PATCH}; i++ ){ float d = texelFetch( D, min( p + ivec2( i, j ), textureSize( D, 0 ) - 1 ), 0 ).r; a = min( a, d ); b = max( b, d ); e = max( e, abs( d - o - gx * float( i ) - gy * float( j ) ) ); }
    O = uvec2( e < uTol ? 65535. : floor( a * 65535. ), ceil( b * 65535. ) ); return; }
  ivec2 s = F == 1 ? ivec2( 1, 0 ) : ivec2( 0, 1 ), top = textureSize( W, 0 ) - 1; int r = F == 1 ? uReach.x : uReach.y; O = uvec2( 65535u, 0u ); for( int i = -r; i <= r; i++ ){ uvec2 q = texelFetch( W, clamp( p + s * i, ivec2( 0 ), top ), 0 ).rg; O = uvec2( min( O.x, q.x ), max( O.y, q.y ) ); } }`;
// a still picture: many slightly shifted ones added up, then shown as their mean
// ---- the look of a film camera -----------------------------------------------------------------------
// Very bright light goes through the film, is thrown back by its base and lights the red layer a second time, from behind: a thin red edge round every
// bright thing. Here: only what is very bright, at a quarter of the size, made smaller and larger again in steps (dual filter, Bjorge 2015: few reads for a
// wide blur). The picture it is picked from is the finished one, so what the film layer added is taken out again first (uF, uM: as they were laid on): otherwise the
// edge would count as bright, switch itself off, come back in the next picture, and flicker for ever. uStep 0: pick out the brightest, 1: half the size, 2: twice the size, 3: edge and glow together
export const HALO = HALF + `uniform highp sampler2D T, U; uniform highp vec2 uPx; uniform int uStep; uniform vec4 uK, uF; uniform highp mat3 uM; in highp vec2 q; out vec4 O;
/* the glow already lying in the picture has to come out again, for each look by itself: taken out once for all four it leaves blotches */ vec3 pick( highp vec2 p ){ vec3 c = texture( T, p ).rgb; if( uF.y > 0. ){ highp vec2 k = p * 2. - 1.; highp vec3 h = uM * vec3( k, 1. ); float r = dot( k, k ) * .5; c = clamp( ( c - texture( U, h.xy / h.z * .5 + .5 ).rgb * uF.y - vec3( 1., .93, .86 ) * ( uF.w + .032 * uF.z ) ) * ( 1. + uF.x * r * r ) / ( 1. - .5 * uF.z ), 0., 1. ); } c *= c; return c * smoothstep( uK.x, uK.y, max( c.r, max( c.g, c.b ) ) ); }
vec3 large( highp sampler2D t, highp vec2 p, highp vec2 d ){ return ( texture( t, p + vec2( -2., 0. ) * d ).rgb + texture( t, p + vec2( 2., 0. ) * d ).rgb + texture( t, p + vec2( 0., 2. ) * d ).rgb + texture( t, p - vec2( 0., 2. ) * d ).rgb + 2. * ( texture( t, p + d ).rgb + texture( t, p - d ).rgb + texture( t, p + vec2( d.x, -d.y ) ).rgb + texture( t, p + vec2( -d.x, d.y ) ).rgb ) ) / 12.; }
void main(){ highp vec2 p = q * .5 + .5; vec3 c;
  if( uStep == 0 ) c = .25 * ( pick( p + uPx ) + pick( p - uPx ) + pick( p + vec2( uPx.x, -uPx.y ) ) + pick( p + vec2( -uPx.x, uPx.y ) ) );
  else if( uStep == 1 ) c = ( 4. * texture( T, p ).rgb + texture( T, p + uPx ).rgb + texture( T, p - uPx ).rgb + texture( T, p + vec2( uPx.x, -uPx.y ) ).rgb + texture( T, p + vec2( -uPx.x, uPx.y ) ).rgb ) * .125;
  else if( uStep == 2 ) c = mix( texture( U, p ).rgb, large( T, p, uPx ), uK.x );
  else { vec3 b = large( T, p, uPx ), e = max( b - texture( U, p ).rgb * 1.02, 0. ); c = vec3( 1., .2, .035 ) * ( uK.x * max( e.r, max( e.g, e.b ) ) ) + b * vec3( 1., .82, .6 ) * uK.y; }
  O = vec4( c, 1. ); }`;
export const FILM_V = HEAD + 'uniform mat3 uM; out vec2 q; out vec3 vH; void main(){ vec2 p = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4. - 1.; q = p; vH = uM * vec3( p, 1. ); gl_Position = vec4( p, 0., 1. ); }';
// Laid over the finished picture in one go. What is added: edge, glow, grain. What the picture is multiplied by (alpha): darker corners, grain again.
// The grain lies dot on dot and stays: spread over the dots by any other measure it is sharp here and soft there, which shows as stripes, and a new one for every picture flickers
export const FILM = HALF + `uniform highp sampler2D uH; uniform sampler2D uG; uniform vec4 uF; in highp vec2 q; in highp vec3 vH; out vec4 O;
void main(){ float g = texture( uG, gl_FragCoord.xy * ( 1. / 256. ) ).r, r = dot( q, q ) * .5, v = 1. / ( 1. + uF.x * r * r ); O = vec4( texture( uH, vH.xy / vH.z * .5 + .5 ).rgb * uF.y + vec3( 1., .93, .86 ) * ( uF.w + ( g - .3 ) * uF.z * .16 ), v * ( 1. - g * uF.z ) ); }`;
// Standing still makes a finer picture. What it is finer by - the mean less the plain picture of the same moment (R) - is added to every picture that comes after it (L), wherever that one
// still shows the same: so leaves that move in the wind do not take the fineness from the whole room. When the eye turns the difference is turned with it and gets thinner; then a dot
// may lie between the dots of R, so it counts as the same if it lies between the colours round there (uNear). While the eye rests, the dots to both sides have to be the same as well: something that
// passes has the colour of what is behind it here and there by chance
export const STAY = HEAD + `uniform sampler2D T, U, R, L; uniform float uT, uA, uNear; in vec2 q; in vec3 vH; out vec4 O; void main(){ vec2 p = vH.xy / vH.z * .5 + .5; vec3 l = texelFetch( L, ivec2( gl_FragCoord.xy ), 0 ).rgb; O = vec4( l, 1. ); if( any( greaterThan( abs( p - .5 ), vec2( .5 ) ) ) ) return;
  vec3 r = texture( R, p ).rgb, lo = r, hi = r; if( uNear > 0. ){ vec2 d = 1. / vec2( textureSize( R, 0 ) ); for( int k = 0; k < 4; k++ ){ vec3 c = texture( R, p + d * vec2( float( k & 1 ) * 2. - 1., float( k >> 1 ) * 2. - 1. ) ).rgb; lo = min( lo, c ); hi = max( hi, c ); } }
  vec3 m = max( lo - l, l - hi ); if( uNear == 0. ){ vec2 d = vec2( 1., .5 ) / vec2( textureSize( R, 0 ) ), a = p + d, b = p - d; vec3 u = abs( texture( R, a ).rgb - texture( L, a ).rgb ), v = abs( texture( R, b ).rgb - texture( L, b ).rgb ); m = max( m, max( u, v ) ); } float w = uA * clamp( 1.25 - 12. * max( m.r, max( m.g, m.b ) ), 0., 1. ), g = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); vec4 c = texture( T, p ); O.rgb = l + ( mix( texture( U, p ).rgb, c.rgb / max( c.a, 1. ), uT ) - r + ( g - .5 ) / 255. ) * w; }`;
export const ADD = HEAD + 'uniform sampler2D T; in vec2 q; out vec4 O; void main(){ O = vec4( texelFetch( T, ivec2( gl_FragCoord.xy ), 0 ).rgb, 1. ); }';
// uT: how far the mean has taken the place of the last picture of the walk (U)
export const MEAN = HEAD + 'uniform highp sampler2D T; uniform sampler2D U; uniform float uT; in vec2 q; out vec4 O; void main(){ vec4 c = texelFetch( T, ivec2( gl_FragCoord.xy ), 0 ); if( uT < 1. ) c = vec4( mix( texelFetch( U, ivec2( gl_FragCoord.xy ), 0 ).rgb, c.rgb / max( c.a, 1. ), uT ), 1. ); float g = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); O = vec4( c.rgb / c.a + ( g - .5 ) / 255., 1. ); }';

// ---- the house ---------------------------------------------------------------------------------------
const CUT = '\n#ifdef CUT\nuniform highp float uCut;\n#define CLIP if( vP.y > uCut ) discard;\n#else\n#define CLIP\n#endif\n';
// MOVE: for things that turn about a hinge, uM takes them from where they were modelled to where they are now
const MOVE = '\n#ifdef MOVE\nuniform mat4 uM;\n#define PLACE ( uM * vec4( aP, 1. ) ).xyz\n#define TURN mat3( uM ) *\n#elif defined( SWAY )\n' + `// SWAY: cloth on a rail in a draught. uPush: x, z which way it is pushed, y height of the rail, w one over its length. uGust: metres at the hem, ripple, how far the ripple has run
uniform vec4 uPush; uniform vec3 uGust; vec3 bend; vec3 blow( vec3 p ){ float h = clamp( ( uPush.y - p.y ) * uPush.w, 0., 1. ), f = dot( p.xz, uPush.zx ) * 2.1 + h * 3. - uGust.z, a = uGust.x + uGust.y * sin( f ), d = h * h * a, c = h * h * uGust.y * cos( f ); bend = vec3( uPush.z, 0., uPush.x ) * ( c * 2.1 ) - vec3( 0., uPush.w * ( 2. * h * a + 3. * c ), 0. ); return p + vec3( uPush.x * d, d * d * .5 * uPush.w, uPush.z * d ); }
// Cloth is two sheets, 3 mm apart, each lit from its own side. Seen almost edge-on at a fold, rounding could bring the far one in front: sunlit dots along every
// fold. From one side of the rail the sheet of the other side is never seen through the cloth, so it is put 5 cm further off, in depth only.
vec4 behind( vec4 q, vec3 p, vec2 n, mat4 VP, vec3 eye ){ if( dot( n, uPush.xz ) * dot( eye.xz - p.xz, uPush.xz ) < 0. ){ vec4 k = VP * vec4( p + normalize( p - eye ) * .05, 1. ); q.z = k.z / k.w * q.w; } return q; }` + '\n#define PLACE blow( aP )\n#define TURN\n#else\n#define PLACE aP\n#define TURN\n#endif\n';
export const DEPTH_V = HEAD + MOVE + 'invariant gl_Position; uniform mat4 VP; layout(location=0) in vec3 aP; out vec3 vP;\n#ifdef SWAY\nuniform vec3 uEye; layout(location=1) in vec4 aN;\n#endif\nvoid main(){ vec3 p = PLACE; vP = p; gl_Position = VP * vec4( p, 1. );\n#ifdef SWAY\ngl_Position = behind( gl_Position, p, aN.xz, VP, uEye );\n#endif\n}';
export const DEPTH_F = HALF + CUT + 'in highp vec3 vP;\n#if defined( RUIN ) && defined( SWAY )\nuniform sampler2D uW; uniform highp vec2 uTear; void main(){ ' + TORN + ' }\n#else\nvoid main(){ CLIP }\n#endif\n';
// High grass. All is worked out per corner: where the wind bends it to, how much sky and sun there is at that place. A blade is never drawn thinner than about a dot, or it would flicker
export const BLADE_V = HEAD + ACES + 'uniform mat4 VP, uSM, uSH[3]; uniform vec3 uEye, uSunC, uSunD, uHaze; uniform vec4 uWind; uniform vec2 uFog; uniform float uDot; uniform mediump sampler2DShadow uSh, uShB; uniform mat4 uBack; uniform int uNew; layout(location=0) in vec3 aP; layout(location=1) in vec4 aS; layout(location=2) in vec4 aI; layout(location=3) in float aR; out mediump vec3 vC; void main(){ float c = cos( aR ), s = sin( aR ), t = aS.z, ph = dot( aI.xz, vec2( .7, .9 ) ) + aR; mat2 r = mat2( c, s, -s, c ); vec3 p = aP * aI.w; p.xz = r * p.xz + uWind.zw * ( uWind.y * t * t * aI.w * ( .3 + .16 * sin( uWind.x * 2.1 + ph ) + .07 * sin( uWind.x * 5.3 + ph * 2.7 ) ) ); p += aI.xyz; float far = distance( p, uEye ); p.xz += r * aS.xy * max( .0055, far * uDot * .5 ); vec3 q = ( uSM * vec4( aI.xyz + vec3( 0., .1 + .5 * aI.w, 0. ), 1. ) ).xyz; float lit = q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? 1. : textureLod( uSh, q - vec3( 0., 0., .002 ), 0. ); if( uNew < 12 ){ vec3 b = ( uBack * vec4( q, 1. ) ).xyz; lit = mix( textureLod( uShB, b - vec3( 0., 0., .002 ), 0. ), lit, float( uNew ) / 12. ); } float f = max( dot( normalize( p - uEye ), uSunD ), 0. ); vec4 n = vec4( 0., 1., 0., 1. ); vec3 air = max( vec3( dot( n, uSH[0] * n ), dot( n, uSH[1] * n ), dot( n, uSH[2] * n ) ), 0. ), col = mix( vec3( .13, .16, .05 ), vec3( .4, .31, .14 ), aS.w ) * ( .35 + .65 * t ); vec3 l = col * .31831 * ( air + uSunC * lit * ( .45 + 1.6 * f * f * f ) ); vC = tone( mix( l, uHaze, clamp( ( far - uFog.x ) / ( uFog.y - uFog.x ), 0., 1. ) ) ); gl_Position = VP * vec4( p, 1. ); }';
export const BLADE_F = HALF + 'in vec3 vC; out vec4 O; void main(){ O = vec4( vC, 1. ); }';
// Only distances, for what the sun sees: the scrub round the empty house. A tree that stands in front of the picture is pressed flat against its near side
export const LEAFY_V = HEAD + 'uniform mat4 VP; layout(location=0) in vec3 aP; layout(location=2) in vec2 aT; layout(location=3) in vec4 aI; layout(location=4) in float aR; out mediump vec2 vT; void main(){ float c = cos( aR ), s = sin( aR ); vT = aT; gl_Position = VP * vec4( mat3( c, 0., -s, 0., 1., 0., s, 0., c ) * aP * aI.w + aI.xyz, 1. ); gl_Position.z = max( gl_Position.z, -.999 ); }';
export const LEAFY_F = HALF + 'uniform sampler2D uLeaf; in vec2 vT; void main(){ if( texture( uLeaf, vT ).a < .5 ) discard; }';
// The light changes: two light pictures, the one before (b) and the new one (a), mixed as light is, before the root. uWas: share of the one before, in units of the new one; share of the new one
const MELT = 'vec3 melt( vec3 a, vec3 b ){ return sqrt( a * a * uWas.y + b * b * uWas.x ); }';
// Per corner: everything that changes evenly across a face, so that no pixel has to work it out. aM: surface, thin part, direction
// of the pattern on the face (256 steps), mirrored or not. vK: pattern layer, metal (-1: too rough to mirror anything), thin, tone.
export const HOUSE_V = HEAD + MOVE + `invariant gl_Position; uniform mat4 VP, uSM, uSH[3]; uniform vec3 uEye, uGlow[${LAMPS}], uGlass; uniform vec4 uTint[${N}], uKind[${N}], uShade; uniform vec2 uFog; uniform mediump float uLK; uniform mediump vec3 uFire; uniform mediump sampler2D uLight, uLightB, uOpenS; uniform mediump vec2 uWas;
${MELT}
#ifdef MOVE
// Something that has been carried off gets the light that is written down for the face under it (uUnder) on its upper side, and that of the face over it (uOver) on its lower side. xy: the face before, zw: the face now;
// uOwn: share of its own light, how far it has gone over to the face now under it, over it. Nothing there: the open sky above, and what the ground throws back below
// uOwn.w: the shadow picture knows a thing that turns where it was a moment ago. So that it is not shaded by itself, it looks from a little nearer to the sun
uniform vec4 uUnder, uOver, uOwn;
vec4 stored( vec2 s, vec4 none ){ if( s.x < 0. ) return none; vec3 l = textureLod( uLight, s, 0. ).rgb; if( uWas.x > 0. ) l = melt( l, textureLod( uLightB, s, 0. ).rgb ); vec3 w = textureLod( uOpenS, s, 0. ).rgb; return vec4( sqrt( l * l + uFire * ( w.b * w.b / uLK ) ), w.r ); }
#endif
layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; layout(location=2) in uvec4 aM; layout(location=3) in vec2 aL; layout(location=4) in vec2 aT;
out vec3 vE; centroid out vec3 vS; out vec2 vT, vG; centroid out vec2 vL; centroid out mediump vec3 vN; out mediump vec3 vA, vB; centroid out mediump vec4 vI, vAir; flat out mediump vec4 vTint, vK; // centroid: at an edge, worked out inside the face and not at the middle of the dot, which may lie beside it. On a narrow fold the light there would be far too much or too little: stray dots
#ifdef CUT
out float vY;
#endif
#ifdef RUIN
out vec3 vP;
#endif
void main(){ vec3 n = TURN aN.xyz, p = PLACE, o = n, r = p; // o, r: as it hangs in the shadow picture
#ifdef SWAY
  n = normalize( n - dot( n, vec3( uPush.x, 0., uPush.z ) ) * bend ); r = aP;
#endif
  int m = int( aM.x ); vec4 kind = uKind[m]; vec2 place = aT * 96. - 32.; vE = uEye - p; vN = n; vT = place * kind.xy; vL = aL; gl_Position = VP * vec4( p, 1. );
#ifdef SWAY
  gl_Position = behind( gl_Position, p, aN.xz, VP, uEye );
#endif
#ifdef CUT
  vY = p.y;
#endif
#ifdef RUIN
  vP = aP;
#endif
  vec3 a = normalize( cross( abs( n.y ) > .9 ? vec3( 1., 0., 0. ) : vec3( 0., 1., 0. ), n ) ), b = cross( n, a ); float t = float( aM.z ) * .0245437; vA = a * cos( t ) + b * sin( t ); vB = cross( n, vA ) * ( aM.w > 0u ? -1. : 1. );
  vec4 q = vec4( n, 1. ); vAir = vec4( max( vec3( dot( q, uSH[0] * q ), dot( q, uSH[1] * q ), dot( q, uSH[2] * q ) ), 0. ), clamp( ( length( vE ) - uFog.x ) / ( uFog.y - uFog.x ), 0., 1. ) );
  vTint = uTint[m]; vK = vec4( floor( kind.z ), kind.w, 0., fract( kind.z ) / .9 );
  if( m == ${GLOW[0]} || m == ${GLOW[1]} ){ int k = int( place.x + .5 ); vAir.rgb = uGlow[k] * place.y + ( m == ${GLOW[0]} ? uGlass : vec3( .01 ) ); vK.x = 99.; } // lamps and embers: place.x is the switch they belong to, place.y how bright they are
  vI = vec4( 0. ); if( aM.y > 0u ){ vec2 s = vec2( textureSize( uLight, 0 ) ); vec3 l = texelFetch( uLight, ivec2( aL * s ), 0 ).rgb, w = texelFetch( uOpenS, ivec2( aL * s ), 0 ).rgb; if( uWas.x > 0. ) l = melt( l, texelFetch( uLightB, ivec2( aL * s ), 0 ).rgb ); vI = vec4( sqrt( l * l + uFire * ( w.b * w.b / uLK ) ), w.r ); vK.z = 1.; }
#ifdef MOVE
  if( uOwn.x < 1. ){ vec4 own = vK.z > 0. ? vI : stored( aL, vec4( 0. ) ), sky = vec4( sqrt( .12 * vAir.rgb / uLK ), 1. ), up = mix( stored( uUnder.xy, sky ), stored( uUnder.zw, sky ), uOwn.y ), ground = vec4( up.rgb * .6 + sky.rgb * up.a * .5, 0. ), down = mix( stored( uOver.xy, ground ), stored( uOver.zw, ground ), uOwn.z ); vI = mix( mix( down, up, n.y * .5 + .5 ), own, uOwn.x ); vK.z = 1.; }
#endif
  // place in the shadow picture, and how much its depth changes per metre along this face
  vS = ( uSM * vec4( r + o * .02, 1. ) ).xyz; vS.z -= uShade.w;
#ifdef MOVE
  vS.z -= uOwn.w;
#endif
  vec3 k = mat3( uSM ) * o; vG = k.xy / ( uShade.xy * min( k.z * uShade.z, -.08 ) * -uShade.z ); }`;
export const HOUSE_F = HALF + `precision highp sampler2DShadow;
#ifdef CUT
uniform highp float uCut; in highp float vY;
#define CLIP if( vY > uCut ) discard;
#else
#define CLIP
#endif
` + ACES + `
uniform vec3 uSunC, uSunD, uSky, uHaze, uLean, uFire; uniform vec4 uFlat; uniform highp float uSoft; uniform float uLK, uOpen, uClay, uPhase; uniform int uTaps; uniform float uShare; uniform highp usampler2D uRange, uRangeB; uniform highp vec4 uShade; uniform highp vec4 uSlip; uniform highp mat4 uBack; uniform highp sampler2DShadow uShB; uniform int uNew;
uniform sampler2D uLight, uLightB, uOpenS; uniform vec2 uWas; uniform sampler2DArray uA, uN; uniform sampler2DShadow uSh; uniform samplerCube uEnv, uRoom; uniform float uRoomA;
${MELT}
in highp vec3 vE; centroid in highp vec3 vS; in highp vec2 vT, vG; centroid in highp vec2 vL; centroid in vec3 vN; in vec3 vA, vB; centroid in vec4 vI, vAir; flat in vec4 vTint, vK; out vec4 O;
#ifdef RUIN
in highp vec3 vP; uniform sampler2D uW; uniform highp vec2 uFloor, uTear;
#endif
// Share of the sun's disc in view. uRange tells whether a shadow can begin or end near this place at all: if everything there is nearer the
// sun it is dark, if there is no edge one look settles it. Only at an edge is the disc (0.53 degrees wide) sampled; the further off the
// thing that casts the shadow, the wider its blur. uSoft: two dots of the shadow picture, so that its steps never show. While walking every pixel
// looks at the same places: turning them at random would hide few looks behind grain, and grain crawls. The looks follow the slope
// of the surface, so it never shades itself. uSlip: the sun has moved on a little since the shadow picture was taken. Then the edge has moved too, by as much as
// the thing that casts it is far off: looking that much to the side keeps every shadow gliding instead of jumping from one shadow picture to the next.
// The dots of a new shadow picture fall elsewhere, so small shadows come out a little different in it. Therefore the looks go over to it one after the other: uNew of them
// use the new picture, the rest still the one before (uShB, reached by uBack). Both are asked whether an edge can be near (uRange, uRangeB): with the new one alone, a place that an
// open door had kept dark and that now lies far from any edge was lit from one picture to the next, in squares, while everything round it was still changing slowly.
float sun( float turned ){ highp vec3 s = vS; if( max( abs( s.x - .5 ), abs( s.y - .5 ) ) > .5 ) return 1.;
  highp float e = ( abs( vG.x ) + abs( vG.y ) ) * .055; highp vec2 mm = vec2( texelFetch( uRange, ivec2( s.xy * vec2( textureSize( uRange, 0 ) ) ), 0 ).rg ) * ( 1. / 65535. ), mb = mm; float now = s.z - e > mm.y ? 0. : s.z + e < mm.x || mm.x > .99999 ? texture( uSh, s ) : -1., was = now; highp vec3 b = s;
  if( uNew < 12 ){ b = ( uBack * vec4( s, 1. ) ).xyz; mb = vec2( texelFetch( uRangeB, ivec2( clamp( b.xy, 0., .9999 ) * vec2( textureSize( uRangeB, 0 ) ) ), 0 ).rg ) * ( 1. / 65535. ); was = b.z - e > mb.y ? 0. : b.z + e < mb.x || mb.x > .99999 ? texture( uShB, b ) : -1.; }
  if( min( now, was ) >= 0. ) return uNew < 12 ? mix( was, now, float( uNew ) * ( 1. / 12. ) ) : now;
  float a = turned * 6.2832, v = 0., w = clamp( ( s.z - mm.x ) * uShade.z * .00465, uSoft, .055 ); vec2 d = vec2( cos( a ), sin( a ) ); highp vec2 g = clamp( uSlip.xy * ( s.z - mm.x ), -.05, .05 ); const mat2 turn = mat2( -.73737, .67549, -.67549, -.73737 ); // spread evenly over the disc: each turned 137.5 degrees from the last
  if( uNew < 12 ){ highp vec2 h = clamp( uSlip.zw * ( b.z - mb.x ), -.05, .05 ); float x = clamp( ( b.z - mb.x ) * uShade.z * .00465, uSoft, .055 );
    for( int i = 0; i < 12; i++ ){ highp vec2 o = d * sqrt( ( float( i ) + .5 ) * ( 1. / 12. ) ); d = turn * d; if( ( i * 5 ) % 12 < uNew ){ o = o * w + g; v += texture( uSh, vec3( s.xy + o * uShade.xy, s.z + dot( o, vG ) ) ); } else { o = o * x + h; v += texture( uShB, vec3( b.xy + o * uShade.xy, b.z + dot( o, vG ) ) ); } }
    return v * ( 1. / 12. ); }
  d *= w; for( int i = 0; i < uTaps; i++ ){ highp vec2 o = d * sqrt( ( float( i ) + .5 ) * uShare ) + g; d = turn * d; v += texture( uSh, vec3( s.xy + o * uShade.xy, s.z + dot( o, vG ) ) ); }
  return v * uShare; }
void main(){ CLIP vec3 c;
#if defined( RUIN ) && defined( SWAY )
  ${TORN}
#endif
  if( vK.x > 50. ){ c = vAir.rgb;
#ifdef CUT
    c = mix( c, vec3( .62 ), uClay * .5 );
#endif
    O = vec4( tone( c ), 1. ); return; }
  // sunlight first, while nothing else has to be kept in mind: that halves the working memory and lets twice as many pixels run at once
  float noise = grain( gl_FragCoord.xy ), s = 0.; vec4 l = vI; float wear = 1., fire = 0.; if( vK.z == 0. ){ vec3 o = texture( uOpenS, vL ).rgb; l = vec4( texture( uLight, vL ).rgb, o.r ); if( uWas.x > 0. ) l.rgb = melt( l.rgb, texture( uLightB, vL ).rgb ); wear = o.g; fire = o.b * o.b; } float open = l.a * l.a;
#ifdef CUT
  bool sunny = open > .0015 || uOpen > 0. || vK.z > 0.; open = mix( open, .3 + .7 * l.a, uOpen );
#elif defined( MOVE )
  const bool sunny = true; // a door was lit in one place and may stand in another
#else
  bool sunny = open > .0015 || vK.z > 0.;
#endif
  if( sunny && uSunC.r > 0. && dot( vN, uSunD ) > 0. ) s = sun( uPhase < 0. ? .17 : fract( noise + uPhase ) );
  vec3 g = normalize( vN ); highp vec3 at = vec3( vT, vK.x ); float far = vK.y < 0. ? .4 : 0.; vec4 t = texture( uA, at, far ), u = texture( uN, at, far ); vec3 col = t.rgb * vTint.rgb * wear; float rough = u.z * vTint.w, metal = vK.y, cave = u.w; vec2 k = u.xy * 2. - 1.00392;
  vec3 through = vec3( 0. ); if( vK.x == ${GRASS}. ){ col *= .55 + 3. * texture( uA, vec3( vT * .0713 + .3, vK.x ) ).g; // broad drifts, so the lawn does not repeat
    highp vec3 E = vE; float f = max( -dot( E, uSunD ) * inversesqrt( dot( E, E ) ), 0. ); through = col * vec3( .62, .58, .2 ) * ( f * f ); } // looking towards the sun: light that comes through the blades, yellower than what they throw back
#ifdef CUT
  k *= 1. - uClay; col = mix( col, vec3( 1., .992, .975 ) * vK.w, uClay ); rough = mix( rough, .92, uClay ); if( metal > 0. ) metal *= 1. - uClay; cave = mix( cave, 1., uClay ); if( uFlat.a > 0. ){ col = uFlat.rgb; metal = -1.; k = vec2( 0. ); cave = 1.; }
#endif
#ifdef RUIN
${RUIN}  vec3 n = normalize( g + vA * k.x + vB * k.y + bent );
#else
  vec3 n = normalize( g + vA * k.x + vB * k.y );
#endif
  vec3 inner = l.rgb * l.rgb * uLK + uFire * fire; float nl = max( dot( n, uSunD ), 0. ); s *= nl;
  vec3 air = vAir.rgb * ( 1. + dot( n - g, uLean ) ), irr = ( mix( uSky, air, open ) * open + inner ) * cave; // open sky and what bounces about, worked out beforehand
  if( metal < 0. ) c = ( irr + uSunC * s ) * ( col * .31831 + .011 ) + uSunC * s * through; // render, gravel, grass: too rough to mirror anything, a faint sheen is all
  else { highp vec3 E = vE; vec3 e = E * inversesqrt( dot( E, E ) ), f0 = mix( vec3( .04 ), col, metal ), dif = col * ( ( 1. - metal ) * .31831 ); float nv = max( dot( n, e ), .002 ); 
#ifdef BEND
    vec3 dx = dFdx( vN ), dy = dFdy( vN ); rough = sqrt( rough * rough * rough * rough + min( .1 * ( dot( dx, dx ) + dot( dy, dy ) ), .07 ) ); rough = sqrt( rough ); // a thin round bar turns through many directions within one dot: what it mirrors there is their mean. Only furniture has such bars, and this doubles the working memory, so only furniture is drawn with it
#endif
    rough = max( rough, .06 );
    // indoors the colour comes from what is mirrored, the brightness from the light that arrives here
    vec3 m = reflect( -e, n ), w = textureLod( uEnv, m, rough * 5. ).rgb, i = textureLod( uRoom, m, rough * 5. ).rgb; w = w * w * ( 4. * open ) + i * i * ( uRoomA * ( 1. - open ) * dot( inner, vec3( .2126, .7152, .0722 ) ) ); vec4 x = rough * vec4( -1., -.0275, -.572, .022 ) + vec4( 1., .0425, 1.04, -.04 ); float y = min( x.x * x.x, exp2( -9.28 * nv ) ) * x.x + x.y; c = irr * dif + w * ( f0 * ( x.z - 1.04 * y ) + x.w + 1.04 * y ) * cave;
    if( s > 0. ){ vec3 h = normalize( e + uSunD ), q = cross( n, h ); float r2 = rough * rough, a = dot( n, h ) * r2, d = r2 / ( dot( q, q ) + a * a ), p = 1. - max( dot( e, h ), 0. ), p2 = p * p; c += uSunC * s * ( dif + ( f0 + ( 1. - f0 ) * ( p2 * p2 * p ) ) * min( min( d, 100. ) * d * .159155 / mix( 2. * nl * nv, nl + nv, r2 ), 40. ) ); } } // the cross product keeps the glint exact in 16 bits
  O = vec4( tone( mix( c, uHaze, vAir.a ) ) + ( noise - .5 ) * ( 1. / 255. ), 1. );
#ifdef CUT
  if( uFlat.a > 0. ) O.a = uFlat.a;
#endif
}`;

// height of the first thing under the open sky at x, z: what lies lower stays dry
const TOP = 'uniform highp sampler2D uTop; float top( vec2 p ){ ivec2 c = ivec2( floor( vec2( p.x, -p.y ) * 4. + 1. ) ); return any( lessThan( c, ivec2( 0 ) ) ) || c.x > 87 || c.y > 77 ? 0. : texelFetch( uTop, c, 0 ).r * 10.2; }';
export const GLASS_V = HEAD + 'uniform mat4 VP; layout(location=0) in vec3 aP; layout(location=1) in vec4 aN; out vec3 vP, vN;\n#ifdef RUIN\nlayout(location=2) in vec4 aQ; out vec4 vQ;\n#endif\n#ifdef WET\nout float vWet; ' + TOP + '\n#endif\nvoid main(){ vP = aP; vN = aN.xyz; gl_Position = VP * vec4( aP, 1. );\n#ifdef RUIN\n  vQ = aQ;\n#endif\n#ifdef WET\n  vec2 s = normalize( aN.xz + 1e-6 ) * .4; vWet = min( top( aP.xz + s ), top( aP.xz - s ) ) < aP.y - .05 ? 1. : 0.;\n#endif\n}';
// WET: rain on a pane. Each bead is a small lens that shows the view upside down, dark on top and bright below. Some run down and leave a trail.
export const GLASS_F = HALF + CUT + ACES + `
#ifdef WET
uniform highp float uT; uniform float uRain; in float vWet; vec3 hash( highp vec2 p ){ highp uvec2 u = uvec2( ivec2( p ) + 4096 ); highp uint h = u.x * 374761393u + u.y * 668265263u; h = ( h ^ ( h >> 13u ) ) * 1274126177u; h ^= h >> 16u; return vec3( h & 1023u, ( h >> 10u ) & 1023u, ( h >> 20u ) & 1023u ) / 1023.; }
vec3 bead( highp vec2 p, float few ){ highp vec2 i = floor( p ); vec3 r = hash( i ); vec2 d = ( vec2( p - i ) - .5 - ( r.xy - .5 ) * .5 ) / ( .1 + .27 * r.z * r.z ); return vec3( d, step( few, fract( r.x * 7. + r.y ) ) * smoothstep( 1., .75, dot( d, d ) ) ); }
vec3 drops( highp vec2 p ){ vec3 a = bead( p * 34., .45 ), b = bead( p * 13. + 7., .72 ); highp float c = floor( p.x * 11. ); vec3 r = hash( vec2( c, 5. ) ); highp float s = fract( r.x - uT * ( .05 + .1 * r.y ) ) * 2.4 + 3.9, x = fract( p.x * 11. ) - .5 - .22 * sin( p.y * 9. + r.z * 6. ) * sin( p.y * 23. ), y = p.y - s; vec2 d = vec2( x / .13, y / ( y > 0. ? .022 : .012 ) ); vec3 run = vec3( d, step( .35, r.z ) * smoothstep( 1., .7, dot( d, d ) ) ); return run.z > 0. ? run : b.z > 0. ? b : a; }
#endif
uniform highp vec3 uEye; uniform vec3 uSunC, uSunD; uniform float uIn, uClay, uRoomB; uniform samplerCube uEnv, uRoom; in highp vec3 vP; in vec3 vN; out vec4 O;
#ifdef RUIN
in highp vec4 vQ; uniform sampler2D uW; uniform vec3 uSky;
#endif
void main(){ CLIP highp vec3 E = uEye - vP; vec3 e = E * inversesqrt( dot( E, E ) ), n = normalize( vN ); float c = dot( e, n ); if( c < 0. ){ n = -n; c = -c; } float f = .04 + .96 * pow( 1. - c, 5. ); f = 2. * f / ( 1. + f ); vec3 r = reflect( -e, n ), w = textureLod( uEnv, r, 0. ).rgb; w *= w * 4.; w = mix( vec3( .8 ), w, 1. - uClay * .6 ); if( uIn > 0. ){ vec3 i = textureLod( uRoom, r, 0. ).rgb; w = mix( w, i * i * uRoomB, uIn ); } vec3 h = cross( n, normalize( e + uSunD ) ); w += uSunC * ( 30. * exp2( -2164. * min( dot( h, h ), .01 ) ) ); O = vec4( tone( w ) * f, f * .92 + .035 );
#ifdef RUIN
${SHARDS}#endif
#ifdef WET
  highp float far = dot( E, E ); float near = smoothstep( 90., 9., far ) * uRain * smoothstep( .3, .8, vWet ); if( near > 0. ){ vec3 s = vec3( -n.z, 0., n.x ), d = drops( vec2( dot( vP.xz, s.xz ), vP.y ) ); d.z *= near; vec3 i = textureLod( uEnv, normalize( -e - s * d.x - vec3( 0., d.y * 1.1, 0. ) ), 1. ).rgb; O = mix( O, vec4( tone( i * i * 3.4 ), 1. ), d.z * .8 ); }
#endif
}`; // light mirrored by both faces of the pane, over what is seen through it

// flames, running water and steam: an upright card turned to the eye, its picture worked out from drifting noise. uKind 0: fire, 1: water, 2: steam
export const FLAME_V = HEAD + 'uniform mat4 VP; uniform vec3 uAt, uSide; uniform vec2 uSize; out vec2 q; void main(){ vec2 c = vec2( gl_VertexID & 1, gl_VertexID >> 1 ); q = vec2( c.x * 2. - 1., c.y ); gl_Position = VP * vec4( uAt + uSide * q.x * uSize.x + vec3( 0., c.y * uSize.y, 0. ), 1. ); }';
export const FLAME_F = HEAD + ACES + `uniform float uT, uK; uniform int uKind; in vec2 q; out vec4 O; float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); } float n( vec2 p ){ vec2 i = floor( p ), f = p - i; f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1., 0. ) ), f.x ), mix( h( i + vec2( 0., 1. ) ), h( i + 1. ), f.x ), f.y ); }
void main(){ if( uKind == 1 ){ float w = .34 + .1 * n( vec2( 3., q.y * 7. + uT * 9. ) ), a = smoothstep( w, w * .55, abs( q.x ) ), g = n( vec2( q.x * 5., q.y * 5. + uT * 14. ) ); float foam = smoothstep( .16, 0., q.y ) * smoothstep( 1., .2, abs( q.x ) ) * ( .5 + .5 * n( vec2( q.x * 9., uT * 17. ) ) ); a = max( a * ( .22 + .3 * g ), foam * .6 ) * uK; O = vec4( tone( vec3( .55, .6, .62 ) ) * a, a * .8 ); return; }
  if( uKind == 2 ){ float y = q.y, x = q.x + ( n( vec2( y * 1.7 - uT * .55, 3.7 ) ) - .5 ) * 1.3 * y + ( n( vec2( y * 4.1 - uT * 1.1, 9.2 ) ) - .5 ) * .5 * y, w = .16 + .62 * y, d = n( vec2( x * 1.8 + 2., y * 2.4 - uT * .8 ) ) * .6 + n( vec2( x * 4.6, y * 5.2 - uT * 1.5 ) ) * .4; d = smoothstep( .16, .68, d ) * smoothstep( w, w * .1, abs( x ) ) * smoothstep( 0., .06, y ) * smoothstep( 1., .25, y ) * uK; O = vec4( vec3( .84, .85, .86 ) * d, d ) * .8; return; }
  float y = q.y, f = 0., a = 0.; for( int k = 0; k < 4; k++ ){ float i = float( k ), c = ( i - 1.5 ) * .42 + .1 * sin( uT * 1.7 + i * 2. ), top = ( .5 + .45 * n( vec2( i * 7.3, uT * 1.9 ) ) ) * uK, sway = ( n( vec2( i * 3.1 + q.x * 1.2, y * 2.6 - uT * 2.8 ) ) - .5 ) * .75 * y, t = clamp( y / top, 0., 1. ), wide = .34 * ( .35 + sin( 2.2 * t + .55 ) * .75 ) * ( 1. - t * t ), d = abs( q.x - c + sway ) / max( wide, .001 ); float b = smoothstep( 1., .1, d ) * smoothstep( 1., .75, t ); f += b * ( 1.15 - t * .75 ); a = max( a, b ); }
  f *= .75 + .5 * n( vec2( q.x * 4., y * 6. - uT * 4.5 ) ); vec3 c = mix( vec3( 1.5, .22, .015 ), vec3( 3.4, 1.55, .3 ), clamp( f * 1.1 - .45, 0., 1. ) ) * a * ( 2.2 / max( uExp, 1. ) ); O = vec4( tone( c ) * min( a * 1.3, 1. ), a * .2 ); }`;

// Rain. No list of drops: each works out from its number and the clock where it is, inside a box that goes along with the visitor but stays fixed
// to the house. uTop is the height of the first thing under the open sky, every 25 cm; there the drop ends. uWhat 0: falling, 1: splashing, 2: the leak, 3: its splash.
// The same way: 4: dust, which shows only where the sun falls into a room, so each speck looks itself up in the shadow picture; 5: single leaves carried along by a gust.
export const RAIN_V = HEAD + `uniform mat4 VP; uniform vec3 uEye, uSide; uniform vec4 uDrip; uniform float uT, uDot; uniform int uWhat; uniform mat4 uSM; uniform vec3 uSunD; uniform highp sampler2DShadow uSh; out vec2 q; out float vA; flat out vec3 vK;
vec3 hash( uint a, uint b ){ uint h = a * 374761393u + b * 668265263u + 1274126177u; h = ( h ^ ( h >> 13u ) ) * 1274126177u; h ^= h >> 16u; uint g = h * 747796405u + 2891336453u; g ^= g >> 15u; return vec3( h & 65535u, h >> 16u, g & 65535u ) / 65535.; }
` + TOP + `
void main(){ vec2 c = vec2( gl_VertexID & 1, gl_VertexID >> 1 ); uint i = uint( gl_InstanceID ); vec3 p; q = vec2( c.x * 2. - 1., c.y ); vK = vec3( 0. ); gl_Position = vec4( 2., 2., 2., 1. ); const vec3 fall = vec3( .07, -.997, .035 );
  if( uWhat == 0 ){ vec3 r = hash( i, 1u ); float y = ( fract( r.z - uT * ( .56 + .16 * r.x ) - uEye.y / 12. ) - .5 ) * 12.; vec2 at = uEye.xz + ( fract( r.xy - uEye.xz / 15. ) - .5 ) * 15. - fall.xz * y; y += uEye.y; if( y < top( at ) ) return; p = vec3( at.x, y, at.y ); float d = distance( p, uEye ), w = max( .0011, d * uDot * .75 ); vA = min( 1., .0011 / w * 1.6 ) * smoothstep( .5, 1.3, d ) * smoothstep( 9., 5.5, d ) * .8; p += uSide * ( q.x * w ) - fall * ( c.y * .26 ); }
  else if( uWhat == 1 ){ vec3 r = hash( i, 2u ); float t = uT * ( 2.4 + r.x ) + r.z; vec3 s = hash( i, uint( floor( t ) ) + 3u ); vec2 at = uEye.xz + ( fract( s.xy - uEye.xz / 10. ) - .5 ) * 10.; p = vec3( at.x, top( at ) + .004, at.y ); float d = distance( p, uEye ), w = .022 + .02 * s.z; vK = vec3( fract( t ), s.z, 1. ); vA = smoothstep( 5.5, 2.5, d ) * .6; p += uSide * ( q.x * w ) + vec3( 0., c.y * w * 1.7, 0. ); }
  else if( uWhat == 4 ){ vec3 r = hash( i, 7u ), s = hash( i, 8u ); const vec3 box = vec3( 8., 3.4, 8. ); vec3 at = r * box + vec3( .31, .17, .23 ) * ( uT * ( s - .5 ) ) + .16 * sin( vec3( .37, .29, .33 ) * uT * ( .6 + s.yzx ) + r.zxy * 6.283 ); at.y -= uT * .006; p = uEye + ( fract( ( at - uEye ) / box ) - .5 ) * box; if( p.y > top( p.xz ) - .1 ) return;
    float lit = textureLod( uSh, ( uSM * vec4( p, 1. ) ).xyz, 0. ); if( lit < .5 ) return; vec3 e = p - uEye; float d = length( e ), w = max( .0011, d * uDot * .8 ), f = max( dot( e, uSunD ) / d, 0. ); // seen against the sun a speck throws its light forward, into the eye; seen with the sun behind, hardly any
    float t = sin( uT * ( .5 + 1.4 * s.x ) + r.y * 6.283 ); vA = uDrip.w * min( 1., .0011 / w * 1.7 ) * smoothstep( .35, .9, d ) * smoothstep( 4., 2.8, d ) * ( .45 + 2.2 * f * f * f ) * ( .35 + .65 * t * t ); vK = vec3( 0., 0., 2. ); q.y = c.y * 2. - 1.; p += ( uSide * q.x + vec3( 0., q.y, 0. ) ) * w; }
  else if( uWhat == 5 ){ vec3 r = hash( i, 9u ), s = hash( i, 10u ); float h = fract( r.z - uT * ( .035 + .02 * s.x ) ) * 9.; vec2 at = r.xy * 34. + vec2( .9, .44 ) * uT * ( .9 + .7 * s.y ) + .5 * sin( uT * vec2( .9, .7 ) + s.xy * 6.283 ); at = uEye.xz + ( fract( ( at - uEye.xz ) / 34. ) - .5 ) * 34.; if( h < top( at ) + .05 ) return; p = vec3( at.x, h + .2 * sin( uT * 1.7 + s.z * 6.283 ), at.y ); float d = distance( p, uEye ), a = uT * ( 2. + 2. * s.x ) + s.z * 6.283, w = max( .026, d * uDot * 1.1 );
    vA = uDrip.w * smoothstep( 1.2, 2.5, d ) * smoothstep( 17., 12., d ) * smoothstep( 9., 7.5, h ); vK = vec3( s.y, 0., 3. ); q.y = c.y * 2. - 1.; vec3 u = uSide * cos( a ) + vec3( 0., sin( a ), 0. ), v = vec3( -uSide.z, .4, uSide.x ) * sin( a * .7 ) + vec3( 0., cos( a * .7 ), 0. ); p += u * ( q.x * w ) + v * ( q.y * w * .55 ); }
  else if( uWhat == 2 ){ p = uDrip.xyz + uSide * ( q.x * .003 ) + vec3( 0., c.y * uDrip.w, 0. ); vA = .9; } else { p = uDrip.xyz + uSide * ( q.x * .05 ) + vec3( 0., c.y * .07, 0. ); vK = vec3( uDrip.w, .5, 1. ); vA = .8; }
  gl_Position = VP * vec4( p, 1. ); }`;
export const RAIN_F = HALF + ACES + `uniform vec3 uAir; in vec2 q; in float vA; flat in vec3 vK; out vec4 O; void main(){ if( vK.z == 2. ){ float a = smoothstep( 1., .1, dot( q, q ) ) * vA; O = vec4( tone( uAir ) * a, 0. ); return; } if( vK.z == 3. ){ float a = smoothstep( 1., .8, q.x * q.x + abs( q.y ) ) * vA; O = vec4( tone( uAir * mix( vec3( .16, .2, .06 ), vec3( .36, .27, .08 ), vK.x ) ) * a, a ); return; } float a = 1. - abs( q.x ); if( vK.z == 0. ) a *= smoothstep( 0., .2, q.y ) * smoothstep( 1., .5, q.y ); else { float t = vK.x, b = 0.; for( int k = 0; k < 4; k++ ){ float f = float( k ), h = .55 + .45 * fract( vK.y * 7. + f * .37 ); vec2 d = q - vec2( ( f - 1.5 ) * .6 * t, 3.4 * h * t * ( 1. - t ) ); d.y *= .85; b = max( b, smoothstep( .17, .07, length( d ) ) ); } a = b * ( 1. - t * t ); } a *= vA; O = vec4( tone( uAir ) * a, a * .85 ); }`;

// ---- trees, sky, drawing layer -----------------------------------------------------------------------
// In a gust the whole tree leans, more the higher up, and its leaves flutter on top of that: one large slow movement and one small quick one (the way
// Crysis did it, GPU Gems 3, chapter 16). uWind: how far the wind has run, how strong it is, which way it goes. The gust reaches one tree after the other.
export const TREE_V = HEAD + `uniform mat4 VP; uniform vec3 uEye; uniform vec4 uWind; uniform vec2 uFog; uniform mat4 uSH[3]; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec4 aI; layout(location=4) in float aR; out mediump vec3 vN, vC, vAir; out mediump vec2 vT; out mediump float vF; void main(){ float c = cos( aR ), s = sin( aR ); mat3 r = mat3( c, 0., -s, 0., 1., 0., s, 0., c ); vec3 p = r * aP * aI.w; float ph = dot( aI.xz, uWind.zw ) * -.22 + aR, up = aP.y * .125, w = uWind.x; p.xz += uWind.zw * ( uWind.y * up * up * ( .34 + .3 * sin( w * .8 + ph ) + .1 * sin( w * 1.9 + ph * 1.7 ) ) ); vec3 leaf = aP * 1.9 + ph; p += sin( vec3( 2.6, 3.3, 2.9 ) * w + leaf.yzx ) * ( uWind.y * .11 * step( 4.3, aP.y + 1.6 * length( aP.xz ) ) ); p += aI.xyz; vN = r * aN; vec4 q = vec4( normalize( vN ), 1. ); vAir = max( vec3( dot( q, uSH[0] * q ), dot( q, uSH[1] * q ), dot( q, uSH[2] * q ) ), 0. ); vC = vec3( aP.y, length( aP.xz ), fract( aR * 7.3 ) ); vT = aT; vF = clamp( ( distance( p, uEye ) - uFog.x ) / ( uFog.y - uFog.x ), 0., 1. ); gl_Position = VP * vec4( p, 1. ); }`;
export const TREE_F = HALF + ACES + `uniform sampler2D uLeaf; uniform vec3 uSunC, uSunD, uHaze; uniform float uClay, uCrown; in vec3 vN, vC, vAir; in vec2 vT; in float vF; out vec4 O;
void main(){ vec3 n = normalize( vN ), col = vec3( .109, .087, .062 ); float a = 1., inside = 1., thru = 0.; if( uCrown > 0. ){ vec4 t = texture( uLeaf, vT ); a = ( t.a - .45 ) / max( fwidth( t.a ), 1e-4 ) + .5; if( a < .1 ) discard; col = t.rgb * mix( vec3( .46, .52, .4 ), vec3( .98, .8, .46 ), vC.z * vC.z ); inside = clamp( .3 + .35 * vC.y + .08 * ( vC.x - 4. ), .25, 1. ); thru = .3; }
  col = mix( col, vec3( .62, .615, .6 ), uClay ); float d = dot( n, uSunD ), s = max( d, 0. ) * .75 + thru * max( -d, 0. ) + thru * .35; vec3 c = col * .31831 * ( vAir * inside + uSunC * s * inside * inside ); O = vec4( tone( mix( c, uHaze, vF ) ), clamp( a, 0., 1. ) ); }`;
export const DOME_V = HEAD + 'uniform mat4 uRay; out vec3 vR; out vec2 q; void main(){ vec2 p = vec2( gl_VertexID & 1, gl_VertexID >> 1 ) * 4. - 1.; q = p; vec4 a = uRay * vec4( p, -1., 1. ), b = uRay * vec4( p, 1., 1. ); vR = b.xyz * a.w - a.xyz * b.w; gl_Position = vec4( p, 1., 1. ); }'; // direction of sight, even across the screen
export const DOME = HALF + ACES + SKY.replace('uniform vec3 S,', 'uniform highp vec3 S; uniform vec3') + `uniform highp vec3 disc, F, C; uniform highp vec4 uDrift; uniform highp vec2 uSide; uniform vec3 tone_, haze, uCloud; uniform float mute, uNight; uniform sampler2D uPuff; in highp vec3 vR; in vec2 q; out vec4 O;
void main(){ highp vec3 v = normalize( vR ); vec3 c = sky( v ); float w = 0.; if( v.y > 0. ){ // clouds: two pictures of the same soft noise slide over each other at different speeds, on a flat ceiling that comes down to the horizon. The third, a little nearer the sun, tells which side of a cloud is lit
    highp vec2 k = v.xz / ( v.y + .13 ); float a = texture( uPuff, k * .17 + uDrift.xy ).r, b = texture( uPuff, k * .57 + uDrift.xy * 2.3 ).r, e = texture( uPuff, k * .17 + uDrift.xy + uSide ).r, d = a * .7 + b * .3; w = smoothstep( uDrift.z, uDrift.z + .13, d ) * smoothstep( .015, .16, v.y ) * uDrift.w; float day = 1. - w;
    if( uNight > 0. ){ highp vec3 u = v * 74., i = floor( u ); highp vec3 h = fract( i * vec3( .1031, .1130, .0973 ) ); h += dot( h, h.yzx + 33.33 ); highp vec3 r = fract( ( h.xxy + h.yzz ) * h.zyx ); float x = length( u - i - .25 - .5 * r ); c += vec3( .8, .88, 1. ) * ( smoothstep( .13, .03, x ) * step( .93, r.z ) * ( .1 + r.x * r.x * r.x ) * uNight * day * smoothstep( 0., .2, v.y ) ); }
    c = mix( c, uCloud * ( 1. - .28 * smoothstep( uDrift.z + .06, uDrift.z + .3, d ) + clamp( ( a - e ) * 2.2, -.22, .22 ) ), w * .88 ); c += disc * ( smoothstep( .99985, .99996, dot( v, S ) ) * day * day ); } c = mix( c, haze, smoothstep( .1, 0., v.y ) ); if( v.y < 0. ) c = mix( E, haze, smoothstep( F.y, F.z, F.x / max( 1e-4, -v.y ) ) );
  if( v.y < .35 ){ highp vec2 k = C.xz, w = v.xz; highp float A = dot( w, w ) + 1e-6, B = dot( k, w ), t = ( -B + sqrt( max( 0., B * B - A * ( dot( k, k ) - 4900. ) ) ) ) / A, y = C.y + v.y * t, a = atan( k.x + w.x * t, k.y + w.y * t ), top = 7.4 + 1.9 * abs( sin( a * 21. ) ) + 1.1 * abs( sin( a * 47. + 1. ) ) + .5 * abs( sin( a * 113. ) ); c = mix( c, mix( E * vec3( .55, .68, .5 ), haze, .1 + .012 * max( y, 0. ) ), smoothstep( top + .3, top - .3, y ) * smoothstep( -.4, .1, y ) ); } // the woods behind the meadow: a ring 70 m out
  c = mix( c, tone_, mute ); O = vec4( tone( c ) + ( grain( gl_FragCoord.xy ) - .5 ) / 255., 1. ); }`;
// Soft shadow round the foot of small things. q: metres from its middle; K: half its width and depth, how round its corners are, its height (below nothing: a shadow in the sun, corners being the softness of its edge). lift: how far it is off the ground
export const PAD_V = HEAD + 'uniform mat4 VP; layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; layout(location=2) in vec4 aK; layout(location=3) in float aH; out highp vec2 q; flat out vec4 K; flat out float lift; void main(){ q = aQ; K = aK; lift = aH; gl_Position = VP * vec4( aP, 1. ); }';
export const PAD_F = HALF + `in highp vec2 q; flat in vec4 K; flat in float lift; out vec4 O; void main(){
  if( K.w < 0. ){ float r = length( q / K.xy ), w = K.z / min( K.x, K.y ); O = vec4( 0., 0., 0., .42 * ( 1. - smoothstep( 1. - w, 1. + w, r ) ) ); return; }
  vec2 e = abs( q ) - K.xy + K.z; float d = max( length( max( e, 0. ) ) + min( max( e.x, e.y ), 0. ) - K.z, 0. ), R = .5 * ( K.x + K.y ), H = K.w, reach = clamp( 1.5 * H + lift, .04, .35 );
  float near = asin( R / ( R + d ) ) * .3183 * ( 1. - d / sqrt( d * d + H * H ) ), h = lift + .5 * H, D = sqrt( dot( q, q ) + h * h ), off = min( R * R * h / ( D * D * D ), .8 );
  float hid = mix( near, off, smoothstep( .1, 1., lift / R ) ) * ( 1. - smoothstep( .6, 1., d / reach ) ); O = vec4( 0., 0., 0., 1. - sqrt( 1. - .85 * hid ) ); }`;
export const LINE_V = HEAD + 'uniform mat4 VP; uniform vec3 uAt; layout(location=0) in vec3 aP; out vec3 vP; void main(){ vP = aP + uAt; gl_Position = VP * vec4( vP, 1. ); }';
export const LINE_F = HALF + CUT + 'uniform vec4 uC; in highp vec3 vP; out vec4 O; void main(){ CLIP O = uC; }';
