from __future__ import annotations

from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit

import requests

from config import REQUEST_TIMEOUT_SECONDS

API_BASE = "https://boards-api.greenhouse.io/v1/boards"


def fetch_board(session: requests.Session, token: str) -> Optional[Dict[str, Any]]:
    """Board info ({ name, content }), or None if no board exists for this token."""
    response = session.get(f"{API_BASE}/{token}", timeout=REQUEST_TIMEOUT_SECONDS)
    if response.status_code == 404:
        error = response.json()
        if not isinstance(error, dict) or error.get("error") != "Job board not found":
            raise ValueError(f"{token}: unexpected board error")
        # A single error or an HTML 404 must never wipe a company's listings.
        check = session.get(f"{API_BASE}/{token}/jobs", timeout=REQUEST_TIMEOUT_SECONDS)
        if check.status_code == 404:
            details = check.json()
            if isinstance(details, dict) and details.get("status") == 404:
                return None
        raise ValueError(f"{token}: board closure could not be confirmed")
    response.raise_for_status()
    board = response.json()
    if not isinstance(board, dict) or not isinstance(board.get("name"), str) or not board["name"].strip():
        raise ValueError(f"{token}: invalid board metadata")
    return board


def checked_jobs(payload: Any) -> List[Dict[str, Any]]:
    """Only a complete board response is authoritative for removing absent jobs."""
    if not isinstance(payload, dict) or not isinstance(payload.get("jobs"), list):
        raise ValueError("Missing jobs array")
    jobs = payload["jobs"]
    meta = payload.get("meta")
    total = meta.get("total") if isinstance(meta, dict) else None
    if type(total) is not int or total != len(jobs):
        raise ValueError(f"Incomplete response: expected {total} jobs, received {len(jobs)}")
    seen = set()
    for job in jobs:
        if not isinstance(job, dict) or type(job.get("id")) is not int or job["id"] <= 0:
            raise ValueError("Missing or invalid job ID")
        if job["id"] in seen:
            raise ValueError(f"Duplicate job ID {job['id']}")
        seen.add(job["id"])
        if not isinstance(job.get("title"), str) or not job["title"].strip():
            raise ValueError(f"Missing title for job {job['id']}")
        raw_url = job.get("absolute_url")
        if not isinstance(raw_url, str) or any(c.isspace() for c in raw_url):
            raise ValueError(f"Invalid application URL for job {job['id']}")
        url = urlsplit(raw_url)
        if url.scheme != "https" or not url.hostname or url.username is not None:
            raise ValueError(f"Invalid application URL for job {job['id']}")
    return jobs


def fetch_jobs(session: requests.Session, token: str) -> List[Dict[str, Any]]:
    """Every open job on the board, including descriptions, departments and offices."""
    response = session.get(
        f"{API_BASE}/{token}/jobs",
        params={"content": "true"},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return checked_jobs(response.json())
