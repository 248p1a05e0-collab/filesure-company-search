"""Build data/companies.json from the FileSure company list.

Keeps the page dependency-free: the search index ships as static JSON.

    python3 tools/build_data.py
"""
from __future__ import annotations

import csv
import json
import os
import re
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "data", "companies.csv")
OUT = os.path.join(ROOT, "data", "companies.json")

SUFFIXES = {
    "private", "pvt", "limited", "ltd", "llp", "plc", "india", "the",
    "and", "&", "co", "company", "corporation", "corp", "incorporated", "inc",
}


def fold(text: str) -> str:
    """Lowercase, strip accents and punctuation, collapse whitespace."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower()
    text = re.sub(r"[^a-z0-9 ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def tokens(text: str) -> list[str]:
    return [t for t in fold(text).split() if t and t not in SUFFIXES]


def main() -> None:
    with open(SRC, encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))

    companies = []
    for row in rows:
        name = row["name"].strip()
        old = (row.get("old_name") or "").strip()
        number = row["company_number"].strip()
        companies.append(
            {
                "n": number,
                "name": name,
                "old": old,
                "state": row["state"].strip(),
                "inc": row["incorporated"].strip(),
                "status": row["status"].strip(),
                "capital": int(row.get("paid_up_capital_inr") or 0),
                # precomputed search keys, so the page does no work at load
                "key": fold(name),
                "tokens": tokens(name),
                "oldKey": fold(old),
                "oldTokens": tokens(old),
                "num": re.sub(r"[^A-Z0-9]", "", number.upper()),
            }
        )

    companies.sort(key=lambda c: c["name"])
    payload = {
        "generated_from": "companies.csv",
        "count": len(companies),
        "companies": companies,
    }
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {OUT} with {len(companies)} companies")


if __name__ == "__main__":
    main()
