#!/usr/bin/env python3
"""Mobile product tiles: every piece at the same visual size (one rhythm).

Photos keep their white background; pieces sit centred but fill 55–80% of the frame, so on a
186 px phone tile small studs shrank to ~60 px. For each catalog photo this measures the piece
(non-white bounding box) and writes a per-image box size so the piece's long side is the same
share of the tile for every product. Only the mobile block (<=600px) uses it; desktop unchanged.
Only photo-norm photos (*-m.webp) are touched: the dark Bestselling block (-ubs photos) keeps its look.

    python3 scripts/img-fit.py          # rewrite the IMG-FIT block at the end of style.css
    python3 scripts/img-fit.py --check  # exit 1 if the block is stale (new/changed photos)
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CSS = ROOT / "style.css"
START, END = "/* IMG-FIT:start (scripts/img-fit.py) */", "/* IMG-FIT:end */"
TARGET = 0.68        # piece long side = 68% of the tile on phones
TARGET_RINGS = 0.45  # rings read heavier; 0.60 -> 0.45 (−25%), Vladimir 11.12 «кольца уменьши на 25%»
WHITE = 238          # pixels darker than this count as the piece
MAX_BOX = 1.30       # box may exceed the tile: only empty white margin is clipped
DEFAULT_BOX = 0.80   # unknown/new photo: photo-norm frames pieces at ~80% -> piece ~64%


def resolved_images() -> list[tuple[str, str]]:
    js = ("const n=require('./scripts/img-norm.js');"
          "console.log(JSON.stringify(require('./data/products.json')"
          ".map(p=>[p.cat||p.category,n(p.img)])))")
    out = subprocess.run(["node", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True)
    return [(c, s.split("?")[0]) for c, s in json.loads(out.stdout)]


def long_side(path: Path) -> float:
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    bb = bg.convert("L").point(lambda v: 255 if v < WHITE else 0).getbbox()
    if not bb:
        raise SystemExit(f"empty image {path}")
    return max((bb[2] - bb[0]) / im.width, (bb[3] - bb[1]) / im.height)


def block() -> str:
    rules: dict[str, float] = {}
    for cat, src in resolved_images():
        name = src.rsplit("/", 1)[-1]
        target = TARGET_RINGS if cat == "rings" else TARGET
        rules[name] = min(MAX_BOX, round(target / long_side(ROOT / src.lstrip("/")), 3))
    size = ('.pc-img img[src*="-m."]{flex-shrink:0;max-width:none;max-height:none;'
            f"width:calc(var(--fit,{DEFAULT_BOX}) * 100%);height:calc(var(--fit,{DEFAULT_BOX}) * 100%)}}")
    # tile frame is an inset shadow under the photo: a box >100% hid it -> redraw it above
    frame = [":is(body.page-cat,body.page-shop) .pc-img{box-shadow:none!important}",
             ":is(body.page-cat,body.page-shop) .pc-img::after{content:\"\";position:absolute;"
             "inset:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.06);pointer-events:none;z-index:3}"]
    # phones: every tile; desktop (audit 10.12: pieces were 30-44% of the tile): catalog grids only,
    # the dark Bestselling block on the home page keeps its own sizing.
    lines = [START, "@media(max-width:600px){", size, *frame, "}",
             "@media(min-width:601px){", ":is(body.page-cat,body.page-shop) " + size, *frame, "}"]
    lines += [f'.pc-img img[src*="/{n}"]{{--fit:{v}}}' for n, v in sorted(rules.items())]
    lines += [END]
    return "\n".join(lines) + "\n"


def main() -> None:
    css = CSS.read_text("utf-8")
    new = block()
    if START in css:
        head, rest = css.split(START, 1)
        current = START + rest.split(END, 1)[0] + END + "\n"
        tail = rest.split(END, 1)[1].lstrip("\n")
    else:
        head, current, tail = css.rstrip("\n") + "\n", "", ""
    if "--check" in sys.argv:
        sys.exit(0 if current == new else "IMG-FIT block stale: run python3 scripts/img-fit.py")
    CSS.write_text(head + new + tail, "utf-8")
    print(f"ok: {new.count('--fit:')} photos fitted -> style.css")


if __name__ == "__main__":
    main()
