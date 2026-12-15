"""Recompute search fields locally, preserving IDs, source timestamps and saved jobs."""
from contextlib import closing
from pymongo import UpdateOne

from assessment import assess
from collect import exclusive
from config import DATA_DIR
from research import mark_duplicates
from db import get_database


def backfill(jobs):
    pending = []
    changed = 0
    for item in jobs.find({}, ["title", "descriptionText", "lastSeenAt", "doctoralFeed"]):
        labels = assess(item["title"], item.get("descriptionText") or "", item.get("doctoralFeed", False))
        pending.append(UpdateOne({"_id": item["_id"], "lastSeenAt": item.get("lastSeenAt")},
                                 {"$set": labels}))
        if len(pending) == 500:
            changed += jobs.bulk_write(pending, ordered=False).modified_count
            pending.clear()
    if pending:
        changed += jobs.bulk_write(pending, ordered=False).modified_count
    return changed


if __name__ == "__main__":
    db = get_database()
    # Share the collector lock so relabelling never overlaps an automatic refresh.
    with exclusive(DATA_DIR), closing(db.client):
        print("Changed", backfill(db.jobs), "assessments")
        mark_duplicates(db)
