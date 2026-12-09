# Cutout v2: background = near-white connected to border or large voids; small enclosed whites
# (highlights, stones) stay opaque. Grey shadow attached to background is removed too.
import sys, os, numpy as np, onnxruntime as ort
from PIL import Image
from scipy import ndimage as nd
sess = ort.InferenceSession(os.path.expanduser('~/.u2net/isnet-general-use.onnx'))
WHITE = int(os.environ.get('WHITE', '243'))
GREY_LO, GREY_SAT = int(os.environ.get('GLO', '185')), int(os.environ.get('GSAT', '20'))
VOID = int(os.environ.get('VOID', '1500'))  # px: white pockets larger than this are see-through
def isnet(rgb):
    x = np.asarray(rgb.resize((1024, 1024), Image.LANCZOS)).astype(np.float32)
    x = (x / max(x.max(), 1e-6) - 0.5).transpose(2, 0, 1)[None]
    p = sess.run(None, {'input_image': x})[0][0, 0]; p = (p - p.min()) / (p.max() - p.min() + 1e-8)
    return np.asarray(Image.fromarray((p * 255).astype(np.uint8)).resize(rgb.size, Image.LANCZOS)) / 255
for src, dst in zip(sys.argv[1::2], sys.argv[2::2]):
    rgb = Image.open(src).convert('RGB'); c = np.asarray(rgb).astype(np.float32)
    mn, sat, m = c.min(2), c.max(2) - c.min(2), isnet(rgb)
    white0 = mn >= WHITE
    ER = int(os.environ.get('ER', '0'))  # erode whites so stones joined to voids by thin gaps stay separate
    white = nd.binary_erosion(white0, iterations=ER) if ER else white0
    lab, n = nd.label(white, structure=np.ones((3, 3)))
    area = nd.sum(white, lab, range(1, n + 1))
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    seed_ids = [i + 1 for i in range(n) if area[i] > VOID or (i + 1) in edge]
    seed = np.isin(lab, seed_ids)
    shadow = (mn >= GREY_LO) & (sat < GREY_SAT) & ((m < 0.5) | (os.environ.get('NOM') == '1'))
    bg = nd.binary_propagation(seed, mask=white | shadow)
    if ER: bg = nd.binary_dilation(bg, iterations=ER) & (white0 | shadow)
    a = (~bg).astype(np.float32)
    rim = nd.binary_dilation(bg, iterations=2) & ~bg  # soft 2px edge from luminance
    a[rim] = np.clip((255 - mn[rim]) / (255 - 200), 0.15, 1)
    A = a[..., None]; F = np.clip((c - (1 - A) * 255) / np.maximum(A, 1e-3), 0, 255)
    F = np.where(A > 0.98, c, F)
    Image.fromarray(np.dstack([F, a * 255]).round().astype(np.uint8), 'RGBA').save(dst, 'WEBP', quality=92, method=6)
    print(dst, 'bg%', round(bg.mean() * 100, 1))
