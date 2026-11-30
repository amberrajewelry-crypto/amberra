#!/usr/bin/env python3
"""Split each self-hosted Google "latin" woff2 into a small core file + the original for the rest.

Core (ASCII, Latin-1, typographic quotes/dashes, €, ™) is what EN/DE/FR/ES/IT/PT pages render;
the original file stays for the rare leftovers of the latin range. fonts/fonts.css is rewritten:
core face <name>-core.woff2 + original face with the leftover unicode-range. Idempotent.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = ROOT / "fonts/fonts.css"
LATIN_RANGE = ("U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,"
               "U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD")
CORE_RANGE = ("U+0000-00FF,U+2009-200D,U+2010-2027,U+2030,U+2032-2033,U+2039-203A,U+2044,U+20AC,"
              "U+2122")
REST_RANGE = ("U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,"
              "U+2000-2008,U+2028-202F,U+2031,U+2034-2038,U+203B-2043,U+2045-206F,U+2191,U+2193,"
              "U+2212,U+2215,U+FEFF,U+FFFD")
FACE_RE = re.compile(r"@font-face\{[^}]*\}")


def subset(src: Path, dst: Path) -> None:
    if dst.exists():
        return
    subprocess.run([sys.executable, "-m", "fontTools.subset", str(src), f"--unicodes={CORE_RANGE}",
                    "--flavor=woff2", "--layout-features=*", f"--output-file={dst}"], check=True)


def main() -> None:
    css = CSS.read_text()
    out = []
    for face in FACE_RE.findall(css):
        if f"unicode-range:{LATIN_RANGE}" not in face:
            out.append(face)
            continue
        url = re.search(r"url\(/fonts/([^)]+)\.woff2\)", face).group(1)
        subset(ROOT / f"fonts/{url}.woff2", ROOT / f"fonts/{url}-core.woff2")
        out.append(face.replace(f"/fonts/{url}.woff2", f"/fonts/{url}-core.woff2")
                   .replace(LATIN_RANGE, CORE_RANGE))
        out.append(face.replace(LATIN_RANGE, REST_RANGE))
    CSS.write_text("".join(out))
    print(f"fonts.css: {len(out)} faces")


if __name__ == "__main__":
    main()
