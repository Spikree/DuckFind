"""Local reads of public university vacancy feeds and Swedish JobSearch."""
from __future__ import annotations

import hashlib
import html
import logging
import re
import time
from difflib import SequenceMatcher
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qs, unquote, urlencode, urlsplit, urlunsplit
from zoneinfo import ZoneInfo

from pymongo import ReturnDocument, UpdateOne

import db
from assessment import assess
from classify import seniority_for, workplace_for
from extract import html_to_text, parse_written_date

log = logging.getLogger(__name__)

UNIVERSITIES = {
    "surrey": ("University of Surrey", "Guildford", "jobs.surrey.ac.uk", 809),
    "leeds": ("University of Leeds", "Leeds", "jobs.leeds.ac.uk", None),
    "lshtm": ("London School of Hygiene & Tropical Medicine", "London", "jobs.lshtm.ac.uk", None),
    "southampton": ("University of Southampton", "Southampton", "jobs.soton.ac.uk", 882),
    "nottingham": ("University of Nottingham", "Nottingham", "jobs.nottingham.ac.uk", 213),
}
SWEDISH_QUERIES = (
    "doktorand cancer", "doktorand mikrobiologi", "doktorand datavetenskap",
    "doktorand maskininlärning", "doktorand mjukvaruteknik", "mikrobiologi",
    "cancerforskning", "bioinformatik", "oncology", "data engineer", "dataanalytiker",
    "junior software developer",
)
JOBSEARCH = "https://jobsearch.api.jobtechdev.se/search"


def https_url(value):
    if not isinstance(value, str) or re.search(r"[\s\\]", value):
        return False
    try:
        parts = urlsplit(value)
        return parts.scheme == "https" and bool(parts.hostname) and parts.username is None
    except ValueError:
        return False


def canonical(url):
    parts = urlsplit(url)
    if parts.hostname and parts.hostname.endswith(".varbi.com"):
        match = re.search(r"/jobID:(\d+)(?:/|$)", unquote(parts.path), re.I)
        if match:
            return f"https://{parts.hostname}/jobID:{match[1]}"
    if parts.hostname == "jobs.smartrecruiters.com":
        match = re.match(r"^/([^/]+)/(\d+)(?:-|/|$)", parts.path)
        if match:
            return f"https://{parts.hostname}/{match[1].lower()}/{match[2]}"
    query = parse_qs(parts.query, keep_blank_values=True)
    params = sorted((k, v) for k, v in query.items() if not k.lower().startswith("utm_")
                    and k.lower() not in {"gh_src", "gclid", "fbclid", "trk"})
    return urlunsplit(("https", parts.netloc.lower(), parts.path, urlencode(params, doseq=True), parts.fragment))


def feed_items(content, key, doctoral=False):
    name, city, host, _ = UNIVERSITIES[key]
    # Some university feeds declare Latin-1 while actually serving UTF-8.
    if isinstance(content, bytes):
        try:
            content = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            pass
    root = ET.fromstring(content)
    if root.tag != "rss" or root.find("channel") is None:
        raise ValueError("Expected an RSS channel")
    for item in root.findall("./channel/item"):
        link = item.findtext("link") or ""
        title = html.unescape(item.findtext("title") or "").strip()
        parts = urlsplit(link)
        ref = parse_qs(parts.query).get("ref", [""])[0]
        if not title or parts.hostname != host or not re.fullmatch(r"[A-Za-z0-9_-]+", ref):
            raise ValueError(f"Unrecognised vacancy in {key} RSS")
        markup = item.findtext("description") or ""
        text = html_to_text(markup)
        date = re.search(r"Closing Date:\s*(\d{1,2} [a-zA-Z]+ \d{4})", text, re.I)
        published = item.findtext("pubDate")
        yield {
            "source": name, "externalId": ref, "employer": name,
            "title": title.removesuffix(f" ({ref})"),
            "url": f"https://{host}/Vacancy.aspx?ref={ref}",
            "location": f"{city}, UK", "countries": ["United Kingdom"],
            "firstPublishedAt": parsedate_to_datetime(published) if published else None,
            "closingDate": parse_written_date(date[1]) if date else None,
            "departments": [html.unescape(item.findtext("category"))] if item.findtext("category") else [],
            "descriptionText": text, "descriptionHtml": markup, "doctoralFeed": doctoral,
        }


def university(session, key):
    _, _, host, category = UNIVERSITIES[key]
    for suffix in (("", f"?cat={category}") if category else ("",)):
        response = session.get(f"https://{host}/RSS/rss.aspx{suffix}", timeout=20)
        response.raise_for_status()
        yield from feed_items(response.content, key, bool(suffix))


def swedish_item(ad):
    address = ad.get("workplace_address") or {}
    if ad.get("removed") or address.get("country") not in (None, "Sverige", "Sweden"):
        return None
    text = (ad.get("description") or {}).get("text") or ""
    original = ad.get("webpage_url")
    apply = (ad.get("application_details") or {}).get("url")
    if not https_url(original) or not ad.get("id"):
        raise ValueError("Missing JobSearch link or id")
    published = datetime.fromisoformat(ad["publication_date"]) if ad.get("publication_date") else None
    if published and not published.tzinfo:
        published = published.replace(tzinfo=ZoneInfo("Europe/Stockholm"))
    deadline = ad.get("application_deadline")
    return {
        "source": "Arbetsförmedlingen", "externalId": str(ad["id"]),
        "employer": (ad.get("employer") or {}).get("name"),
        "title": ad["headline"], "url": apply if https_url(apply) else original,
        "sourceUrl": original, "location": (address.get("municipality") or "Sweden"),
        "countries": ["Sweden"], "firstPublishedAt": published,
        "closingDate": datetime.strptime(deadline[:10], "%Y-%m-%d") if deadline else None,
        "descriptionText": text, "descriptionHtml": "<p>" + html.escape(text).replace("\n", "<br>") + "</p>",
    }


