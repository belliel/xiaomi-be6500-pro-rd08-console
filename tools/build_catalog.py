#!/usr/bin/env python3
"""Compile this router's English translation table into a LuCI LMO catalog."""

import argparse
import csv
import re
import struct
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "router/rd08-ui-en/catalog/base.en.lmo"


def build_catalog(table):
    strings = bytearray()
    index = {}
    codes = set()
    reader = csv.DictReader(table, delimiter="\t")
    if reader.fieldnames != ["key", "error_code", "english"]:
        raise ValueError("Expected the columns key, error_code and english")
    for row in reader:
        if None in row or not (row["english"] or "").strip():
            raise ValueError(f"Invalid translation on line {reader.line_num}")
        if not re.fullmatch(r"[0-9A-Fa-f]{8}", row["key"]):
            raise ValueError(f"Invalid translation key: {row['key']!r}")
        key = int(row["key"], 16)
        if key in index:
            raise ValueError(f"Duplicate translation key: {row['key']}")
        if code := row["error_code"]:
            if not re.fullmatch(r"[1-9][0-9]*", code) or code in codes:
                raise ValueError(f"Invalid or duplicate error code: {code}")
            codes.add(code)
        value = row["english"].encode("utf-8")
        index[key] = (len(strings), len(value))
        strings.extend(value)
        strings.extend(bytes(-len(strings) % 4))

    index_offset = len(strings)
    for key, (offset, length) in sorted(index.items()):
        # This version of LuCI stores singular messages with a form count of 1.
        strings.extend(struct.pack(">IIII", key, 1, offset, length))
    strings.extend(struct.pack(">I", index_offset))
    return strings


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify the committed catalog without writing it")
    args = parser.parse_args()
    with (ROOT / "translations/en.tsv").open(encoding="utf-8", newline="") as table:
        catalog = build_catalog(table)
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != catalog:
            raise SystemExit("Catalog out of date. Run python3 tools/build_catalog.py")
    else:
        OUTPUT.write_bytes(catalog)
