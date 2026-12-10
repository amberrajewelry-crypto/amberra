#!/usr/bin/env python3
"""Recompute stock and sizes in data/catalog-extra.json from Evgenia's inventory.csv.

Every site piece keeps its inventory ids in catalog-extra.json ("inv": ["D001", "A043"]).
A piece counts only if it is physically on Bali and for sale:
    Статус == «в наличии»  and  Где == «у Евгении» or starts with «Бали».
Russia (yoga centre), «уточнить», gifts, sold, defective pieces are never counted.

    python3 scripts/sync-stock.py <inventory.csv>           # write
    python3 scripts/sync-stock.py <inventory.csv> --check   # show changes, exit 1 if any
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTRA = ROOT / "data" / "catalog-extra.json"
IN_STOCK = "в наличии"
BALI_HOLDER = "у Евгении"
BALI_PREFIX = "Бали"
ADJUSTABLE = {"б/р", "бр", "безразмерное"}


def on_bali(row: dict) -> bool:
    where = row["Где"].strip()
    return row["Статус"].strip() == IN_STOCK and (
        where == BALI_HOLDER or where.startswith(BALI_PREFIX))


def norm_size(v: str) -> str | None:
    s = (v or "").strip().lower()
    if not s:
        return None
    if s in ADJUSTABLE:
        return "adjustable"
    try:
        f = float(s.replace(",", "."))
    except ValueError:
        return None
    return str(int(f)) if f.is_integer() else str(f)


def size_key(s: str) -> float:
    return -1.0 if s == "adjustable" else float(s)


def load_inventory(path: str) -> dict[str, dict]:
    return {r["ID"].strip(): r for r in csv.DictReader(open(path, encoding="utf-8-sig"))
            if r["ID"].strip()}


def apply(extra: dict[str, dict], inv: dict[str, dict]) -> tuple[list[str], list[str]]:
    """Update extra in place. Returns (changes, errors)."""
    changes: list[str] = []
    errors: list[str] = []
    for rec, e in extra.items():
        ids = e.get("inv")
        if not ids:
            errors.append(f"{rec} {e.get('family')}: no inventory ids")
            continue
        unknown = [i for i in ids if i not in inv]
        if unknown:
            errors.append(f"{rec} {e.get('family')}: ids not in inventory {unknown}")
            continue
        here = [inv[i] for i in ids if on_bali(inv[i])]
        stock = len(here)
        sizes = sorted({s for s in (norm_size(r["Размер"]) for r in here) if s}, key=size_key)
        old = (e.get("stock"), e.get("sizes"))
        e["stock"] = stock
        if sizes:
            e["sizes"] = sizes
        else:
            e.pop("sizes", None)
        if old != (e["stock"], e.get("sizes")):
            changes.append(f"{e.get('family')} {e.get('sku')}: stock {old[0]}->{stock}, "
                           f"sizes {old[1]}->{e.get('sizes')}")
    return changes, errors


def main(argv: list[str]) -> None:
    if not argv or argv[0].startswith("-"):
        sys.exit(__doc__)
    check = "--check" in argv
    extra = json.loads(EXTRA.read_text("utf-8"))
    changes, errors = apply(extra, load_inventory(argv[0]))
    if errors:
        sys.exit("\n".join(errors))
    print("\n".join(changes) or "no changes")
    in_stock = sum(1 for e in extra.values() if e["stock"] > 0)
    print(f"{len(extra)} pieces, {in_stock} on Bali, {len(changes)} changed")
    if check:
        sys.exit(1 if changes else 0)
    EXTRA.write_text(json.dumps(extra, ensure_ascii=False, indent=1) + "\n", "utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
