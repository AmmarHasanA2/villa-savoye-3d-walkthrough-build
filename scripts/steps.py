# Makes src/steps.data.js, the recorded steps. Needs ffmpeg and numpy.
#   python3 scripts/steps.py <folder with footstep00..09 of "RPG Audio"> <folder with default_sand_footstep.1..3.ogg>
# Both are in the public domain (CC0 1.0): RPG Audio by Kenney Vleugels, kenney.nl, shoes on a hard floor;
# steps in sand by worthahep88, freesound.org/people/worthahep88/sounds/319224, as cut for Luanti's minetest_game.
import base64, glob, subprocess, sys
import numpy as np
R = 24000
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
def above(x, f):  # takes off the rumble below f
    n = len(x) * 2; F = np.fft.rfftfreq(n, 1 / R); return np.fft.irfft(np.fft.rfft(x, n) * (F / f) ** 4 / (1 + (F / f) ** 4), n)[: len(x)]
def heard(x):  # loudest 40 ms between 300 and 4000 Hz: what a small loudspeaker gives of it
    n = len(x) * 2; F = np.fft.rfftfreq(n, 1 / R); y = np.fft.irfft(np.fft.rfft(x, n) * ((F > 300) & (F < 4000)), n)[: len(x)]; return np.sqrt(np.convolve(y * y, np.ones(960) / 960, 'same').max())
out, sizes, kinds = b'', [], []
for kind, files, low, longest in (('shoe', sorted(glob.glob(sys.argv[1] + '/footstep0?.*')), 80, 0.27), ('sand', sorted(glob.glob(sys.argv[2] + '/default_sand_footstep.*.ogg')), 150, 0.26)):
    clips = []
    for f in files:
        x = above(load(f), low); on = int(np.argmax(np.abs(x) > 0.03 * np.abs(x).max())); x = x[max(0, on - 48):][: int(longest * R)]
        x[:36] *= np.linspace(0, 1, 36); n = min(len(x), int(0.07 * R)); x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2; clips.append(x)
    goal = np.median([heard(x) for x in clips])
    clips = [x * (goal / heard(x)) ** 0.7 for x in clips]; top = max(np.abs(x).max() for x in clips)  # evened out, but not all the same
    for x in clips:
        q = np.clip(x / top, -1, 1); m = np.sign(q) * np.log1p(255 * np.abs(q)) / np.log(256); out += np.round(m * 127).astype(np.int8).tobytes(); sizes.append(len(x)); print(kind, len(x), 'heard %.3f' % (heard(x) / top))
    kinds.append(len(clips))
open('src/steps.data.js', 'w').write('// Steps, recorded: see scripts/steps.py for where they come from. 8 bits a sample, small values finer (mu-law), 24000 a second\nexport const STEPS = { rate: %d, sizes: %s, shoe: %d, data: "%s" };\n' % (R, str(sizes).replace(' ', ''), kinds[0], base64.b64encode(out).decode()))
print(len(out), 'bytes')
