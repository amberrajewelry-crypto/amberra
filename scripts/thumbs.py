#!/usr/bin/env python3
"""Gallery thumbnails <name>-t160.webp (160 px square-fit) for product photos without -m300 copies.

The product page thumb strip shows 64–72 CSS px buttons; full photos (40–100 KB each) loaded there
were competing with the LCP image. generate-products.js uses <name>-t160.webp when the file exists.
Run after adding photos:  python3 scripts/thumbs.py   (idempotent, skips existing thumbs)
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
EXTS = {".webp", ".jpg", ".jpeg", ".png"}
THUMB_PX = 160
QUALITY = 72
SKIP_SUFFIXES = ("-m", "-m300", "-m600", "-t160")  # -m photos already have srcset copies


def thumb_path(src: Path) -> Path:
    return src.with_name(f"{src.stem}-t{THUMB_PX}.webp")


def make(src: Path) -> bool:
    dst = thumb_path(src)
    if dst.exists():
        return False
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
        im.thumbnail((THUMB_PX, THUMB_PX), Image.Resampling.LANCZOS)
        im.save(dst, "WEBP", quality=QUALITY, method=6)
    return True


IMG_RE = re.compile(r"['\"]?(/?images/[^'\"?#]+\.(?:webp|jpe?g|png))", re.I)


def gallery_files() -> set[Path]:
    """Local photos listed in data/products.json (img + imgs) that have no normalized -m copy."""
    norm = set(json.loads((ROOT / "data/img-norm.json").read_text()))
    alias = json.loads((ROOT / "data/img-alias.json").read_text())
    out: set[Path] = set()
    for p in json.loads((ROOT / "data/products.json").read_text()):
        for m in IMG_RE.finditer(f"{p.get('img', '')} {p.get('imgs', '')}"):
            rel = m.group(1).lstrip("/")
            webp = re.sub(r"\.(jpe?g|png)$", ".webp", rel, flags=re.I)
            if webp in norm or webp in alias:
                continue
            f = ROOT / rel
            if f.exists() and f.suffix.lower() in EXTS and not f.stem.endswith(SKIP_SUFFIXES):
                out.add(f)
    return out


def main() -> None:
    files = gallery_files()
    made = sum(make(f) for f in sorted(files))
    print(f"thumbs: {len(files)} gallery photos, {made} new")


if __name__ == "__main__":
    main()
