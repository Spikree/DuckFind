"""Run a backend collection pass, optionally skipping sources that are up to date."""
from __future__ import annotations

import argparse
import fcntl
import json
import logging
from contextlib import closing, contextmanager

from datetime import datetime, timedelta

import db
import europe
import main
import research
from config import DATA_DIR, SCRAPE_INTERVAL_HOURS
from net import make_session

log = logging.getLogger("collect")
SOURCES = ("academic", *research.UNIVERSITIES, "sweden", *europe.BOARDS, "greenhouse")


@contextmanager
def exclusive(directory):
    directory.mkdir(exist_ok=True)
    with (directory / "collect.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("Another collection is running on this Mac.")
        yield


def collect(database, session, sources, discover=False, checkpoint=None):
    report = {"startedAt": db.utc_now(), "sources": {}}
    for key in sources:
        log.info("Starting %s", key)
        try:
            if key == "academic":
                summary = europe.academic(database, session)
            elif key in europe.BOARDS:
                summary = europe.smart(database, session, europe.BOARDS[key])
            elif key == "greenhouse":
                main.refresh(database, session, known_only=not discover, snapshots=False)
                summary = {"status": "ok", "stored": database.jobs.count_documents(
                    {"greenhouseId": {"$exists": True}, "stale": {"$ne": True}})}
            else:
                items = research.sweden(session) if key == "sweden" else research.university(session, key)
                records = research.prepare(items)
                added = research.save(database, records)
                summary = {"status": "ok", "matched": len(records), "added": added}
            log.info("%s %s", key, summary)
        except Exception as exc:
            log.exception("%s failed", key)
            summary = {"status": "failed", "error": str(exc)}
        summary["finishedAt"] = db.utc_now()
        report["sources"][key] = summary
        if checkpoint:
            checkpoint(report)
    research.mark_duplicates(database)
    report["finishedAt"] = db.utc_now()
    return report


def due(summary, now, hours=SCRAPE_INTERVAL_HOURS):
    try:
        last = datetime.fromisoformat(str(summary.get("finishedAt")))
        delay = hours if summary.get("status") == "ok" else min(hours, 1)
        return last > now or now - last >= timedelta(hours=delay)
    except (ValueError, TypeError):
        return True


def previous_sources(path):
    if not path.exists():
        return {}
    try:
        report = json.loads(path.read_text())
        sources = report["sources"]
        for summary in sources.values():
            summary.setdefault("finishedAt", report.get("finishedAt"))
        return sources
    except (ValueError, AttributeError, KeyError):
        log.warning("Unreadable collection state, refreshing all sources")
        return {}


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--due", action="store_true")
    parser.add_argument("--source", choices=SOURCES, action="append")
    parser.add_argument("--known-only", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--once", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--discover", action="store_true", help="Also discover new Greenhouse boards")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    with exclusive(DATA_DIR):
        path = DATA_DIR / "last-collection.json"
        previous = previous_sources(path)
        keys = list(dict.fromkeys(args.source or SOURCES))
        if args.due:
            keys = [k for k in keys if due(previous.get(k, {}), db.utc_now())]
            if not keys:
                log.info("All sources up to date")
                return 0

        def checkpoint(report):
            state = {**report, "sources": {**previous, **report["sources"]}}
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(state, default=str, indent=2))
            tmp.replace(path)

        database = db.get_database()
        with closing(database.client), make_session() as session:
            db.ensure_indexes(database)
            report = collect(database, session, keys, args.discover and not args.known_only, checkpoint)
            checkpoint(report)
            main.write_snapshots(database)
            return int(any(s["status"] != "ok" for s in report["sources"].values()))


if __name__ == "__main__":
    raise SystemExit(run())
