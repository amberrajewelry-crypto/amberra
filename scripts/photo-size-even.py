"""Even visual size: rescale each product photo by silhouette area, not longest side.
src <base>-v.webp (white 255 bg) -> <base>-u.webp (1600) + -u-m/-u-m300/-u-m600 (catalog set).
Usage: photo-size-even.py OUTDIR src1.webp [src2.webp ...]   (OUTDIR '-' = next to source)"""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage as nd
AREA_T = 0.20       # target silhouette area as share of the frame
EXP = 0.4           # 0.5 = pure area match; lower keeps thin pieces from ballooning
MAX_SIDE = 0.80     # longest side cap, share of frame
FG = 248            # min-channel below this = product
SIZES = {'': 1600, '-m': 1000, '-m300': 300, '-m600': 600}
def even(path):
    im = Image.open(path).convert('RGB'); c = np.asarray(im)
    fg = c.min(2) < FG
    ys, xs = np.where(fg); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    hull = nd.binary_fill_holes(nd.binary_closing(fg, iterations=6))
    area = hull.mean()
    side = max(box[2] - box[0], box[3] - box[1]) / im.width
    k = min((AREA_T / area) ** EXP, MAX_SIDE / side)
    sub = im.crop(box); W = im.width
    sub = sub.resize((max(1, round(sub.width * k)), max(1, round(sub.height * k))), Image.LANCZOS)
    out = Image.new('RGB', (W, W), (255, 255, 255))
    out.paste(sub, ((W - sub.width) // 2, (W - sub.height) // 2))
    return out, area, side * k
if __name__ == '__main__':
    od = sys.argv[1]
    for p in sys.argv[2:]:
        out, area, side = even(p)
        base = p[:-len('-v.webp')]
        dst = base if od == '-' else os.path.join(od, os.path.basename(base))
        for suf, w in SIZES.items():
            out.resize((w, w), Image.LANCZOS).save(f'{dst}-u{suf}.webp', 'WEBP', quality=90, method=6)
        print(f'{os.path.basename(base)} area={area:.3f} side={side:.2f}')
