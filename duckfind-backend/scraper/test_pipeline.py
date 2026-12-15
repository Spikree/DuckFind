import json
import unittest
from collections import Counter
from unittest.mock import Mock, patch

import requests

import db
import main
from check_links import classify
from discovery import discover_tokens, token_from_url
from greenhouse import checked_jobs, fetch_board
from sponsors import SponsorRegister


def response(payload, status=200):
    res = requests.Response()
    res.status_code = status
    res._content = json.dumps(payload).encode()
    return res


JOB = {"id": 17, "title": "Analyst", "absolute_url": "https://example.org/jobs/17"}


class BoardTests(unittest.TestCase):
    def test_only_complete_job_lists_are_authoritative(self):
        self.assertEqual(checked_jobs({"jobs": [], "meta": {"total": 0}}), [])
        for payload in (None, {}, {"jobs": []}, {"jobs": [], "meta": {"total": 1}},
                        {"jobs": [JOB, JOB], "meta": {"total": 2}},
                        {"jobs": [JOB], "meta": {"total": True}}):
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                checked_jobs(payload)
        for fields in ({"id": None}, {"title": " "}, {"absolute_url": "http://invalid.org"},
                       {"absolute_url": "https://bad host"}, {"absolute_url": None}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                checked_jobs({"jobs": [{**JOB, **fields}], "meta": {"total": 1}})

    def test_closure_needs_two_confirmations(self):
        session = Mock()
        missing = response({"error": "Job board not found"}, 404)
        for second in (response({}), response({}, 404), response({}, 503)):
            session.get.side_effect = [missing, second]
            with self.assertRaises(ValueError):
                fetch_board(session, "example")
        session.get.side_effect = [missing, response({"status": 404}, 404)]
        self.assertIsNone(fetch_board(session, "example"))

    def test_partial_list_never_reaches_database(self):
        database, session = Mock(), Mock()
        session.get.side_effect = [response({"name": "Example"}), response({"meta": {"total": 0}})]
        with self.assertRaises(ValueError):
            main.scrape_board(database, session, "example", {}, None, True, Counter())
        self.assertEqual(database.mock_calls, [])

    def test_greenhouse_form_override_survives_refresh(self):
        session = Mock()
        session.get.side_effect = [response({"name": "Example"}),
                                   response({"jobs": [JOB], "meta": {"total": 1}})]
        with patch.object(db, "upsert_company", return_value=("company", True)) as upsert, \
                patch.object(db, "replace_company_jobs", return_value=(1, 0)) as replace:
            main.scrape_board(Mock(), session, "example", {"useGreenhouseForm": True},
                              None, True, Counter())
        self.assertFalse(upsert.call_args.args[3])  # preserve sponsor flags
        self.assertTrue(replace.call_args.args[3])
        self.assertEqual(replace.call_args.args[2][0].url,
                         "https://job-boards.greenhouse.io/embed/job_app?for=example&token=17")

    def test_failed_write_cannot_prune_jobs_or_advance_refresh_timestamp(self):
        database = Mock()
        database.jobs.bulk_write.side_effect = RuntimeError("write failed")
        with self.assertRaises(RuntimeError):
            db.replace_company_jobs(database, "company", main.extract_jobs([JOB]), False, db.utc_now())
        database.jobs.delete_many.assert_not_called()
        database.companies.update_one.assert_not_called()


class PipelineTests(unittest.TestCase):
    def test_seed_validation(self):
        self.assertTrue(main.load_seeds())
        with patch.object(main, "SEEDS_FILE") as file:
            for entries in ([], [{"token": "ab"}] * 2, [{"token": "../x"}],
                            [{"token": "ab", "sponsorAliases": "abc"}]):
                file.read_text.return_value = json.dumps(entries)
                with self.assertRaises(ValueError):
                    main.load_seeds()

    def test_bad_sponsor_register_cannot_clear_flags(self):
        session = Mock()
        csv = response({})
        csv._content = b"Organisation Name,Route\n"
        session.get.side_effect = [response({"details": {"attachments": [{"url": "https://example.org/x.csv"}]}}), csv]
        with self.assertRaises(ValueError):
            SponsorRegister.download(session)

    def test_invalid_discovery_response_is_optional(self):
        self.assertIsNone(token_from_url("https://example.org/acme"))
        self.assertEqual(token_from_url("https://boards.greenhouse.io/embed/job_board?for=ACME"), "acme")
        session = Mock()
        for result in (None, [{"cdx-api": "https://example.org/index"}]):
            session.get.return_value = response(result)
            with self.assertLogs("discovery", level="WARNING"):
                self.assertEqual(discover_tokens(session), set())

    @patch.object(main, "DELAY_BETWEEN_BOARDS_SECONDS", 0)
    @patch.object(main, "load_seeds", return_value={"aa": {}, "bb": {}})
    @patch.object(main, "write_snapshots")
    @patch.object(main, "scrape_board")
    @patch.object(main, "discover_tokens")
    @patch.object(SponsorRegister, "download", return_value=SponsorRegister([]))
    def test_partial_run_refreshes_other_boards_and_reports_failure(
            self, download, discover, scrape, snapshots, seeds):
        database = Mock()
        database.companies.distinct.return_value = []
        scrape.side_effect = [ValueError("incomplete"), None]
        with self.assertLogs("scraper", level="ERROR"), self.assertRaises(RuntimeError):
            main.refresh(database, Mock(), known_only=True)
        self.assertEqual([call.args[2] for call in scrape.call_args_list], ["aa", "bb"])
        snapshots.assert_called_once_with(database)
        discover.assert_not_called()

    def test_link_checker_distinguishes_blocks_and_missing_pages(self):
        url = "https://example.org/award"
        self.assertEqual(classify(200, url, "Scholarship"), "reachable")
        for status in (403, 412, 429, 503):
            self.assertEqual(classify(status, url, "Error"), "review")
        self.assertEqual(classify(200, url, "Just a moment..."), "review")
        self.assertEqual(classify(200, url, "Page not found"), "broken")
        self.assertEqual(classify(200, url + "/404", "Error"), "broken")
        self.assertEqual(classify(410, url, "Gone"), "broken")
