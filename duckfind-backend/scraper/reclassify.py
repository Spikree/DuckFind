"""Refresh country filters on existing jobs without re-fetching any boards."""

from pymongo import UpdateOne

from classify import countries_for
from db import get_database


def refresh_locations(jobs):
    pending = []
    updated = 0
    for job in jobs.find({"greenhouseId": {"$exists": True}}, ["location", "offices", "countries", "isUk"]):
        location = job.get("location")
        offices = job.get("offices")
        countries = countries_for(location or "; ".join(offices or []))
        is_uk = "United Kingdom" in countries
        if job.get("countries") == countries and job.get("isUk") == is_uk:
            continue
        # Avoid overwriting a new location if a scrape runs at the same time.
        pending.append(UpdateOne(
            {"_id": job["_id"], "location": location, "offices": offices},
            {"$set": {"countries": countries, "isUk": is_uk}},
        ))
        if len(pending) == 500:
            updated += jobs.bulk_write(pending, ordered=False).modified_count
            pending.clear()
    if pending:
        updated += jobs.bulk_write(pending, ordered=False).modified_count
    return updated


if __name__ == "__main__":
    print(f"Updated {refresh_locations(get_database().jobs)} job locations")
