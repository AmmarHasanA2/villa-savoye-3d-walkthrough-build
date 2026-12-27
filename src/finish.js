// Every surface in the house: which pattern it carries, at what size, in what colour, how rough, how metallic.
// The renderer reads it, and so does the light tracer: a wall throws back exactly the colour it is seen in.
const lin = (h) => [16, 8, 0].map((s) => { const v = ((h >> s) & 255) / 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
// patterns drawn by the chip at start (shaders.js, SURFACE). mean: average reflectance of each, linear. relief: depth, metres
export const LAYERS = ['stucco', 'terrazzo', 'pavers', 'concrete', 'oak', 'cobalt', 'ceramic', 'gravel', 'grass', 'steel', 'plain', 'weave', 'leather', 'veneer', 'brick', 'print'];
export const RELIEF = [0.0011, 0.0002, 0.004, 0.0011, 0.0011, 0.0011, 0.0009, 0.011, 0.02, 0.0001, 0, 0.0005, 0.0005, 0.0001, 0.004, 0];
const MEAN = { stucco: [0.79, 0.775, 0.735], terrazzo: [0.56, 0.54, 0.49], pavers: [0.39, 0.38, 0.35], concrete: [0.32, 0.31, 0.295], oak: [0.44, 0.27, 0.12], cobalt: [0.05, 0.08, 0.27], ceramic: [0.74, 0.73, 0.7], gravel: [0.33, 0.31, 0.27], grass: [0.13, 0.165, 0.085], steel: [0.45, 0.45, 0.45], plain: [1, 1, 1], weave: [0.68, 0.68, 0.68], leather: [0.68, 0.68, 0.68], veneer: [0.6, 0.6, 0.6], brick: [0.36, 0.2, 0.13], print: [0.6, 0.58, 0.5] };
const MATT = -1, F = []; // MATT: too rough to mirror anything
// name, pattern, repeat along u and v in metres, colour (screen value; null: the pattern's own), roughness factor, metal, lightness in the clay model
const add = (name, layer, tile, hex, rough, metal, tone = 0.8) => { const m = MEAN[layer], c = hex === null ? [1, 1, 1] : lin(hex).map((v, k) => v / m[k]); F.push({ name, layer: LAYERS.indexOf(layer), tile: Array.isArray(tile) ? tile : [tile, tile], tint: [...c, rough], metal, tone, albedo: c.map((v, k) => Math.min(0.9, v * m[k])) }); };
// the building
add('stucco', 'stucco', 2, null, 1, MATT); add('terrazzo', 'terrazzo', 1, null, 1, 0); add('pavers', 'pavers', 1.2, null, 1, 0); add('concrete', 'concrete', 2.4, null, 1, 0, 0.74); add('oak', 'oak', [2.4, 1.2], null, 1, 0, 0.76); add('cobalt', 'cobalt', 0.8, null, 1, 0, 0.7); add('ceramic', 'ceramic', 1.2, null, 1, 0);
add('gravel', 'gravel', 1.2, null, 1, MATT, 0.7); add('grass', 'grass', 2, null, 1, MATT, 0.62); add('steel', 'steel', [0.5, 0.12], null, 1, 0.9); add('frame', 'plain', 1, 0x252729, 0.42, 0.35, 0.5); add('porcelain', 'plain', 1, 0xe3e1dc, 0.14, 0); add('globe', 'plain', 1, 0xdadada, 1, 0);
// paint: matt, on the same render as the white walls
add('rose', 'stucco', 2, 0xe6c5b9, 1, MATT, 0.72); add('bleu', 'stucco', 2, 0xb3c9d3, 1, MATT, 0.7); add('ocre', 'stucco', 2, 0xe6d3a8, 1, MATT, 0.74); add('vert', 'stucco', 2, 0x33513f, 1, MATT, 0.5); add('gris', 'plain', 1, 0xb4b4ae, 0.5, 0, 0.7); add('laque', 'plain', 1, 0xe6e3d9, 0.42, 0);
// cloth, leather, paper
add('linen', 'weave', 0.13, 0xd9cfba, 1, MATT); add('sheer', 'weave', 0.13, 0xece6d8, 1, MATT); add('sand', 'weave', 0.24, 0xb7a07c, 1, MATT, 0.72); add('rust', 'weave', 0.24, 0x9c4b2f, 1, MATT, 0.55); add('indigo', 'weave', 0.24, 0x3a5470, 1, MATT, 0.5); add('straw', 'weave', 0.18, 0xc39a4a, 1, MATT, 0.62); add('wool', 'weave', 0.36, 0xddd2bc, 1, MATT); add('woolDark', 'weave', 0.36, 0x4a3a30, 1, MATT, 0.42); add('woolBlue', 'weave', 0.36, 0x54738b, 1, MATT, 0.5);
add('leather', 'leather', 0.35, 0x1c1a19, 0.95, 0, 0.4); add('tan', 'leather', 0.35, 0x86552f, 1.08, 0, 0.5); add('paper', 'plain', 1, 0xe6dcc3, 0.9, MATT); add('print', 'print', 1, null, 0.85, 0);
// wood, metal, glaze
add('walnut', 'veneer', [1.2, 0.6], 0x70472b, 0.42, 0, 0.5); add('beech', 'veneer', [1.2, 0.6], 0xa06b3e, 0.4, 0, 0.6); add('deal', 'veneer', [1.2, 0.6], 0xc7a477, 0.62, 0, 0.7); add('chrome', 'plain', 1, 0xd8d9da, 0.12, 1, 0.7); add('copper', 'plain', 1, 0xc67a55, 0.26, 1, 0.6); add('brass', 'plain', 1, 0xc7a253, 0.28, 1, 0.65); add('alu', 'steel', [0.5, 0.12], 0xc4c6c8, 1, 0.85, 0.7);
add('iron', 'plain', 1, 0x2b2b2c, 0.55, 0.3, 0.4); add('enamel', 'plain', 1, 0xe9e7df, 0.16, 0); add('black', 'plain', 1, 0x17181a, 0.2, 0, 0.35); add('blueglaze', 'plain', 1, 0x2e5077, 0.18, 0, 0.45); add('terracotta', 'stucco', 0.5, 0xb06a49, 1, MATT, 0.6); add('brick', 'brick', [0.92, 0.9], null, 1, MATT, 0.6); add('soot', 'stucco', 1, 0x1a1716, 1, MATT, 0.3); add('bottle', 'plain', 1, 0x1c3226, 0.1, 0, 0.4); add('tile', 'ceramic', 1.2, null, 0.9, 0);
// what lies about
add('red', 'weave', 0.16, 0x7e2c25, 0.9, MATT, 0.45); add('green', 'plain', 1, 0x4c6a35, 0.55, 0, 0.5); add('bread', 'stucco', 0.4, 0xb17a42, 1, MATT, 0.6); add('orange', 'plain', 1, 0xd8832c, 0.5, 0, 0.6); add('ember', 'plain', 1, 0x2a1a14, 1, MATT, 0.3); add('bark', 'veneer', [0.3, 0.12], 0x5b4433, 1, MATT, 0.45);
// car, tyres, standing water
add('amande', 'plain', 1, 0x71806f, 0.13, 0, 0.55); add('rubber', 'plain', 1, 0x1d1d1d, 0.78, 0, 0.35); add('water', 'plain', 1, 0x24353b, 0.05, 0, 0.55); add('damp', 'terrazzo', 1, 0x8f8c85, 0.12, 0, 0.6);

// hay; amber glass and celluloid for the bathroom
add('hay', 'grass', 0.4, 0xd2b56e, 1, MATT, 0.7); add('amber', 'plain', 1, 0x5e2f0e, 0.1, 0, 0.4); add('butter', 'plain', 1, 0xdca62e, 0.3, 0, 0.65); add('lacquer', 'plain', 1, 0x8a2b20, 0.3, 0, 0.5); add('weed', 'plain', 1, 0x6f7437, 0.8, MATT, 0.6);

// for the renderer: one row of numbers per finish. kind: repeats per metre along u and v, pattern + lightness in the clay model, metal
export const TINT = F.flatMap((f) => f.tint), KIND = F.flatMap((f) => [1 / f.tile[0], 1 / f.tile[1], f.layer + 0.9 * f.tone, f.metal]), FIRST = LAYERS.map((_, k) => F.find((f) => f.layer === k)?.tile ?? [1, 1]);
export const FINISH = F, MATS = F.map((f) => f.name), ALBEDO = Object.fromEntries(F.map((f) => [f.name, f.albedo])), GLOW = [MATS.indexOf('globe'), MATS.indexOf('ember')];
if (F.length > 64) throw new Error('more than 64 finishes');
