import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock, patch

import collect
import europe
import research
from assessment import assess


class ScheduleTests(unittest.TestCase):
    def test_new_sources_boot_and_retries(self):
        now = datetime(2026, 12, 15, tzinfo=timezone.utc)
        self.assertTrue(collect.due({}, now))
        source = {"finishedAt": now.isoformat(), "status": "ok"}
        self.assertFalse(collect.due(source, now + timedelta(hours=23), 24))
        self.assertTrue(collect.due(source, now + timedelta(hours=24), 24))
        for status in ("partial", "failed"):
            source["status"] = status
            self.assertFalse(collect.due(source, now + timedelta(minutes=59), 24))
            self.assertTrue(collect.due(source, now + timedelta(hours=1), 24))

    def test_restart_uses_each_sources_actual_timestamp(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "last-collection.json"
            path.write_text(json.dumps({"finishedAt": "later", "sources": {
                "greenhouse": {"status": "ok"}, "academic": {"finishedAt": "earlier"}}}))
            sources = collect.previous_sources(path)
            self.assertEqual(sources["greenhouse"]["finishedAt"], "later")
            self.assertEqual(sources["academic"]["finishedAt"], "earlier")


class EuropeanSourceTests(unittest.TestCase):
    def test_boards_cover_uk_and_all_eu_members_even_after_an_error(self):
        self.assertEqual(set(europe.UK_EU), set(
            "gb at be bg hr cy cz dk ee fi fr de gr hu ie it lv lt lu mt nl pl pt ro sk si es se".split()))
        with patch.object(europe, "country_records", side_effect=[ValueError("bad")] + [(0, 0)] * 27) as read, \
                self.assertLogs("europe", level="WARNING"):
            result = europe.smart(Mock(), Mock(), "Test")
        self.assertEqual(read.call_count, 28)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(len(result["countries"]), 27)

    def test_academic_filter_preserves_funding_uncertainty(self):
        header = "id,country,position,status,deadline,title,employer,ad_url,disciplines\n"
        row = "a,Germany,phd,open,2099-01-02,Fully funded PhD in immunology,Institute,https://example.org/ad,Biology\n"
        csv = (header + row + row.replace("Germany", "Switzerland") + row.replace("open", "closed")
               + row.replace("2099", "2001") + row.replace("https://", "javascript:"))
        closed = set()
        records = research.prepare(europe.positions(csv.encode("utf-8-sig"), closed))
        self.assertEqual(closed, {"a"})
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["fields"], ["life"])
        self.assertEqual(records[0]["countries"], ["Germany"])
        self.assertEqual(records[0]["evidence"], {"funding": records[0]["title"]})
        self.assertEqual(records[0]["sponsorship"], "unknown")
        with self.assertRaises(ValueError):
            list(europe.positions(b"<html>not a dataset</html>"))

    @patch("europe.time.sleep")
    def test_pagination_rejects_duplicate_and_truncated_data_before_writes(self, _sleep):
        def page(items):
            result = Mock()
            result.json.return_value = {"content": items, "totalFound": 2}
            return result

        first = {"id": "123", "name": "Microbiologist", "location": {"country": "fr"}}
        session, database = Mock(), Mock()
        database.jobs.find.return_value = []
        for second in ([], [first], [{**first, "id": "124", "location": {"country": "us"}}]):
            session.get.side_effect = [page([first]), page(second)]
            with self.assertRaises(ValueError):
                europe.country_records(database, session, "Board", "fr")
            database.jobs.update_many.assert_not_called()
            database.jobs.bulk_write.assert_not_called()
        session.get.side_effect = [page([first]), page([{**first, "id": "124"}])]
        self.assertEqual(len(list(europe.smart_pages(session, "Board", "fr"))), 2)
        self.assertEqual(session.get.call_args.kwargs["params"]["offset"], 1)

    def test_public_board_summaries_never_invent_sponsorship(self):
        row = europe.smart_item("Board", "mt", {"name": "Data Engineer", "id": "76", "location": {}})
        job = research.prepare([row])[0]
        self.assertEqual(job["fields"], ["computing"])
        self.assertEqual(job["sponsorship"], "unknown")
        self.assertEqual(job["countries"], ["Malta"])
        self.assertEqual(job["url"], "https://jobs.smartrecruiters.com/Board/76")

    def test_cross_feed_links(self):
        self.assertEqual(research.canonical("https://uni.varbi.com/en/what%3Ajob/jobID%3A34/"),
                         research.canonical("https://uni.varbi.com/se/what:job/jobID:34/type:job/"))

    def test_life_topics_and_stage(self):
        for title in ("Clinical trial coordinator", "Medical Writer", "Drug development intern",
                      "Laboratory Analyst", "Technicien de laboratoire", "PhD in precision oncology",
                      "Research Assistant in Tumour Immunology", "Laborant Mikrobiologie"):
            self.assertEqual(assess(title, "")["fields"], ["life"], title)
        self.assertEqual(assess("PhD in cryptography", "")["fields"], ["computing"])
        self.assertEqual(assess("Doctoral position", "Computer and information sciences")["fields"], ["computing"])
        self.assertEqual(assess("Research assistant in cancer bioinformatics", "")["fields"], ["life", "computing"])
        early = assess("Research Assistant in Tumour Immunology", "")
        self.assertIn("Immunology", early["topics"])
        self.assertTrue(early["earlyCareer"])
        self.assertFalse(assess("Senior Laboratory Technician", "")["earlyCareer"])
        self.assertFalse(assess("Research Assistant", "Applicants must hold a PhD.")["earlyCareer"])
        for title in ("Postdoc in Cancer", "Medical oncologist", "Senior microbiologist"):
            self.assertGreater(assess(title, "")["lifePriority"], early["lifePriority"])
