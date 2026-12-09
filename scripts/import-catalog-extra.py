#!/usr/bin/env python3
"""Import the inventory sheet (Amberra_catalog.csv) into data/catalog-extra.json.

Keyed by Airtable record id (stable across renames). Rows are matched to
data/products.json by the photo file name (unique per piece), so row order and
display names never matter. Fails loudly on any unmatched or ambiguous row.

    python3 scripts/import-catalog-extra.py <Amberra_catalog.csv>
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IDR_RATE = 17_900      # same rate as the sheet column "Цена IDR (×17 900)"
IDR_STEP = 50_000      # sheet rounds to the nearest 50,000 rupiah


def photo_base(s: str) -> str:
    b = re.sub(r"\.(jpe?g|webp|png)$", "", s.strip().split("/")[-1].split("?")[0])
    return re.sub(r"-u(-m|bs)?$|-c\d*$", "", b)


def idr(usd: float) -> int:
    return round(usd * IDR_RATE / IDR_STEP) * IDR_STEP


def main(csv_path: str) -> None:
    products = json.loads((ROOT / "data" / "products.json").read_text("utf-8"))
    by_photo: dict[str, dict] = {}
    for p in products:
        k = photo_base(p["img"])
        if k in by_photo:
            sys.exit(f"duplicate photo key in products.json: {k}")
        by_photo[k] = p

    rows = list(csv.DictReader(open(csv_path, encoding="utf-8-sig")))
    out: dict[str, dict] = {}
    errors: list[str] = []
    for r in rows:
        p = by_photo.get(photo_base(r["Фото"]))
        if not p:
            errors.append(f"no product for photo {r['Фото']}")
            continue
        usd = float(r["Цена $ (учёт, черновик)"])
        sheet_idr = int(re.sub(r"\D", "", r["Цена IDR (×17 900)"]))
        if int(usd) != int(p["price"]):
            errors.append(f"price differs {p['name']}: site {p['price']} sheet {usd}")
        if idr(usd) != sheet_idr:
            errors.append(f"IDR rule differs {p['name']}: {idr(usd)} vs sheet {sheet_idr}")
        stock = int(re.sub(r"\D", "", r["В наличии, шт"]) or 0)
        out[p["rec"]] = {"family": r["Name EN"].strip(), "stock": stock, "sku": r["Артикул"].strip()}
    if len(out) != len(products):
        errors.append(f"matched {len(out)} of {len(products)} products")
    if errors:
        sys.exit("\n".join(errors))
    dest = ROOT / "data" / "catalog-extra.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"ok: {len(out)} pieces -> {dest.relative_to(ROOT)}")


if __name__ == "__main__":
    main(sys.argv[1])
