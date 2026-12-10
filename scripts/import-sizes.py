#!/usr/bin/env python3
"""Add in-stock sizes from the inventory sheet to data/catalog-extra.json.

Each site piece = one row of Amberra_catalog.csv ("ID в учёте" lists inventory ids D001, A043…).
Those ids are looked up in Amberra_inventory_цены.xlsx (sheet «Изделия», columns «Размер»,
«Статус»); only pieces «в наличии» count. Result per Airtable record:
    "sizes": ["17", "18.5"]   ring inner diameter mm (RU) / bracelet or chain length cm
    "sizes": ["adjustable"]   ring marked «б/р» (one size)
    no key                    size unknown in the sheet -> site shows "size on request"

    python3 scripts/import-sizes.py <Amberra_catalog.csv> <Amberra_inventory_цены.xlsx>
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "data" / "catalog-extra.json"
IN_STOCK = "в наличии"
ADJUSTABLE = {"б/р", "бр", "безразмерное"}
ID_RE = re.compile(r"[A-Z]\d{3}")
COL_ID, COL_SIZE, COL_STATUS = 0, 8, 15


def photo_base(s: str) -> str:
    b = re.sub(r"\.(jpe?g|webp|png)$", "", s.strip().split("/")[-1].split("?")[0])
    return re.sub(r"-u(-m|bs)?$|-c\d*$", "", b)


def norm_size(v: object) -> str | None:
    s = str(v or "").strip().lower()
    if not s or s == "none":
        return None
    if s in ADJUSTABLE:
        return "adjustable"
    s = s.replace(",", ".")
    try:
        f = float(s)
    except ValueError:
        return None
    return str(int(f)) if f.is_integer() else str(f)


def main(csv_path: str, xlsx_path: str) -> None:
    ws = openpyxl.load_workbook(xlsx_path, read_only=True, data_only=True)["Изделия"]
    inv = {r[COL_ID]: r for r in ws.iter_rows(min_row=2, values_only=True) if r[COL_ID]}
    products = json.loads((ROOT / "data" / "products.json").read_text("utf-8"))
    by_photo = {photo_base(p["img"]): p for p in products}
    extra = json.loads(EXTRA.read_text("utf-8"))
    errors: list[str] = []
    with_sizes = 0
    for row in csv.DictReader(open(csv_path, encoding="utf-8-sig")):
        p = by_photo.get(photo_base(row["Фото"]))
        if not p or p["rec"] not in extra:
            errors.append(f"no product for photo {row['Фото']}")
            continue
        sizes: set[str] = set()
        for i in ID_RE.findall(row["ID в учёте"]):
            r = inv.get(i)
            if r is None:
                errors.append(f"{i} not in inventory ({row['Фото']})")
                continue
            if str(r[COL_STATUS] or "").strip() != IN_STOCK:
                continue
            s = norm_size(r[COL_SIZE])
            if s:
                sizes.add(s)
        x = extra[p["rec"]]
        x.pop("sizes", None)
        if sizes:
            x["sizes"] = sorted(sizes, key=lambda s: (s == "adjustable", float(s) if s != "adjustable" else 0))
            with_sizes += 1
    if errors:
        sys.exit("\n".join(errors))
    EXTRA.write_text(json.dumps(extra, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(f"ok: sizes for {with_sizes} pieces -> {EXTRA.relative_to(ROOT)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