def sweden(session):
    # Bounded searches are partial feeds. Never close an ad just because it fell off a page.
    for query in SWEDISH_QUERIES:
        for offset in (0, 100):
            response = session.get(JOBSEARCH, params={"q": query, "limit": 100, "offset": offset}, timeout=20)
            response.raise_for_status()
            payload = response.json()
            hits = payload.get("hits")
            if not isinstance(hits, list):
                raise ValueError("Missing JobSearch hits")
            for ad in hits:
                record = swedish_item(ad)
                if record:
                    yield record
            time.sleep(0.5)
            if len(hits) < 100:
                break
        else:
            log.info("Reached the 200-result limit for %s", query)


def prepare(items):
    records = {}
    for row in items:
        if not row.get("employer") or not row.get("title") or not https_url(row.get("url")):
            raise ValueError("Incomplete record")
        text = row["descriptionText"]
        title = row["title"]
        labels = assess(title, text, row.get("doctoralFeed", False))
        if labels["kind"] == "job" and not labels["fields"]:
            continue
        row.update(labels)
        row.update(isUk="United Kingdom" in row["countries"], seniority=seniority_for(title),
                   workplace=workplace_for(row["location"], title), canonicalUrl=canonical(row["url"]))
        records[(row["source"], row["externalId"])] = row
    return list(records.values())


def similar_text(first, second):
    """Treat a missing or very short description as unknown rather than different."""
    if len(first) < 200 or len(second) < 200:
        return True
    matcher = SequenceMatcher(None, first[:3000], second[:3000], autojunk=False)
    return matcher.quick_ratio() >= 0.8 and matcher.ratio() >= 0.8


def mark_duplicates(db_handle):
    """Keep tracker IDs intact, prefer open listings and preserve the previous winner on ties."""
    rows = list(db_handle.jobs.find({}, [
        "countries", "location", "kind", "duplicateOf", "stale", "url", "closingDate",
        "title", "descriptionHash", "companyId",
    ]))
    today = db.utc_now().date()

    def place(row):
        return " ".join((row.get("location") or "").casefold().split())

    def posting(row):
        # The same employer, title, place and type. Descriptions decide whether it is a repost.
        if not (row.get("companyId") and place(row)):
            return None
        return (row["companyId"], " ".join(row["title"].casefold().split()), place(row),
                tuple(sorted(row.get("countries") or [])), row.get("kind"))

    groups = {}
    for row in rows:
        if (key := posting(row)) is not None:
            groups.setdefault(key, []).append(row["_id"])
    shared = [key for group in groups.values() if len(group) > 1 for key in group]
    texts = {}
    for start in range(0, len(shared), 500):
        for row in db_handle.jobs.find({"_id": {"$in": shared[start:start + 500]}}, ["descriptionText"]):
            texts[row["_id"]] = " ".join((row.get("descriptionText") or "").casefold().split())[:3000]

    def rank(row):
        deadline = row.get("closingDate")
        closed = bool(row.get("stale") or (deadline and deadline.date() < today))
        return closed, bool(row.get("duplicateOf")), row["_id"]

    seen = {}
    originals = {}
    updates = []
    for row in sorted(rows, key=rank):
        url = canonical(row["url"]) if https_url(row.get("url")) else None
        location = place(row)
        countries = tuple(sorted(row.get("countries") or []))
        keys = []
        if url:
            area = countries if ".varbi.com/jobID:" in url else location
            keys.append(("link", url, area, row.get("kind")))
        if row.get("descriptionHash") and row.get("companyId") and location:
            keys.append(("text", row["companyId"], row["title"].strip().casefold(), location,
                         countries, row.get("kind"), row["descriptionHash"]))
        duplicate = next((seen[key] for key in keys if key in seen), None)
        group = posting(row)
        if group in groups and len(groups[group]) > 1:
            text = texts.get(row["_id"], "")
            if duplicate is None:
                duplicate = next((winner for winner, other in originals.get(group, [])
                                  if similar_text(text, other)), None)
            if duplicate is None:
                originals.setdefault(group, []).append((row["_id"], text))
        for key in keys:
            seen.setdefault(key, duplicate or row["_id"])
        if duplicate != row.get("duplicateOf"):
            updates.append(UpdateOne({"_id": row["_id"]}, {"$set": {"duplicateOf": duplicate}}))
    if updates:
        db_handle.jobs.bulk_write(updates, ordered=False)


def save(db_handle, records):
    now = db.utc_now()
    companies = {}
    operations = []
    for record in records:
        fields = record.copy()
        name = fields.pop("employer")
        source = record["source"]
        token = "feed-" + hashlib.sha256((source + "/" + name).encode()).hexdigest()[:24]
        if token not in companies:
            companies[token] = db_handle.companies.find_one_and_update(
                {"boardToken": token},
                {"$set": {"externalSource": source, "name": name, "lastScrapedAt": now},
                 "$setOnInsert": {"createdAt": now}},
                upsert=True, return_document=ReturnDocument.AFTER, projection={"_id": 1},
            )["_id"]
        fields.update(companyId=companies[token], lastSeenAt=now, stale=False, misses=0)
        operations.append(UpdateOne(
            {"source": source, "externalId": fields["externalId"]},
            {"$set": fields, "$setOnInsert": {"createdAt": now}}, upsert=True))
    if not operations:
        return 0
    result = db_handle.jobs.bulk_write(operations, ordered=False)
    return result.upserted_count
