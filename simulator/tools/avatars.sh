#!/bin/bash
# tools/avatars.sh -> public/media/av_<dog>.webp, rendered from the dog models
cd "$(dirname "$0")/.."; . tools/env.sh
for j in elsa:.235:.62 bezik:.275:.70 teddy:.250:.66; do IFS=: read d y z <<< $j; node tools/shot.mjs .cache/av_$d.png 256x256 "/dogs.html?d=$d&yaw=14&dist=$z&cy=$y&ch=$y&fov=24&post=sit&shells=18&nofloor=1&pant=${P:-0.5}&wag=0" & done
for j in grim:a:.84:.19 hex:b:.80:.17 morrow:c:.87:.20; do IFS=: read d l y x <<< $j; node tools/shot.mjs .cache/av_$d.png 256x256 "/dogs.html?d=$l&yaw=24&dist=2.15&cy=$y&ch=$y&cx=$x&fov=17&post=sit&shells=12&nofloor=1" & done; wait
$PY -c "
from PIL import Image
o=Image.new('RGB',(768,512))
for i,n in enumerate('elsa bezik teddy grim hex morrow'.split()):
    im=Image.open(f'.cache/av_{n}.png').convert('RGB'); o.paste(im,(i%3*256,i//3*256)); im.resize((112,112),Image.LANCZOS).save(f'public/media/av_{n}.webp',quality=86)
o.save('shots/av.png')"
