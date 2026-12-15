"""Check official scholarship pages without changing the catalogue."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from urllib.parse import urlsplit

import requests

from config import DATA_DIR, SCRAPER_DIR, USER_AGENT

TITLE = re.compile(r"<title\b[^>]*>(.*?)</title>", re.I | re.S)
MISSING = re.compile(r"\b404\b|page (?:not found|does not exist)|^not found\b|^gone$", re.I)
BLOCKED = re.compile(r"just a moment|access denied|verify (?:that )?you|robot check|captcha", re.I)


def classify(status: int, url: str, title: str) -> str:
    if BLOCKED.search(title):
        return "review"
    if status in (404, 410):
        return "broken"
    if status != 200 or urlsplit(url).scheme != "https":
        return "review"
    if MISSING.search(title) or re.search(r"/(?:404|page-not-found)/?$", urlsplit(url).path, re.I):
        return "broken"
    return "reachable" if title else "review"


def check(url: str) -> dict:
    try:
        with requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=(6, 12), stream=True) as res:
            # Just the page head. Avoid downloading large documents or embedded data.
            head = bytearray()
            for chunk in res.iter_content(32768):
                head.extend(chunk)
                if b"</title>" in head.lower() or len(head) >= 262144:
                    break
            match = TITLE.search(head.decode("utf-8", errors="replace"))
            title = " ".join(unescape(match[1]).split())[:250] if match else ""
            return dict(result=classify(res.status_code, res.url, title), status=res.status_code,
                        destination=res.url, title=title)
    except requests.RequestException as err:
        return dict(result="review", error=str(err))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--strict", action="store_true", help="Also fail for inconclusive checks")
    args = parser.parse_args()
    entries = json.loads((SCRAPER_DIR.parent / "data/scholarships.json").read_text())
    if not entries:
        raise ValueError("Empty scholarship file")
    urls = list(dict.fromkeys(entry["url"] for entry in entries))
    with ThreadPoolExecutor(max_workers=4) as pool:
        checks = dict(zip(urls, pool.map(check, urls)))
    rows = [dict(slug=e["slug"], url=e["url"], **checks[e["url"]]) for e in entries]
    DATA_DIR.mkdir(exist_ok=True)
    report = DATA_DIR / "scholarship-links.json"
    report.write_text(json.dumps({"checkedAt": datetime.now(timezone.utc).isoformat(), "links": rows},
                                 indent=2, ensure_ascii=False))
    for row in rows:
        if row["result"] != "reachable":
            print(row["result"], row["slug"], row.get("status", row.get("error")), row.get("title", ""))
    counts = Counter(row["result"] for row in rows)
    print(dict(counts), report)
    return int(bool(counts["broken"] or (args.strict and counts["review"])))


if __name__ == "__main__":
    raise SystemExit(main())
