"""Use an isolated random Mongo database for the refresh/reopen tests."""
import os
import unittest
from datetime import timedelta
from uuid import uuid4

from pymongo import MongoClient

import db
import europe
import main
import research
from assessment import assess


class FieldTests(unittest.TestCase):
    def test_employer_introductions_do_not_assign_a_second_field(self):
        intro = "Our biotech company uses machine learning for drug discovery."
        for title in ("ML Research Engineer", "Research Engineer (LLM Performance)", "Software Developer",
                      "Cloud Platform Engineer", "Site Reliability Engineer", "Data Analyst", "Business Analyst - Senior",
                      "ServiceNow Business Analyst", "Cyber Threat Intelligence Analyst", "BI Analyst"):
            self.assertEqual(assess(title, intro)["fields"], ["computing"], title)
        for title in ("Research Scientist in Pharmacology", "Microbiology Analyst", "Clinical Trial Assistant",
                      "Analyst, Laboratory", "Técnico/a Laboratorio Cromatografía", "Analista di laboratorio"):
            self.assertEqual(assess(title, intro)["fields"], ["life"], title)
        self.assertEqual(assess("PhD in cancer bioinformatics", "")["fields"], ["life", "computing"])
        for title in ("FP&A Analyst", "Senior Credit Risk Analyst", "Sales Operations Analyst", "Compensation Analyst"):
            self.assertEqual(assess(title, intro)["fields"], [], title)
        bench = "We are recruiting a QC Analyst. You will use software for chromatography data processing."
        self.assertEqual(assess("Técnico/a Laboratorio", bench)["fields"], ["life"])
        self.assertEqual(assess("LIMS Software Developer, Laboratory Systems", "")["fields"], ["life", "computing"])


@unittest.skipUnless(os.getenv("TEST_MONGO_URI"), "requires TEST_MONGO_URI")
class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.client = MongoClient(os.environ["TEST_MONGO_URI"], tz_aware=True)
        name = "duckfind_replay_test_" + uuid4().hex
        self.addCleanup(self.client.close)
        self.addCleanup(self.client.drop_database, name)
        self.database = self.client[name]
        db.ensure_indexes(self.database)

    @staticmethod
    def record(key, url="https://example.org/post/1", **values):
        return {"externalId": key, "source": "Example", "url": url, "title": "Research assistant in oncology",
                "employer": "University", "descriptionText": "A project.", "location": "Dublin",
                "countries": ["Ireland"], **values}

    def test_replay_two_misses_then_reopen(self):
        rows = research.prepare([self.record("1"), self.record("1")])
        self.assertEqual(research.save(self.database, rows), 1)
        key = self.database.jobs.find_one()["_id"]
        self.assertEqual(research.save(self.database, rows), 0)
        scope = {"source": "Example"}
        europe.retire_missing(self.database, scope, [])
        self.assertFalse(self.database.jobs.find_one({"_id": key})["stale"])
        europe.retire_missing(self.database, scope, [])
        self.assertTrue(self.database.jobs.find_one({"_id": key})["stale"])
        self.assertEqual(research.save(self.database, rows), 0)
        self.assertFalse(self.database.jobs.find_one({"_id": key})["stale"])
        self.assertEqual(self.database.jobs.count_documents({}), 1)

    def test_cross_source_tracking_links_reposts_and_distinct_openings(self):
        body = "Detailed vacancy description. " * 25
        records = research.prepare([
            self.record("1", closingDate=db.utc_now() - timedelta(days=2)),
            self.record("2", "https://example.org/post/1?utm_source=share", source="Other"),
            self.record("3", "https://example.org/post/3", descriptionText=body),
            self.record("4", "https://example.org/post/4", descriptionText=body),
            self.record("5", "https://example.org/post/5", descriptionText=body, location="Cork"),
            self.record("6", "https://example.org/post/6", descriptionText="A separate imaging team. " * 20),
            self.record("7", "https://example.org/post/7", descriptionText=body.replace("Detailed", "Full") + "Ref 7."),
        ])
        for _ in range(2):
            research.save(self.database, records)
            research.mark_duplicates(self.database)
            self.assertEqual(self.database.jobs.count_documents({"duplicateOf": None}), 4)
            self.assertEqual(self.database.jobs.count_documents({}), 7)
            self.assertIsNotNone(self.database.jobs.find_one({"externalId": "7"}).get("duplicateOf"))
            self.assertIsNotNone(self.database.jobs.find_one({"externalId": "1"}).get("duplicateOf"))
            self.assertIsNone(self.database.jobs.find_one({"externalId": "2"}).get("duplicateOf"))

    def test_greenhouse_board_closure_archives_and_preserves_id(self):
        company = self.database.companies.insert_one({"boardToken": "board"}).inserted_id
        rows = main.extract_jobs([{"id": 99, "title": "Data Analyst", "absolute_url": "https://example.org/99"}])
        now = db.utc_now()
        db.replace_company_jobs(self.database, company, rows, False, now)
        original = self.database.jobs.find_one()["_id"]
        self.assertEqual(db.remove_company_jobs(self.database, "board", now + timedelta(hours=1)), 1)
        self.assertTrue(self.database.jobs.find_one({"_id": original})["stale"])
        db.replace_company_jobs(self.database, company, rows, False, now + timedelta(hours=2))
        self.assertFalse(self.database.jobs.find_one({"_id": original})["stale"])
