#!/usr/bin/env python3
"""
sync_smart_search.py -- copy the shared smart search into every page that uses it.

    python3 sync_smart_search.py          # copy squarespace/smart_search.js into the pages below
    python3 sync_smart_search.py --check  # only report pages whose copy is out of date (exit 1 if any)

squarespace/smart_search.js is the one place the search lives (color words, synonyms, scoring).
Each page carries a copy between its "IP SMART SEARCH" marker lines, because each page is
published as one self-contained file. Edit smart_search.js, run this, then publish the pages
(Digital Print repo: python3 scripts/publish_squarespace_pages.py apparel-catalog product-detail
mockup-studio estimator). The site header's search gets the color words through
scripts/build_search_index.py in the Digital Print repo, which reads COLOR_WORDS from the same file.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "squarespace" / "smart_search.js"
START, END = "/* ==== IP SMART SEARCH (shared) ====", "/* ==== END IP SMART SEARCH ==== */"
DP = Path.home() / "Developer" / "Ink Pusher Digital Print"
# page, and where to put the copy the first time (it goes just before this line)
TARGETS = [
    (HERE / "squarespace" / "apparel_catalog.html", "// ---------- Search autocomplete ----------"),
    (HERE / "squarespace" / "product_detail.html", "// ---------- Search: the catalog page's sidebar search, ported ----------"),
    (HERE / "squarespace" / "mockup_generator_v2_3.html", "function filterProducts(query){"),
    (DP / "apparel" / "estimator.js", "/* ================= CONFIG (shop-specific) ================= */"),
]


def main():
    check = "--check" in sys.argv
    block = SRC.read_text(encoding="utf-8").strip()
    assert block.startswith(START) and block.endswith(END), "smart_search.js lost its marker lines"
    stale = []
    for path, anchor in TARGETS:
        if not path.exists():
            print(f"  (skipped, not on this computer: {path})")
            continue
        s = path.read_text(encoding="utf-8")
        if START in s:
            a, b = s.index(START), s.index(END) + len(END)
            new = s[:a] + block + s[b:]
        else:
            assert s.count(anchor) == 1, f"{path.name}: can't find where to put it ({anchor!r})"
            new = s.replace(anchor, block + "\n\n" + anchor)
        if new != s:
            stale.append(path.name)
            if not check:
                path.write_text(new, encoding="utf-8")
    if check:
        print("out of date: " + ", ".join(stale) if stale else "all copies match smart_search.js")
        sys.exit(1 if stale else 0)
    print("updated: " + ", ".join(stale) if stale else "nothing to update")


if __name__ == "__main__":
    main()
