import unittest

from classify import countries_for, is_uk_location
from extract import extract_job


class LocationTests(unittest.TestCase):
    def test_shared_names(self):
        for place in ("Brighton, MA", "Cambridge, MA", "Reading, PA", "Birmingham, AL",
                      "London, ON", "London, Ontario", "New South Wales"):
            with self.subTest(place=place):
                self.assertFalse(is_uk_location(place))
        self.assertEqual(countries_for("Brighton, MA"), ["United States"])
        self.assertEqual(countries_for("London, ON"), ["Canada"])
        self.assertEqual(countries_for("Remote - U.S."), ["United States"])

    def test_separate_offices(self):
        for place in ("London, UK; Ontario, CAN; San Francisco, CA", "Cambridge, MA / Oxford",
                      "London, UK, Ontario, Canada", "Toronto, Ontario | Manchester",
                      "Brighton, UK", "Remote - U.K."):
            with self.subTest(place=place):
                self.assertTrue(is_uk_location(place))
        job = extract_job({"id": 1, "offices": [{"name": "Brighton, MA"}, {"name": "London"}]})
        self.assertTrue(job.is_uk)
        self.assertEqual(job.countries, ["United Kingdom", "United States"])
