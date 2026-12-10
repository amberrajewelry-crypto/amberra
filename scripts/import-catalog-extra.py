#!/usr/bin/env python3
"""Import the inventory sheet (Amberra_catalog.csv) into data/catalog-extra.json.

Keyed by Airtable record id (stable across renames). Rows are matched to
data/products.json by the photo file name (unique per piece), so row order and
display names never matter. Fails loudly on any unmatched or ambiguous row.

Stock and sizes are NOT taken from the sheet column «В наличии, шт» (it also counts pieces in
Russia). The sheet only gives the inventory ids («ID в учёте»); stock/sizes are then computed
from inventory.csv by sync-stock.py (Bali only).

    python3 scripts/import-catalog-extra.py <Amberra_catalog.csv> <inventory.csv>
"""
from __future__ import annotations

import csv
import json
import re
import importlib.util
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IDR_RATE = 17_900      # same rate as the sheet column "Цена IDR (×17 900)"
IDR_STEP = 50_000      # sheet rounds to the nearest 50,000 rupiah
INV_ID = re.compile(r"[A-Z]\d{3}")


def load_sync():
    spec = importlib.util.spec_from_file_location("sync_stock", ROOT / "scripts" / "sync-stock.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def photo_base(s: str) -> str:
    b = re.sub(r"\.(jpe?g|webp|png)$", "", s.strip().split("/")[-1].split("?")[0])
    return re.sub(r"-u(-m|bs)?$|-c\d*$", "", b)


def idr(usd: float) -> int:
    return round(usd * IDR_RATE / IDR_STEP) * IDR_STEP


def main(csv_path: str, inventory_path: str) -> None:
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
        ids = INV_ID.findall(r["ID в учёте"])
        if not ids:
            errors.append(f"no inventory ids for {p['name']}")
        out[p["rec"]] = {"family": r["Name EN"].strip(), "stock": 0,
                         "sku": r["Артикул"].strip(), "inv": ids}
    if len(out) != len(products):
        errors.append(f"matched {len(out)} of {len(products)} products")
    if errors:
        sys.exit("\n".join(errors))
    sync = load_sync()
    _, sync_errors = sync.apply(out, sync.load_inventory(inventory_path))
    if sync_errors:
        sys.exit("\n".join(sync_errors))
    dest = ROOT / "data" / "catalog-extra.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"ok: {len(out)} pieces -> {dest.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
