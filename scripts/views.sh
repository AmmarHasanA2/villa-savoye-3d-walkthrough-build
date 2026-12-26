#!/bin/sh
# scripts/views.sh outDir : builds, shoots eight interior and exterior views in two parallel browsers, tiles them.
cd "$(dirname "$0")/.."; S=$1; mkdir -p $S; npx vite build 2>&1 | grep -E "whole file|rror"
timeout 100 node scripts/shoot.mjs $S 960x600 start='' ext="v.setMode('orbit')" foyer="v.setMode('walk');look(10.75,17.6,1.63,10.75,9.5,2.0)" ramp="look(9.95,9.5,2.44,11.5,13.5,3.4)" > $S/a.log 2>&1 &
timeout 100 node scripts/shoot.mjs $S 960x600 salon="look(3.2,12,4.83,10.5,12,4.6)" terrace="look(7.7,7.4,4.83,8,14,5.8)" bath="look(17.8,7.2,4.83,19.8,7.2,4.1)" solarium="look(11.4,10.5,8.03,10.75,16,8.1)" > $S/b.log 2>&1 &
wait; head -c 3000 $S/a.log; head -c 3000 $S/b.log
python3 - $S <<'P'
from PIL import Image; import os,sys
S=sys.argv[1]; n=['start','ext','foyer','ramp','salon','terrace','bath','solarium']; o=Image.new('RGB',(1920,2400))
for i,k in enumerate(n):
  f=f'{S}/{k}.png'
  if os.path.exists(f): o.paste(Image.open(f).convert('RGB'),((i%2)*960,(i//2)*600))
o.save(S+'/sheet.png')
P
