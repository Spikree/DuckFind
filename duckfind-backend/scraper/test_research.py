import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import collect
import research
from assessment import assess


class AssessmentTests(unittest.TestCase):
    def test_sponsorship_requires_visa_context(self):
        examples = {
            "We do not sponsor visas for Fellows. We do sponsor visas!": "unavailable",
            "We cannot sponsor this role.": "unavailable",
            "Sponsorship may be considered.": "conditional",
            "We do sponsor visas! However, we aren't able to successfully sponsor visas for every role.": "conditional",
            "We can sponsor your visa.": "offered",
            "Visa sponsorship is not available. Visa sponsorship is available.": "conflicting",
            "Build relationships with executive sponsors.": "unknown",
            "Must have the right to work when starting.": "unknown",
        }
        for text, expected in examples.items():
            with self.subTest(text=text):
                result = assess("Analyst", text)
                self.assertEqual(result["sponsorship"], expected)
                self.assertTrue(all(q in text for q in result["evidence"].values()))
        self.assertIn("workRights", assess("Analyst", "Must have the right to work when starting.")["evidence"])

    def test_funding_is_not_an_international_fee_promise(self):
        result = assess("PhD studentship in microbiology",
                        "Fully funded. International candidates welcome. Home fees covered.")
        self.assertEqual(result["kind"], "phd")
        self.assertEqual(result["fields"], ["life"])
        self.assertIn("welcome", result["evidence"])
        self.assertIn("homeFees", result["evidence"])
        self.assertNotIn("overseasFees", result["evidence"])

    def test_cross_discipline_and_doctoral_boundaries(self):
        phd = assess("Doktorand inom maskininlärning för cancergenomik", "")
        self.assertEqual(phd["kind"], "phd")
        self.assertCountEqual(phd["fields"], ["life", "computing"])
        for title in ("Postdoctoral researcher in oncology", "PhD Sourcing Specialist", "Researcher (PhD)"):
            self.assertEqual(assess(title, "")["kind"], "job")
        self.assertEqual(assess("PhD student", "Applicants must hold a PhD.")["kind"], "job")


class LocalCollectionTests(unittest.TestCase):
    def test_lock_prevents_overlapping_runs(self):
        with tempfile.TemporaryDirectory() as folder, collect.exclusive(Path(folder)):
            with self.assertRaises(SystemExit), collect.exclusive(Path(folder)):
                self.fail("concurrent collection started")

    def test_failed_feed_leaves_other_sources_running(self):
        database, session = Mock(), Mock()
        with patch.object(research, "university", side_effect=[ValueError("partial"), []]), \
                patch.object(research, "mark_duplicates"), self.assertLogs("collect", level="ERROR"):
            result = collect.collect(database, session, ["southampton", "nottingham"])
        self.assertEqual(result["sources"]["southampton"]["status"], "failed")
        self.assertEqual(result["sources"]["nottingham"]["status"], "ok")
        database.jobs.delete_many.assert_not_called()

    def test_feed_replay_and_deadline(self):
        xml = """<rss><channel><item>
        <title>PhD Studentship in microbiology (ID1)</title>
        <link>https://jobs.nottingham.ac.uk/rss/click.aspx?ref=ID1</link>
        <description>Closing Date: 19 Jun 2027</description>
        </item></channel></rss>"""
        rows = list(research.feed_items(xml, "nottingham"))
        result = research.prepare(rows + list(research.feed_items(xml, "nottingham", True)))
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["closingDate"].isoformat(), "2027-06-19T00:00:00")
        self.assertEqual(result[0]["url"], "https://jobs.nottingham.ac.uk/Vacancy.aspx?ref=ID1")
        with self.assertRaises(ValueError):
            list(research.feed_items(xml.replace("jobs.nottingham.ac.uk", "example.org"), "nottingham"))

    def test_ad_fallback_and_application_identity(self):
        ad = {"id": "1234", "webpage_url": "https://example.org/1234",
              "headline": "Doktorand", "employer": {"name": "University"},
              "application_details": {"url": "javascript:void(0)"}}
        self.assertEqual(research.swedish_item(ad)["url"], ad["webpage_url"])
        self.assertEqual(research.canonical("https://example.org/?utm_source=feed&id=3"),
                         "https://example.org/?id=3")
