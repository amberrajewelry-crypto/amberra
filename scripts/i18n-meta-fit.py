#!/usr/bin/env python3
"""Fit translated <title> / meta description into search-snippet length.

Usage: python3 scripts/i18n-meta-fit.py [lang ...] [--dry-run] [--threads 3]

Reads every indexable EN page, takes its title and description (the same keys
build-i18n.mjs uses), and checks the translation in data/i18n/<lang>.json.
Length is weighted like Google's pixel limit: CJK/Hangul/fullwidth chars = 2.
Out-of-range values (or missing ones) are rewritten by the local `claude -p`
(subscription, never a paid API), validated, and merged back.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
I18N = ROOT / "data" / "i18n"
LANGS = ["ru", "de", "fr", "es", "it", "pt", "tr", "id", "ar", "hi", "ka", "ja", "ko", "zh"]
LANG_NAMES = {
    "ru": "Russian", "de": "German", "fr": "French", "es": "Spanish (neutral)",
    "it": "Italian", "pt": "Portuguese (Brazilian)", "tr": "Turkish", "id": "Indonesian",
    "ar": "Arabic", "hi": "Hindi", "ka": "Georgian", "ja": "Japanese", "ko": "Korean",
    "zh": "Simplified Chinese",
}
TITLE_MAX = 60
DESC_MIN, DESC_MAX = 120, 158
# Accepted after rewrite (same bounds as scripts/full-audit.mjs).
TITLE_OK_MAX = 62
DESC_OK_MIN, DESC_OK_MAX = 110, 165
BATCH = 40
ROUNDS = 3
CALL_TIMEOUT_S = 900
WIDE = re.compile(r"[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-￯]")
SKIP_DIRS = set(LANGS) | {"node_modules", "Users", "graphify-out"}
lock = threading.Lock()


def wlen(s: str) -> int:
    return len(s) + len(WIDE.findall(s))


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


PROTECTED_NUM = re.compile(
    r"\$\s?\d[\d,.]*|\d+(?=\s?(?:cm|mm|k\b|g\b|%|US\b|EU\b))|\b\d{3,}\b(?!\s*million)")


def numbers_kept(en: str, v: str) -> bool:
    """Prices, sizes, 925, 18k must survive; spelled ages ("40 million") may be localized."""
    flat = re.sub(r"(?<=\d)[,.\s](?=\d{3}(?!\d))", "", v)
    return all(re.sub(r"\D", "", n) in flat for n in PROTECTED_NUM.findall(en))


@dataclass(frozen=True)
class Item:
    key: str
    kind: str  # "title" | "desc"


def redirect_sources() -> set[str]:
    cfg = json.loads((ROOT / "vercel.json").read_text())
    return {r["source"].strip("/") for r in cfg.get("redirects", [])}


def en_items() -> list[Item]:
    files = subprocess.run(["git", "ls-files", "*.html"], cwd=ROOT, capture_output=True,
                           text=True, check=True).stdout.split()
    redirected = redirect_sources()
    items: dict[str, Item] = {}
    for rel in files:
        p = Path(rel)
        if p.parts[0] in SKIP_DIRS or p.name.startswith("google"):
            continue
        if str(p.with_suffix("")) in redirected:
            continue
        h = (ROOT / p).read_text(errors="ignore")
        if re.search(r'name="robots"[^>]*noindex', h):
            continue
        t = re.search(r"<title[^>]*>([^<]*)</title>", h)
        d = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', h)
        if t and norm(t.group(1)):
            items.setdefault(norm(t.group(1)), Item(norm(t.group(1)), "title"))
        if d and norm(d.group(1)):
            items.setdefault(norm(d.group(1)), Item(norm(d.group(1)), "desc"))
    return list(items.values())


def ok(item: Item, en: str, v: object) -> bool:
    if not isinstance(v, str) or not v.strip():
        return False
    n = wlen(v)
    if item.kind == "title" and n > TITLE_OK_MAX:
        return False
    if item.kind == "desc" and not DESC_OK_MIN <= n <= DESC_OK_MAX:
        return False
    if not numbers_kept(en, v):
        return False
    return en.count("AMBERRA") <= v.upper().count("AMBERRA")


def call_claude(prompt: str) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        r = subprocess.run(["claude", "-p", "--output-format", "text", "--allowedTools", ""],
                           input=prompt, capture_output=True, text=True,
                           timeout=CALL_TIMEOUT_S, cwd=tmp)
    return r.stdout


def parse_json(text: str) -> dict:
    s, e = text.find("{"), text.rfind("}")
    if s < 0 or e < 0:
        return {}
    try:
        return json.loads(text[s:e + 1])
    except json.JSONDecodeError:
        return {}


def prompt_for(lang: str, batch: list[Item], cur: dict, feedback: dict[str, str]) -> str:
    rows = []
    for i, it in enumerate(batch):
        rule = (f"max {TITLE_MAX}" if it.kind == "title" else f"{DESC_MIN}-{DESC_MAX}")
        row = {"id": str(i), "type": it.kind, "length": rule, "en": it.key,
               "current": cur.get(it.key, "")}
        if it.key in feedback:
            row["previous_attempt_problem"] = feedback[it.key]
        rows.append(row)
    return (
        f"You are a native {LANG_NAMES[lang]} SEO copywriter for AMBERRA, a luxury brand of "
        "handmade 925 sterling silver jewelry with natural amber (designed in Bali, crafted by "
        "our artisans).\n"
        f"For each item write the {LANG_NAMES[lang]} page <title> or meta description.\n"
        "Rules:\n"
        "- Same meaning as `en`; no new facts, claims, prices or promises. Keep every number.\n"
        "- Keep AMBERRA (uppercase Latin) and product names exactly as in `en` (Latin).\n"
        "- Length is counted in characters, where each CJK/Hangul/fullwidth character counts "
        "as 2. It MUST fit `length`.\n"
        "- Titles: shorten by dropping secondary words; keep '| AMBERRA' or '— AMBERRA' tail.\n"
        "- Descriptions: complete sentences, natural, no ellipsis, no emoji.\n"
        "- `current` is the existing translation; improve it, keep its terminology.\n"
        'Return ONLY JSON: {"<id>": "<text>", ...}\n\n'
        + json.dumps(rows, ensure_ascii=False, indent=1)
    )


def fit_lang(lang: str, items: list[Item], dry: bool, threads: int) -> tuple[int, int]:
    path = I18N / f"{lang}.json"
    cur = json.loads(path.read_text())
    todo = [it for it in items if not ok(it, it.key, cur.get(it.key))]
    print(f"{lang}: {len(todo)} to fit of {len(items)}", flush=True)
    if dry or not todo:
        return len(todo), 0
    fixed = 0
    feedback: dict[str, str] = {}
    for rnd in range(ROUNDS):
        batches = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]

        def run(batch: list[Item]) -> list[Item]:
            res = parse_json(call_claude(prompt_for(lang, batch, cur, feedback)))
            bad = []
            for i, it in enumerate(batch):
                v = res.get(str(i))
                v = v.strip() if isinstance(v, str) else v
                if ok(it, it.key, v):
                    with lock:
                        cur[it.key] = v
                else:
                    if isinstance(v, str):
                        feedback[it.key] = f"was {wlen(v)} weighted chars or lost a number: {v}"
                    bad.append(it)
            return bad

        with ThreadPoolExecutor(threads) as ex:
            left = [it for b in ex.map(run, batches) for it in b]
        fixed += len(todo) - len(left)
        with lock:
            path.write_text(json.dumps(cur, ensure_ascii=False, indent=1) + "\n")
        print(f"  {lang} round {rnd + 1}: fixed {len(todo) - len(left)}, left {len(left)}",
              flush=True)
        todo = left
        if not todo:
            break
    for it in todo:
        print(f"  {lang} UNFIT [{it.kind}] {it.key[:70]}")
    return len(todo), fixed


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("langs", nargs="*", default=LANGS)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--threads", type=int, default=3)
    a = ap.parse_args()
    items = en_items()
    print(f"EN keys: {len(items)} (titles {sum(i.kind == 'title' for i in items)})")
    left_total = 0
    for lang in a.langs:
        left, _ = fit_lang(lang, items, a.dry_run, a.threads)
        left_total += left
    return 1 if left_total and not a.dry_run else 0


if __name__ == "__main__":
    sys.exit(main())
