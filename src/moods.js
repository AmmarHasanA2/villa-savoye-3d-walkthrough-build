// Light as a visitor can change it. Nothing here is a filter laid over the picture: every figure goes to the lamps, the sun or the sky, and all that depends on them follows. The one exception is moonlight, where the eye itself sees differently (view.js, print).
// sun, lamp: how much warmer or cooler, in mired (a millionth of one over the temperature): equal steps look equally large to the eye. sunK, sky, lampK: how strong. paint: a coloured bulb.
// bright: how far the camera is opened. moon: the sun has set, and the moon stands where the sliders put it
export const PLAIN = { sun: 0, sunK: 1, sky: 1, lamp: 0, lampK: 1, paint: null, bright: 1, moon: false };
const off = { salon: 0, evening: 0, kitchen: 0, desk: 0, son: 0, guest: 0, study: 0, bath: 0, bed: 0 };
// at: [direction, height] of the sun or the moon. hand: switches that are put into a place of their own, all others follow the dusk
export const MOODS = [
  { id: 'grey', name: 'Soft grey', at: [120, 48], tint: { sunK: 0, sky: 1.5, bright: 1.35 } },
  { id: 'winter', name: 'Winter sun', at: [214, 17], tint: { sun: -40, sunK: 0.9, sky: 0.9 } },
  { id: 'cinema', name: 'Cinema', at: [292, 9], tint: { sun: 25, sunK: 1.5, sky: 0.5, lamp: 30, lampK: 0.75 }, hand: { ...off, floor: 1 } },
  { id: 'moon', name: 'Moonlight', at: [250, 24], tint: { moon: true }, hand: { ...off, floor: 0, fire: 0, always: 0 } },
  { id: 'fire', name: 'Firelight', at: [330, -12], tint: { lamp: 60, lampK: 0.75, bright: 1.35 }, hand: { ...off, floor: 1, bed: 1, fire: 1 }, lamps: true },
  { id: 'red', name: 'Darkroom', at: [330, -12], tint: { paint: [1.5, 0.05, 0.02], lampK: 0.5 }, hand: { fire: 0 }, lamps: true },
];
// The steps of the buttons: [what, name, from, to or list of strengths, step]
const POWER = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3];
export const KNOBS = [['sun', 'Sun colour', -75, 325, 25], ['sunK', 'Sun', POWER], ['lamp', 'Lamp colour', -150, 210, 30], ['lampK', 'Lamps', POWER], ['sky', 'Sky', POWER], ['bright', 'Picture', [0.25, 0.4, 0.55, 0.75, 1, 1.35, 1.8, 2.4]]];
// one step up or down
export function turn(tint, id, d) { const [, , a, b, s] = KNOBS.find((k) => k[0] === id), v = tint[id]; if (Array.isArray(a)) { let k = 0; while (k < a.length - 1 && a[k] < v - 1e-6) k++; if (d < 0 ? a[k] >= v - 1e-6 : a[k] <= v + 1e-6) k += d; tint[id] = a[Math.min(a.length - 1, Math.max(0, k))]; } else tint[id] = Math.min(b, Math.max(a, v - d * s)); return tint[id] !== v; } // for colours, up means cooler: a higher temperature
// What the button shows. Sunlight at the ground is about 5100 K with the sun high and redder the longer its way through the air; the lamps are filament bulbs of about 2700 K, moonlight has about 4100 K
export function told(tint, id, el) { if (id !== 'sun' && id !== 'lamp') return `${Math.round(tint[id] * 100)} %`; const h = Math.max(el, 0.1), air = Math.min(14, 1 / (Math.sin((h * Math.PI) / 180) + 0.50572 * (h + 6.07995) ** -1.6364)), m = (id === 'lamp' ? 370 : tint.moon ? 244 : 173 + 20 * air) + tint[id]; return `${Math.round(1e4 / m) * 100} K`; }
