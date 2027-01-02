import sys, glob
from PIL import Image
out, cols, w, *fs = sys.argv[1:]; cols, w = int(cols), int(w); ims = [Image.open(f).convert('RGB') for f in fs]; h = int(w * ims[0].height / ims[0].width); rows = -(-len(ims) // cols)
o = Image.new('RGB', (cols * w, rows * h)); [o.paste(im.resize((w, h), Image.LANCZOS), (i % cols * w, i // cols * h)) for i, im in enumerate(ims)]; o.save(out)
