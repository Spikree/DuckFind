from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Tuple

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING, TEXT, MongoClient, ReturnDocument, UpdateOne
from pymongo.database import Database

from config import MONGODB_DB, MONGODB_URI
from models import Company, Job


def utc_now() -> datetime:
    """Current time at millisecond precision, the precision Mongo stores. With microseconds, a job
    saved this run could compare as older than `now` and be deleted as stale."""
    now = datetime.now(timezone.utc)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def get_database() -> Database:
    client: MongoClient = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000, tz_aware=True)
    client.admin.command("ping")  # fail fast if Mongo isn't running
    return client[MONGODB_DB]


def ensure_indexes(db: Database) -> None:
    db.companies.create_index("boardToken", unique=True)
    db.companies.create_index("sponsorsVisa")
    # Allow several non-Greenhouse vacancies per institution. Install both uniqueness
    # constraints before retiring the older index that treats missing IDs as null.
    db.jobs.create_index([("companyId", ASCENDING), ("greenhouseId", ASCENDING)],
                         name="greenhouse_identity", unique=True,
                         partialFilterExpression={"greenhouseId": {"$exists": True}})
    db.jobs.create_index([("source", ASCENDING), ("externalId", ASCENDING)], unique=True,
                         partialFilterExpression={"externalId": {"$exists": True}})
    if "companyId_1_greenhouseId_1" in db.jobs.index_information():
        db.jobs.drop_index("companyId_1_greenhouseId_1")
    db.jobs.create_index([("kind", ASCENDING), ("fields", ASCENDING)])
    db.jobs.create_index("sponsorsVisa")
    db.jobs.create_index("isUk")
    db.jobs.create_index([("firstPublishedAt", DESCENDING)])
    for field in ("countries", "workplace", "seniority", "departments"):
        db.jobs.create_index(field)
    # Backs the API's `keywords` search; title matches count more than description matches
    db.jobs.create_index(
        [("title", TEXT), ("descriptionText", TEXT)],
        name="jobs_text",
        weights={"title": 10, "descriptionText": 1},
        default_language="english",
    )


def known_board_tokens(db: Database) -> List[str]:
    return db.companies.distinct("boardToken", {"inactive": {"$ne": True}, "externalSource": {"$exists": False}})


def upsert_company(
    db: Database, company: Company, now: datetime, include_sponsor: bool
) -> Tuple[ObjectId, bool]:
    """Insert or update by boardToken. Returns the company's _id and its stored sponsorsVisa flag."""
    fields = company.to_document(include_sponsor)
    # Publish the count and successful refresh time only after the listings are saved.
    fields.pop("jobCount")
    saved = db.companies.find_one_and_update(
        {"boardToken": company.board_token},
        {
            "$set": {**fields, "inactive": False},
            "$setOnInsert": {"createdAt": now, **({} if include_sponsor else {"sponsorsVisa": False})},
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
        projection={"_id": True, "sponsorsVisa": True},
    )
    return saved["_id"], bool(saved.get("sponsorsVisa"))


def replace_company_jobs(
    db: Database, company_id: ObjectId, jobs: List[Job], sponsors_visa: bool, now: datetime
) -> Tuple[int, int]:
    """Upsert this run's jobs, then retire listings missing twice in a row."""
    operations = [
        UpdateOne(
            {"companyId": company_id, "greenhouseId": job.greenhouse_id},
            {
                "$set": {
                    **job.to_document(),
                    "companyId": company_id,
                    "sponsorsVisa": sponsors_visa,
                    "lastSeenAt": now,
                    "misses": 0,
                    "stale": False,
                },
                "$setOnInsert": {"createdAt": now},
            },
            upsert=True,
        )
        for job in jobs
    ]
    if operations:
        db.jobs.bulk_write(operations, ordered=False)
    # A listing missing from just one complete snapshot may be a temporary omission.
    missing = {"companyId": company_id, "lastSeenAt": {"$lt": now}}
    db.jobs.update_many(missing, {"$inc": {"misses": 1}})
    removed = db.jobs.update_many({**missing, "misses": {"$gte": 2}, "stale": {"$ne": True}},
                                  {"$set": {"stale": True}})
    db.companies.update_one(
        {"_id": company_id},
        {"$set": {"jobCount": len(jobs), "lastScrapedAt": now, "updatedAt": now}},
    )
    return len(operations), removed.modified_count


def remove_company_jobs(db: Database, board_token: str, now: datetime) -> int:
    """Archive the closed board while preserving tracker IDs and old descriptions."""
    company = db.companies.find_one({"boardToken": board_token}, {"_id": True})
    if not company:
        return 0
    removed = db.jobs.update_many(
        {"companyId": company["_id"], "lastSeenAt": {"$lt": now}, "stale": {"$ne": True}},
        {"$set": {"stale": True}},
    )
    db.companies.update_one(
        {"_id": company["_id"], "lastScrapedAt": {"$not": {"$gte": now}}},
        {"$set": {"inactive": True, "jobCount": 0, "lastScrapedAt": now, "updatedAt": now},
         "$unset": {"boardUrl": ""}},
    )
    return removed.modified_count
