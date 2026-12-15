"""Pan-European academic metadata and public employer vacancy boards."""
from __future__ import annotations

import csv
import html
import io
import json
import logging
import re
import time
from collections import Counter

import requests

import db
import research
from assessment import RESEARCH, assess
from config import SCRAPER_DIR
from extract import closing_date_for, html_to_text, parse_datetime

log = logging.getLogger(__name__)
UK_EU = json.loads((SCRAPER_DIR.parent / "src/lib/uk-eu.json").read_text())
POSITIONS = "https://stillopen.org/stillopen-dataset-positions.csv"
BOARDS = {
    "eurofins": "Eurofins", "abbvie": "AbbVie", "psicro": "PSICRO", "ergomed": "Ergomed",
    "devoteam": "Devoteam", "playtech": "Playtech", "evolution": "Evolution",
}
API = "https://api.smartrecruiters.com/v1/companies/{}/postings"


def positions(content, closed=None):
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
    required = {"status", "id", "country", "ad_url", "title", "employer", "deadline", "position"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Unrecognised academic dataset")
    today = db.utc_now().date()
    for row in reader:
        country = row["country"]
        if row["status"] == "closed" and row.get("id") and closed is not None:
            closed.add(row["id"])
        if country not in UK_EU.values() or row["status"] != "open":
            continue
        deadline = parse_datetime(row["deadline"])
        if row["deadline"] and (not deadline or deadline.date() < today):
            continue
        link = row["ad_url"]
        if not research.https_url(link):
            link = row.get("employer_url")
        if not research.https_url(link) or not all(row.get(k) for k in ("id", "title", "employer")):
            continue
        details = [row[k] for k in ("disciplines", "programme", "period", "salary", "contract", "hours") if row.get(k)]
        text = " · ".join(details)
        yield {
            "source": "Still Open", "externalId": row["id"], "employer": row["employer"],
            "title": row["title"], "url": link, "countries": [country],
            "location": ", ".join(filter(None, [row.get("city"), country])),
            "firstPublishedAt": parse_datetime(row.get("posted")), "closingDate": deadline,
            "descriptionText": text, "descriptionHtml": "<p>" + html.escape(text) + "</p>",
            "doctoralFeed": "phd" in row["position"].split(";"),
        }


def retire_missing(database, scope, seen):
    # Only call after a complete, validated snapshot. Retain IDs for saved jobs.
    missing = {**scope, "externalId": {"$nin": list(seen)}, "stale": {"$ne": True}}
    database.jobs.update_many(missing, {"$inc": {"misses": 1}})
    database.jobs.update_many({**missing, "misses": {"$gte": 2}}, {"$set": {"stale": True}})


def academic(database, session):
    response = session.get(POSITIONS, timeout=45)
    response.raise_for_status()
    closed = set()
    records = research.prepare(positions(response.content, closed))
    if not records:
        raise ValueError("Empty academic dataset")
    added = research.save(database, records)
    seen = {r["externalId"] for r in records}
    if closed - seen:
        database.jobs.update_many({"source": "Still Open", "externalId": {"$in": list(closed - seen)}},
                                  {"$set": {"stale": True}})
    retire_missing(database, {"source": "Still Open"}, seen)
    return {"status": "ok", "matched": len(records), "added": added,
            "countries": dict(Counter(r["countries"][0] for r in records))}


def smart_pages(session, board, code):
    offset = 0
    seen = set()
    total = None
    while True:
        time.sleep(0.35)
        response = session.get(API.format(board), params={"country": code, "offset": offset, "limit": 100}, timeout=25)
        response.raise_for_status()
        page = response.json()
        rows = page.get("content")
        if total is None:
            total = page.get("totalFound")
        if not isinstance(rows, list) or type(total) is not int or page.get("totalFound") != total:
            raise ValueError("Unexpected or changing posting count")
        for ad in rows:
            key = ad.get("id")
            if (not re.fullmatch(r"\d+", str(key)) or key in seen or not (ad.get("name") or "").strip()
                    or (ad.get("location") or {}).get("country") != code):
                raise ValueError("Invalid posting or repeated page")
            seen.add(key)
            yield ad
        offset += len(rows)
        if offset == total:
            return
        if not rows or offset > total:
            raise ValueError("Incomplete board")


def smart_item(board, code, ad, markup=""):
    location = ad["location"]
    text = html_to_text(markup)
    country = UK_EU[code]
    return {
        "source": "SmartRecruiters", "board": board, "externalId": f"{board}/{ad['id']}",
        "title": ad["name"].strip(), "employer": (ad.get("company") or {}).get("name") or board,
        "url": f"https://jobs.smartrecruiters.com/{board}/{ad['id']}",
        "countries": [country], "location": location.get("fullLocation") or country,
        "firstPublishedAt": parse_datetime(ad.get("releasedDate")), "closingDate": closing_date_for({}, text),
        "descriptionText": text, "descriptionHtml": markup,
    }


def smart_details(session, board, key):
    time.sleep(0.35)
    response = session.get(f"{API.format(board)}/{key}", timeout=20)
    if response.status_code in (404, 410):
        return None
    response.raise_for_status()
    data = response.json()
    if data.get("active") is False:
        return None
    sections = data["jobAd"]["sections"]
    return "\n".join((sections.get(k) or {}).get("text") or ""
                     for k in ("jobDescription", "qualifications", "additionalInformation"))


def country_records(database, session, board, code):
    scope = {"source": "SmartRecruiters", "board": board, "countries": UK_EU[code]}
    cached = {row["externalId"]: row for row in database.jobs.find(
        scope, ["externalId", "descriptionHtml", "firstPublishedAt", "title"])}
    candidates = []
    seen = set()
    for ad in smart_pages(session, board, code):
        seen.add(f"{board}/{ad['id']}")
        labels = assess(ad["name"], "")
        if labels["fields"] or labels["kind"] == "phd" or RESEARCH.search(ad["name"]):
            candidates.append((labels["lifePriority"], ad))
    # Bound detail traffic per country. On later runs fill in remaining descriptions.
    budget = 12
    withdrawn = []
    rows = []
    for _, ad in sorted(candidates, key=lambda item: item[0]):
        key = f"{board}/{ad['id']}"
        old = cached.get(key, {})
        markup = ""
        if old.get("firstPublishedAt") == parse_datetime(ad.get("releasedDate")) and old.get("title") == ad["name"].strip():
            markup = old.get("descriptionHtml") or ""
        if not markup and budget:
            budget -= 1
            try:
                markup = smart_details(session, board, ad["id"])
            except (requests.RequestException, KeyError, ValueError):
                log.warning("Detail unavailable for %s, keeping the board listing", key)
            if markup is None:
                withdrawn.append(key)
                continue
        rows.append(smart_item(board, code, ad, markup))
    records = research.prepare(rows)
    added = research.save(database, records)
    if withdrawn:
        database.jobs.update_many({**scope, "externalId": {"$in": withdrawn}}, {"$set": {"stale": True}})
    # Only absence from the complete inventory counts as a miss. Running out of
    # detail budget or a temporary error cannot retire an existing vacancy.
    retire_missing(database, scope, seen)
    return len(records), added


def smart(database, session, board):
    counts, failures = {}, {}
    added = 0
    for code, country in UK_EU.items():
        try:
            count, new = country_records(database, session, board, code)
            counts[country] = count
            added += new
        except (requests.RequestException, KeyError, ValueError, TypeError) as exc:
            log.warning("%s %s skipped: %s", board, country, exc)
            failures[country] = str(exc)
    return {"status": "partial" if failures else "ok", "countries": counts,
            "failedCountries": failures, "matched": sum(counts.values()), "added": added}
