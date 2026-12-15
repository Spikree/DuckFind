"""Greenhouse source. Run through collect.py to share the local collection lock."""

from __future__ import annotations

import json
import logging
import time
from contextlib import closing
from typing import Any, Dict, List, Optional

import requests
from pymongo.database import Database

import db as store
from config import (
    DATA_DIR,
    DELAY_BETWEEN_BOARDS_SECONDS,
    MAX_NEW_BOARDS_PER_RUN,
    SEEDS_FILE,
)
from discovery import TOKEN_PATTERN, discover_tokens
from extract import extract_company, extract_jobs
from greenhouse import fetch_board, fetch_jobs
from net import make_session
from sponsors import SponsorRegister

log = logging.getLogger("scraper")


def load_seeds() -> Dict[str, Dict[str, Any]]:
    """Map board tokens to their optional name, application link and sponsor overrides."""
    seeds = json.loads(SEEDS_FILE.read_text())
    if not isinstance(seeds, list) or not seeds:
        raise ValueError("Expected a non-empty seed list")
    boards = {}
    for seed in seeds:
        token = seed.get("token") if isinstance(seed, dict) else None
        if not isinstance(token, str) or not TOKEN_PATTERN.fullmatch(token) or token in boards:
            raise ValueError(f"Invalid or duplicate seed token: {token}")
        if not isinstance(seed.get("useGreenhouseForm", False), bool):
            raise ValueError(f"Invalid useGreenhouseForm for {token}")
        if "name" in seed and (not isinstance(seed["name"], str) or not seed["name"].strip()):
            raise ValueError(f"Invalid name for {token}")
        aliases = seed.get("sponsorAliases", [])
        if not isinstance(aliases, list) or any(not isinstance(a, str) or not a.strip() for a in aliases):
            raise ValueError(f"Invalid sponsor aliases for {token}")
        boards[token] = seed
    return boards


def scrape_board(
    db: Database,
    session: requests.Session,
    token: str,
    seed: Dict[str, Any],
    register: Optional[SponsorRegister],
    known: bool,
    stats: Dict[str, int],
) -> None:
    now = store.utc_now()
    board = fetch_board(session, token)
    if board is None:
        if known:
            removed = store.remove_company_jobs(db, token, now)
            stats["removed"] += removed
            log.warning("%s: board no longer exists, removed %d jobs", token, removed)
        if seed:
            raise ValueError(f"Seed board {token} has closed. Check seeds.json")
        return

    jobs = extract_jobs(fetch_jobs(session, token))
    company = extract_company(token, board, job_count=len(jobs), name_override=seed.get("name"))
    if seed.get("useGreenhouseForm"):
        # Some custom career sites return 404 even for currently published jobs.
        company.board_url = f"https://job-boards.greenhouse.io/embed/job_board?for={token}"
        for job in jobs:
            job.url = f"https://job-boards.greenhouse.io/embed/job_app?for={token}&token={job.greenhouse_id}"

    if register is not None:
        names: List[str] = [company.name, board.get("name") or "", *seed.get("sponsorAliases", [])]
        match = register.match(names)
        if match:
            company.sponsors_visa = True
            company.sponsor_register_name, company.sponsor_routes = match
        else:
            stats["unmatched"] += 1

    company_id, sponsors_visa = store.upsert_company(db, company, now, register is not None)
    saved, removed = store.replace_company_jobs(db, company_id, jobs, sponsors_visa, now)

    stats["boards"] += 1
    stats["jobs"] += saved
    stats["removed"] += removed
    stats["sponsors"] += int(sponsors_visa)
    log.info(
        "%s (%s): %d jobs, %d removed, sponsor=%s",
        token, company.name, saved, removed,
        (company.sponsor_register_name or "previous match") if sponsors_visa else "no",
    )


def write_snapshots(db: Database) -> None:
    """data/companies.json and data/jobs.json: a readable copy of what's in Mongo."""
    DATA_DIR.mkdir(exist_ok=True)
    for collection in ("companies", "jobs"):
        documents = list(db[collection].find())
        target = DATA_DIR / f"{collection}.json"
        temp = target.with_suffix(".json.tmp")
        temp.write_text(json.dumps(documents, default=str, indent=2, ensure_ascii=False))
        temp.replace(target)


def run_once(known_only: bool = False) -> None:
    db = store.get_database()
    with closing(db.client), make_session() as session:
        store.ensure_indexes(db)
        refresh(db, session, known_only)


def refresh(db: Database, session: requests.Session, known_only: bool, snapshots: bool = True) -> None:
    started = time.monotonic()
    seeds = load_seeds()
    known = set(store.known_board_tokens(db))

    try:
        register: Optional[SponsorRegister] = SponsorRegister.download(session)
        log.info("Sponsor register: %d organisations on job routes", len(register))
    except (requests.RequestException, RuntimeError, ValueError) as err:
        register = None
        log.error("Sponsor register unavailable, keeping previous sponsor flags: %s", err)

    stats = {"boards": 0, "jobs": 0, "removed": 0, "sponsors": 0, "unmatched": 0, "failed": 0}

    def scrape(tokens: List[str]) -> None:
        for token in tokens:
            try:
                scrape_board(db, session, token, seeds.get(token, {}), register, token in known, stats)
            except Exception:  # one bad board must not stop the run
                stats["failed"] += 1
                log.exception("%s: failed", token)
            time.sleep(DELAY_BETWEEN_BOARDS_SECONDS)

    scrape(sorted(set(seeds) | known))
    new_tokens = []
    if not known_only:
        # Discovery runs last, without the lengthy retry policy used for live boards.
        with requests.Session() as discovery_session:
            discovery_session.headers.update(session.headers)
            discovered = discover_tokens(discovery_session)
        existing = set(db.companies.distinct("boardToken"))  # includes retired boards
        new_tokens = sorted(discovered - existing - set(seeds))[:MAX_NEW_BOARDS_PER_RUN]
        scrape(new_tokens)

    if snapshots:
        write_snapshots(db)
    log.info(
        "Done in %.0fs: %d boards (%d new tried), %d jobs saved, %d removed, %d sponsors, "
        "%d not on register, %d failed",
        time.monotonic() - started, stats["boards"], len(new_tokens), stats["jobs"],
        stats["removed"], stats["sponsors"], stats["unmatched"], stats["failed"],
    )
    if stats["failed"]:
        raise RuntimeError(f"{stats['failed']} board refreshes failed. Review the log above.")
    if register is None:
        raise RuntimeError("Listings refreshed without a new sponsor register")


if __name__ == "__main__":
    from collect import run
    raise SystemExit(run())
