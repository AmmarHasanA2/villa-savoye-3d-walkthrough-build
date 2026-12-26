# Second half of npm run light: fills buried texels, smooths noise inside each patch, finds the few patterns that make up
# all sun positions, and stores everything as pictures. python3 pack-light.py bakeDir
import base64, io, json, sys
import numpy as np
from PIL import Image
d = sys.argv[1]; m = json.load(open(f'{d}/meta.json')); W, H, nh, nb, ns = (m[k] for k in ('W', 'H', 'nh', 'nb', 'ns')); w, h = W // 2, H // 2
o = np.fromfile(f'{d}/own.bin', np.uint32); hi, lo = o[:nh], o[nh:nh + nb]; own = o[nh + nb:nh + nb + W * H].reshape(H, W); ownl = o[nh + nb + W * H:].reshape(h, w)
f = np.fromfile(f'{d}/out.bin', np.float32); full = f[:nh * 5].reshape(nh, 5); f = f[nh * 5:]; good = f[:nb]; tint = f[nb:nb * 4].reshape(nb, 3); sun = f[nb * 4:].reshape(nb, ns)
def lay(v, idx, hh, ww): a = np.zeros((hh * ww, v.shape[1]), np.float32); a[idx] = v; return a.reshape(hh, ww, -1)
D = [(0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)]
def shift(a, dy, dx): return np.roll(a, (dy, dx), (0, 1))
def fill(img, ok, own, rounds=40): # texels inside another solid take the mean of visible neighbours on the same patch
    img = img.copy(); ok = ok.copy(); free = own != 0xffffffff
    for k in range(rounds):
        need = free & ~ok
        if not need.any(): break
        s = np.zeros_like(img); n = np.zeros(ok.shape, np.float32)
        for dy, dx in D: g = shift(ok, dy, dx) & (shift(own, dy, dx) == own); s += shift(img, dy, dx) * g[..., None]; n += g
        new = need & (n > 0); img[new] = s[new] / n[new][:, None]; ok |= new
        if not new.any(): break
    for k in range(6): # and outside every patch the picture runs on, so filtering and compression see no edges
        need = ~ok; s = np.zeros_like(img); n = np.zeros(ok.shape, np.float32)
        for dy, dx in D: g = shift(ok, dy, dx); s += shift(img, dy, dx) * g[..., None]; n += g
        new = need & (n > 0); img[new] = s[new] / n[new][:, None]; ok |= new
    img[~ok] = img[ok].mean(0); return img
def smooth(img, own, tol, passes=2): # averages neighbours of the same patch that differ by less than the noise
    for k in range(passes):
        s = img * 2; n = np.full(img.shape, 2, np.float32)
        for dy, dx in D: q = shift(img, dy, dx); g = ((shift(own, dy, dx) == own)[..., None] & (np.abs(q - img) < tol)); s += q * g; n += g
        img = s / n
    return img
okh = np.zeros(W * H, bool); okh[hi] = full[:, 4] > 0; okh = okh.reshape(H, W); L = np.sqrt(np.clip(lay(full[:, :4], hi, H, W), 0, 1)); L = smooth(fill(L, okh, own), own, 0.03, 2)
okl = np.zeros(w * h, bool); okl[lo] = good > 0; okl = okl.reshape(h, w); T = smooth(fill(lay(tint, lo, h, w), okl, ownl), ownl, 0.2, 2)
X = fill(lay(sun, lo, h, w), okl, ownl); X = smooth(X, ownl, 0.012, 1); free = ownl != 0xffffffff
# patterns: principal components of the square root of the sunlight that arrives after bouncing (errors then match what the eye sees)
from concurrent.futures import ThreadPoolExecutor
K = 12; X = np.sqrt(np.clip(X, 0, 1)); Y = X[free]; _, U = np.linalg.eigh((Y.T @ Y).astype(np.float64)); U = U[:, ::-1][:, :K].astype(np.float32); P = X @ U; err = np.sqrt(((P[free] @ U.T - Y) ** 2).mean()); lim = np.percentile(np.abs(P[free]), 99.95, axis=0)
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
b8 = lambda a: np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
jobs = {'V': (b8(L[:, :, 0]), 62)}
for c, n in ((1, 'B'), (2, 'A'), (3, 'E')): jobs[n] = (b8(half(L[:, :, c])), 68)
for c in range(3): jobs[f'T{c}'] = (b8(T[:, :, c] / 2.5), 45)
for k in range(K): jobs[f'S{k:02d}'] = (np.clip(P[:, :, k] / lim[k] * 127 + 128.5, 0, 255).astype(np.uint8), 58 if k < 4 else 50)
def pic(j):
    n, (a, q) = j; b = io.BytesIO(); Image.fromarray(a).save(b, 'AVIF', quality=q, speed=6 if '--draft' in sys.argv else 4, range='full', subsampling='4:0:0', max_threads=1); v = b.getvalue(); r = np.asarray(Image.open(io.BytesIO(v)).convert('L')).astype(np.float32); open(f'{d}/{n}.avif', 'wb').write(v); return n, len(v), round(float(np.sqrt(((r - a) ** 2).mean())), 2)
with ThreadPoolExecutor(4) as ex: r = list(ex.map(pic, jobs.items()))
print('sun patterns: rms error', round(float(err), 4), '| pictures KB', {n: round(b / 1024, 1) for n, b, _ in r}, 'total', sum(b for _, b, _ in r) // 1024, '| rms error of 255', {n: e for n, _, e in r})
json.dump({'U': [[round(float(v), 5) for v in row] for row in U], 'R': [round(float(v), 5) for v in lim]}, open(f'{d}/sun.json', 'w')); L[:, :, :].astype(np.float32).tofile(f'{d}/light.f32'); (okh & (own != 0xffffffff)).astype(np.uint8).tofile(f'{d}/open.u8')
