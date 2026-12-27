#!/usr/bin/env python3
"""flashes.py <folder>...: looks through recordings of frames.sh for faults:
  flash   one or two frames that look different from those before and after
  empty   a large even area that is there only in between
  end     the last frame differs from <folder>/end.png, if there is one"""
import glob, os, sys
from PIL import Image, ImageChops

W, H = 90, 160


def differ(a, b, limit=36):
    h = ImageChops.difference(a, b).convert('L').histogram()
    return 100 * sum(h[limit:]) / sum(h)


def even(im):
    """The share of the most frequent colour in the picture's cells, in percent."""
    n = max(c for c, _ in im.quantize(24).getcolors())
    return 100 * n / (W * H)


def look(folder):
    files = sorted(glob.glob(folder + '/[0-9]*_*.png'))
    ms = [int(f.rsplit('_', 1)[1][:-4]) for f in files]
    pics = [Image.open(f).convert('RGB').resize((W, H)) for f in files]
    found = []
    for gap in (2, 3):
        for i in range(len(pics) - gap):
            a, b, c = pics[i], pics[i + 1], pics[i + gap]
            out, back = differ(a, b), differ(b, c)
            if min(out, back) > 3 and differ(a, c) < 0.5 * min(out, back): found.append(f'flash at {ms[i + 1]} ms ({out:.0f}%)')
    if pics:
        flat = [even(p) for p in pics]; ends = max(flat[0], flat[-1])
        worst = max(range(len(flat)), key=flat.__getitem__)
        if flat[worst] > ends + 25: found.append(f'empty at {ms[worst]} ms ({flat[worst]:.0f}%, ends {ends:.0f}%)')
        if os.path.exists(folder + '/end.png'):
            d = differ(pics[-1], Image.open(folder + '/end.png').convert('RGB').resize((W, H)))
            if d > 4: found.append(f'end differs by {d:.0f}%')
    gaps = [b - a for a, b in zip(ms, ms[1:])]
    print(f'{os.path.basename(folder.rstrip("/")):14} {len(pics):3} frames  ' + ('; '.join(dict.fromkeys(found)) or 'good'))
    return found


if __name__ == '__main__': sys.exit(any([look(f) for f in sys.argv[1:]]))
