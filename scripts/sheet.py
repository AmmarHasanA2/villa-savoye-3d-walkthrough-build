# python3 scripts/sheet.py out.png columns a.png b.png ... : tiles pictures
import sys
from PIL import Image
o, c, f = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
im = [Image.open(p).convert('RGB') for p in f]; w, h = im[0].size; r = -(-len(im) // c)
s = Image.new('RGB', (w * c + 8 * (c - 1), h * r + 8 * (r - 1)), 'white')
for i, p in enumerate(im): s.paste(p.resize((w, h)), ((i % c) * (w + 8), (i // c) * (h + 8)))
s.save(o)
