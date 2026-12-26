// Light baker. Plain Rust, no packages:  rustc -C opt-level=3 -C target-cpu=native tools/baker.rs
// Reads the house and one record per texel, writes light per texel. Two passes: a half-size picture is solved until the
// light has bounced itself out, then the full-size picture looks at that solution with many more rays.
use std::{fs, sync::atomic::{AtomicUsize, Ordering::Relaxed}, thread, time::Instant};
type V = [f32; 3];
fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn add(a: V, b: V, s: f32) -> V { [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s] }
fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn unit(a: V) -> V { let l = dot(a, a).sqrt().max(1e-20); [a[0] / l, a[1] / l, a[2] / l] }
struct Node { lo: V, hi: V, a: u32, n: u32 } // n > 0: leaf holding n triangles from a; otherwise children a and a + 1
struct Bvh { nodes: Vec<Node>, tri: Vec<[V; 3]>, edge: Vec<[V; 3]>, id: Vec<u32> }
impl Bvh {
    fn new(t: &[[V; 3]]) -> Bvh {
        let mut id: Vec<u32> = (0..t.len() as u32).collect(); let c: Vec<V> = t.iter().map(|q| [0, 1, 2].map(|k| (q[0][k] + q[1][k] + q[2][k]) / 3.0)).collect();
        let mut nodes = vec![Node { lo: [0.0; 3], hi: [0.0; 3], a: 0, n: t.len() as u32 }]; let mut stack = vec![0usize];
        while let Some(k) = stack.pop() {
            let (a, n) = (nodes[k].a as usize, nodes[k].n as usize); let (mut lo, mut hi) = ([1e30f32; 3], [-1e30f32; 3]);
            for &i in &id[a..a + n] { for v in &t[i as usize] { for j in 0..3 { lo[j] = lo[j].min(v[j]); hi[j] = hi[j].max(v[j]); } } } nodes[k].lo = lo; nodes[k].hi = hi; if n <= 3 { continue; }
            // surface-area split over 16 bins
            let mut best = (f32::MAX, 0usize, 0.0f32); for ax in 0..3 { let (mut l, mut h) = (1e30f32, -1e30f32); for &i in &id[a..a + n] { l = l.min(c[i as usize][ax]); h = h.max(c[i as usize][ax]); } if h - l < 1e-6 { continue; }
                let mut b = [([1e30f32; 3], [-1e30f32; 3], 0usize); 16]; for &i in &id[a..a + n] { let q = (((c[i as usize][ax] - l) / (h - l) * 16.0) as usize).min(15); b[q].2 += 1; for v in &t[i as usize] { for j in 0..3 { b[q].0[j] = b[q].0[j].min(v[j]); b[q].1[j] = b[q].1[j].max(v[j]); } } }
                let area = |s: &[([f32; 3], [f32; 3], usize)]| { let (mut lo, mut hi, mut m) = ([1e30f32; 3], [-1e30f32; 3], 0); for e in s { m += e.2; for j in 0..3 { lo[j] = lo[j].min(e.0[j]); hi[j] = hi[j].max(e.1[j]); } } let d = sub(hi, lo); if m == 0 { 1e30 } else { m as f32 * (d[0] * d[1] + d[1] * d[2] + d[2] * d[0]) } };
                for s in 1..16 { let q = area(&b[..s]) + area(&b[s..]); if q < best.0 { best = (q, ax, l + (h - l) * s as f32 / 16.0); } } }
            if best.0 >= 1e29 { continue; } let s = &mut id[a..a + n]; let mut m = 0; for i in 0..n { if c[s[i] as usize][best.1] < best.2 { s.swap(i, m); m += 1; } } if m == 0 || m == n { continue; }
            let l = nodes.len(); nodes[k].n = 0; nodes[k].a = l as u32; nodes.push(Node { lo: [0.0; 3], hi: [0.0; 3], a: a as u32, n: m as u32 }); nodes.push(Node { lo: [0.0; 3], hi: [0.0; 3], a: (a + m) as u32, n: (n - m) as u32 }); stack.push(l); stack.push(l + 1);
        }
        let tri: Vec<[V; 3]> = id.iter().map(|&i| t[i as usize]).collect(); let edge = tri.iter().map(|q| [q[0], sub(q[1], q[0]), sub(q[2], q[0])]).collect(); Bvh { nodes, tri, edge, id }
    }
    // f(distance, slot, u, v) for each crossing; returns the new far limit
    fn walk<F: FnMut(f32, usize, f32, f32) -> f32>(&self, o: V, d: V, mut far: f32, mut f: F) {
        let inv = d.map(|v| 1.0 / if v.abs() < 1e-12 { 1e-12 } else { v }); let mut st = [(0u32, 0f32); 64]; let mut n = 1;
        let hit = |b: &Node, far: f32| { let (mut a, mut z) = (0.0f32, far); for k in 0..3 { let (p, q) = ((b.lo[k] - o[k]) * inv[k], (b.hi[k] - o[k]) * inv[k]); a = a.max(p.min(q)); z = z.min(p.max(q)); } if a <= z * 1.0000005 { a } else { f32::MAX } };
        while n > 0 { n -= 1; if st[n].1 > far { continue; } let b = &self.nodes[st[n].0 as usize];
            if b.n > 0 { for k in b.a as usize..(b.a + b.n) as usize { let t = &self.edge[k]; let (e, g) = (t[1], t[2]); let p = cross(d, g); let det = dot(e, p); if det.abs() < 1e-12 { continue; } let s = sub(o, t[0]); let u = dot(s, p) / det; if u < -1e-6 || u > 1.000001 { continue; } let q = cross(s, e); let v = dot(d, q) / det; if v < -1e-6 || u + v > 1.000001 { continue; } let w = dot(g, q) / det; if w > 1e-5 && w < far { far = f(w, k, u, v).min(far); if far < 0.0 { return; } } } }
            else { let (l, r) = (hit(&self.nodes[b.a as usize], far), hit(&self.nodes[b.a as usize + 1], far)); let (near, fa) = if l < r { (b.a, b.a + 1) } else { (b.a + 1, b.a) }; if l.max(r) < f32::MAX { st[n] = (fa, l.max(r)); n += 1; } if l.min(r) < f32::MAX { st[n] = (near, l.min(r)); n += 1; } } }
    }
    fn first(&self, o: V, d: V, far: f32) -> Option<(f32, usize, f32, f32)> { let mut h = None; self.walk(o, d, far, |t, k, u, v| { h = Some((t, k, u, v)); t }); h }
    fn any(&self, o: V, d: V, far: f32) -> bool { let mut h = false; self.walk(o, d, far, |_, _, _, _| { h = true; -1.0 }); h }
}
struct In { bvh: Bvh, uv: Vec<[f32; 6]>, mat: Vec<u32>, caps: Bvh, lamps: Vec<[f32; 8]>, ng: usize, suns: Vec<V>, alb: Vec<V>, w: usize }
struct Tex { idx: Vec<u32>, p: Vec<f32> }
const GROUND: usize = 128; // half-metre cells of open ground round the house, for sunlight thrown up from it
fn cell(p: V) -> usize { let a = ((p[0] - 10.75) * 2.0 + 64.0).clamp(0.0, 127.0) as usize; let b = ((p[2] + 9.5) * 2.0 + 64.0).clamp(0.0, 127.0) as usize; b * GROUND + a }
fn frame(n: V) -> (V, V) { let t = unit(cross(if n[1].abs() > 0.9 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] }, n)); (t, cross(n, t)) }
fn buried(i: &In, p: V) -> bool { let d = unit([0.3713, 0.7391, 0.5617]); let mut n = 0; i.caps.walk(p, d, 1e9, |_, k, _, _| { let t = &i.caps.tri[k]; n += if dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), d) > 0.0 { 1 } else { -1 }; 1e9 }); n > 0 }
// inside a piece of furniture, or in the hair's breadth between it and the wall: nobody sees that point. Furniture may lack an
// underside, so it counts as inside when at least four of five looks (straight out, and to four sides) meet the back of a face first
fn covered(i: &In, p: V, n: V) -> bool {
    let back = |d: V, far: f32| i.bvh.first(p, d, far).map(|(t, k, _, _)| { let q = &i.bvh.tri[k]; (t, dot(cross(sub(q[1], q[0]), sub(q[2], q[0])), d) > 0.0) });
    if let Some((t, b)) = back(n, 2.0) { if !b { return t < 0.012; } } else { return false; }
    let (t, b) = frame(n); [t, b, [-t[0], -t[1], -t[2]], [-b[0], -b[1], -b[2]]].iter().filter(|s| matches!(back(unit(add(**s, n, 0.05)), 4.0), Some((_, true)))).count() >= 3
}
fn rays(n: usize) -> Vec<V> { (0..n).map(|k| { let (mut r, mut f, mut j) = (0.0f32, 0.5f32, k); while j > 0 { if j & 1 == 1 { r += f; } j >>= 1; f /= 2.0; } let u = (k as f32 + 0.5) / n as f32; let a = r * 6.2831853; [u.sqrt() * a.cos(), u.sqrt() * a.sin(), (1.0 - u).sqrt()] }).collect() }
fn hash(k: u32) -> f32 { let mut h = k.wrapping_mul(374761393); h = (h ^ (h >> 13)).wrapping_mul(1274126177); ((h ^ (h >> 16)) & 0xffffff) as f32 / 16777216.0 }
// starting points on a texel (four spread over it) that are not inside another solid
fn starts(i: &In, t: &Tex, k: usize) -> Vec<(V, V)> {
    let q = &t.p[k * 14..k * 14 + 14]; let (p, n, r) = ([q[0], q[1], q[2]], unit([q[4], q[5], q[6]]), q[13]);
    if r > 0.0 { return (0..8).map(|j| { let a = j as f32 * 0.7853982 + 0.2; let n = unit([a.cos(), if j & 1 == 0 { 0.6 } else { -0.6 }, a.sin()]); (add(p, n, r), n) }).filter(|s| !buried(i, s.0)).collect(); }
    let (du, dv) = ([q[7], q[8], q[9]], [q[10], q[11], q[12]]); [(-0.25, -0.12), (0.12, -0.25), (0.25, 0.12), (-0.12, 0.25)].iter().map(|&(a, b)| (add(add(add(p, du, a * q[3]), dv, b * q[3]), n, 0.006), n)).filter(|s| !buried(i, s.0) && (q[7..13].iter().all(|v| *v == 0.0) || !covered(i, s.0, n))).collect()
}
fn shared<T: Copy>(n: usize, v: T) -> Vec<T> { vec![v; n] }
#[derive(Clone, Copy)] struct Ptr<T>(*mut T); unsafe impl<T> Send for Ptr<T> {} unsafe impl<T> Sync for Ptr<T> {}
impl<T> Ptr<T> { #[allow(clippy::mut_from_ref)] unsafe fn at(&self, k: usize) -> &mut T { &mut *self.0.add(k) } }
fn each(n: usize, f: impl Fn(usize) + Sync) { let next = AtomicUsize::new(0); let c = thread::available_parallelism().map_or(4, |v| v.get()); thread::scope(|s| { for _ in 0..c { s.spawn(|| loop { let a = next.fetch_add(256, Relaxed); if a >= n { break; } for k in a..(a + 256).min(n) { f(k); } }); } }); }
const OPEN: u32 = u32::MAX; const SITE: u32 = 1 << 30; // kinds of hit: sky, or a cell of open ground
// what a ray meets: sky, ground cell, or a texel of the half-size picture
fn meet(i: &In, o: V, d: V, own: &[u32]) -> (u32, usize) { match i.bvh.first(o, d, 1e9) { None => (OPEN, 0), Some((t, k, u, v)) => { let id = i.bvh.id[k] as usize; let m = i.mat[id] as usize; if m >= 100 { return (SITE + cell(add(o, d, t)) as u32, m - 100); } let q = &i.uv[id]; let (x, y) = (q[0] + (q[2] - q[0]) * u + (q[4] - q[0]) * v, q[1] + (q[3] - q[1]) * u + (q[5] - q[1]) * v); (own[(y / 2.0) as usize * (i.w / 2) + (x / 2.0) as usize], m) } } }
// direct light of every lamp, added up per switch. l: place, radius, half-length along north, switch, strength, kind (1: shines upwards only).
// at most m looks at each lamp; a small lamp far off has hardly any half-shadow, so one or two looks settle it
fn lamp(i: &In, st: &[(V, V)], seed: u32, m: usize, out: &mut [f32]) { let p = st[0].0; for (j, l) in i.lamps.iter().enumerate() { let far = { let c = sub([l[0], l[1], l[2] + (p[2] - l[2]).clamp(-l[4], l[4])], p); dot(c, c).sqrt() }; if far > 14.0 { continue; }
    let m = if l[4] > 0.0 { m } else { ((m as f32 * 5.0 * l[3] / far.max(0.05)).ceil() as usize).clamp(1, m) }; let w = 1.0 / m as f32; for k in 0..m { let (p, n) = st[k % st.len()]; let sd = seed.wrapping_mul(31).wrapping_add((k * 97 + j) as u32); let r = hash(sd) * 6.2831853; let h = hash(sd ^ 0x3c3c3) * 2.0 - 1.0; let s = (1.0 - h * h).sqrt(); let along = if l[4] > 0.0 { ((k as f32 + hash(sd ^ 0x71717)) / m as f32 * 2.0 - 1.0) * l[4] } else { 0.0 }; let at = [l[0] + l[3] * s * r.cos(), l[1] + l[3] * h, l[2] + l[3] * s * r.sin() + along]; // any point of the lamp: soft edges
        let c = sub(at, p); let d = dot(c, c).sqrt(); if l[7] > 0.5 && c[1] > -0.03 { continue; } let q = [c[0] / d, c[1] / d, c[2] / d]; let g = dot(q, n); if g <= 0.0 { continue; } let v = w * l[6] * g / (d * d).max(0.06) * if l[7] > 0.5 { (-q[1]).sqrt() } else { 1.0 }; if v < 2e-4 || i.bvh.any(p, q, d - 0.01) { continue; } out[l[5] as usize] += v; } } }
fn main() {
    let arg: Vec<String> = std::env::args().collect(); let t0 = Instant::now(); let raw = fs::read(&arg[1]).unwrap(); let u: Vec<u32> = raw.chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect(); let mut at = 0; let mut take = |n: usize| { at += n; &u[at - n..at] }; let fl = |s: &[u32]| s.iter().map(|&b| f32::from_bits(b)).collect::<Vec<f32>>();
    let h: Vec<usize> = take(8).iter().map(|&v| v as usize).collect(); let (nt, nc, nl, ns, na, nh, nb, w) = (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]); let ng = take(1)[0] as usize; let nd = 1 + ng;
    let tri3 = |v: &[f32]| v.chunks_exact(9).map(|c| [[c[0], c[1], c[2]], [c[3], c[4], c[5]], [c[6], c[7], c[8]]]).collect::<Vec<[V; 3]>>();
    let tris = tri3(&fl(take(nt * 9))); let uv = fl(take(nt * 6)).chunks_exact(6).map(|c| c.try_into().unwrap()).collect(); let mat = take(nt).to_vec(); let caps = tri3(&fl(take(nc * 9))); let lamps = fl(take(nl * 8)).chunks_exact(8).map(|c| c.try_into().unwrap()).collect(); let v3 = |v: Vec<f32>| v.chunks_exact(3).map(|c| [c[0], c[1], c[2]]).collect::<Vec<V>>(); let suns = v3(fl(take(ns * 3))); let alb = v3(fl(take(na * 3)));
    let hi = Tex { idx: take(nh).to_vec(), p: fl(take(nh * 14)) }; let lo = Tex { idx: take(nb).to_vec(), p: fl(take(nb * 14)) }; let lm: Vec<u32> = take(nb).to_vec(); // lm: material of each half-size texel
    let i = In { bvh: Bvh::new(&tris), uv, mat, caps: Bvh::new(&caps), lamps, ng, suns, alb, w };
    let mut own = vec![OPEN - 1; (w / 2) * (w / 2) * 2]; for (k, &q) in lo.idx.iter().enumerate() { own[q as usize] = k as u32; }
    let lum = |c: V| 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    // ---- half-size picture: record what every ray meets, plus direct light
    const R: usize = 128; let dirs = rays(R); let (mut hits, mut dir, mut sun, mut good, mut tint) = (shared(nb * R, 0u32), shared(nb * nd, 0f32), shared(nb * ns, 0f32), shared(nb, 0u8), shared(nb, [0f32; 3])); let (ph, pd, ps, pg, pt) = (Ptr(hits.as_mut_ptr()), Ptr(dir.as_mut_ptr()), Ptr(sun.as_mut_ptr()), Ptr(good.as_mut_ptr()), Ptr(tint.as_mut_ptr()));
    each(nb, |k| { let (ph, pd, ps, pg, pt) = (ph, pd, ps, pg, pt); let st = starts(&i, &lo, k); if st.is_empty() { return; } let turn = hash(k as u32) * 6.2831853; let (c, s) = (turn.cos(), turn.sin()); let (mut open, mut col, mut m) = (0, [0f32; 3], 0f32); unsafe { *pg.at(k) = 1; }
        for (j, e) in dirs.iter().enumerate() { let (o, n) = st[j % st.len()]; let (t, b) = frame(n); let e = [e[0] * c - e[1] * s, e[0] * s + e[1] * c, e[2]]; let d = add(add([n[0] * e[2], n[1] * e[2], n[2] * e[2]], t, e[0]), b, e[1]); let (h, mt) = meet(&i, o, d, &own); if h == OPEN || h & SITE != 0 && h < OPEN - 1 { open += 1; } if h != OPEN { let a = i.alb[mt]; for q in 0..3 { col[q] += a[q]; } m += lum(a); } unsafe { *ph.at(k * R + j) = h; } }
        let mut a = vec![0f32; i.ng]; lamp(&i, &st, k as u32, 4, &mut a); unsafe { *pd.at(k * nd) = open as f32 / R as f32; for j in 0..i.ng { *pd.at(k * nd + 1 + j) = a[j]; } *pt.at(k) = if m > 0.0 { col.map(|v| v / m) } else { [1.0; 3] }; }
        for (j, &q) in i.suns.iter().enumerate() { let mut v = 0.0; for (x, (o, n)) in st.iter().enumerate() { let g = dot(*n, q); let r = hash((k * 64 + j) as u32 + x as u32 * 7919); let (t, b) = frame(q); let q2 = unit(add(add(q, t, (r - 0.5) * 0.04), b, (hash((k * 64 + j) as u32 ^ 0x5555) - 0.5) * 0.04)); if g > 0.0 && !i.bvh.any(*o, q2, 1e9) { v += g; } } unsafe { *ps.at(k * ns + j) = v / st.len() as f32; } } });
    // sunlight on the open ground
    let mut gs = shared(GROUND * GROUND * ns, 0f32); { let p = Ptr(gs.as_mut_ptr()); each(GROUND * GROUND, |k| { let p = p; let o = [((k % GROUND) as f32 + 0.5 - 64.0) / 2.0 + 10.75, 0.01, ((k / GROUND) as f32 + 0.5 - 64.0) / 2.0 - 9.5]; for (j, &q) in i.suns.iter().enumerate() { if !i.bvh.any(o, q, 1e9) { unsafe { *p.at(k * ns + j) = q[1]; } } } }); }
    println!("half-size picture: {} texels x {} rays, {:.1} s", nb, R, t0.elapsed().as_secs_f32());
    // ---- let the light bounce: daylight, every lamp switch, then one channel per sun position. x = light arriving after bouncing
    let nn = nd + ns; let mut x = shared(nb * nn, 0f32); let a1: Vec<f32> = lm.iter().map(|&m| lum(i.alb[m as usize])).collect(); let ground = lum(i.alb[8]);
    for _ in 0..7 { let mut y = shared(nb * nn, 0f32); let p = Ptr(y.as_mut_ptr()); each(nb, |k| { let p = p; if good[k] == 0 { return; } let mut s = vec![0f32; nn]; let mut n = 0; for &h in &hits[k * R..k * R + R] { if h == OPEN { n += 1; continue; } if h >= SITE && h < OPEN - 1 { n += 1; let g = &gs[(h - SITE) as usize * ns..]; for j in 0..ns { s[nd + j] += ground * g[j]; } continue; } if h == OPEN - 1 || good[h as usize] == 0 { continue; } n += 1; let h = h as usize; let a = a1[h]; let (d, q, g) = (&dir[h * nd..h * nd + nd], &x[h * nn..h * nn + nn], &sun[h * ns..h * ns + ns]); for j in 0..nd { s[j] += a * (d[j] + q[j]); } for j in 0..ns { s[nd + j] += a * (g[j] + q[nd + j]); } } for j in 0..nn { unsafe { *p.at(k * nn + j) = s[j] / n.max(1) as f32; } } }); x = y; }
    println!("bounces solved, {:.1} s", t0.elapsed().as_secs_f32());
    // ---- full-size picture
    let rh: usize = arg[3].parse().unwrap(); let dirs = rays(rh); let nf = nd + 2; let mut full = shared(nh * nf, 0f32); let p = Ptr(full.as_mut_ptr());
    each(nh, |k| { let p = p; let st = starts(&i, &hi, k); if st.is_empty() { return; } let turn = hash(k as u32 ^ 0xabcdef) * 6.2831853; let (c, s) = (turn.cos(), turn.sin()); let mut v = vec![0f32; nd + 1]; let mut n = 0; for (j, e) in dirs.iter().enumerate() { let (o, nr) = st[j % st.len()]; let (t, b) = frame(nr); let e = [e[0] * c - e[1] * s, e[0] * s + e[1] * c, e[2]]; let d = add(add([nr[0] * e[2], nr[1] * e[2], nr[2] * e[2]], t, e[0]), b, e[1]); let h = meet(&i, o, d, &own).0; if h == OPEN || h >= SITE && h < OPEN - 1 { v[0] += 1.0; n += 1; continue; } if h == OPEN - 1 || good[h as usize] == 0 { continue; } n += 1; let h = h as usize; for j in 0..nd { v[j + 1] += a1[h] * (dir[h * nd + j] + x[h * nn + j]); } }
        for q in &mut v { *q /= n.max(1) as f32; } lamp(&i, &st, k as u32 ^ 0x77777, if rh > 200 { 16 } else { 5 }, &mut v[2..]); unsafe { for j in 0..nd + 1 { *p.at(k * nf + j) = v[j]; } *p.at(k * nf + nd + 1) = 1.0; } });
    println!("full-size picture: {} texels x {} rays, {:.1} s", nh, rh, t0.elapsed().as_secs_f32());
    let mut out: Vec<u8> = Vec::new(); let mut put = |v: &[f32]| for f in v { out.extend_from_slice(&f.to_le_bytes()); }; put(&full); put(&good.iter().map(|&g| g as f32).collect::<Vec<_>>()); for k in 0..nb { put(&tint[k]); } for k in 0..nb { put(&x[k * nn + nd..k * nn + nn]); } fs::write(&arg[2], out).unwrap();
}
