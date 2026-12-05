
import json
import tempfile
import unittest
from pathlib import Path

from scripts.stats_engine import (
    StatsEngineError,
    load_input,
    validate_input,
    normalize_count,
    ratio_score,
    weighted_average,
    calculate_activity,
    calculate_events,
    calculate_community,
    calculate_innovation,
    calculate_technical_skill,
    calculate_society_stats,
    write_output,
)


def sample_society():
    """Return fictional eLabs data for testing."""

    return {
        "society_id": "001",
        "name": "Web Development Society (eLabs)",
        "activity": {
            "events_last_90_days": 4,
            "updates_last_30_days": 6,
        },
        "events": {
            "total_events_last_12_months": 18,
        },
        "community": {
            "total_members": 120,
            "active_members": 90,
            "followers": 1500,
            "engaged_followers_last_30_days": 300,
        },
        "innovation": {
            "hackathon_wins": 3,
            "research_papers": None,
            "technical_projects": 5,
        },
        "technical_skill": {
            "technical_workshops": 8,
            "domain_complexity": 4,
        },
    }


class TestNormalization(unittest.TestCase):

    def test_normalize_count(self):
        self.assertEqual(normalize_count(3, 6), 50.0)

    def test_normalize_count_caps_at_100(self):
        self.assertEqual(normalize_count(12, 6), 100.0)

    def test_normalize_missing_count(self):
        self.assertIsNone(normalize_count(None, 6))

    def test_ratio_score(self):
        self.assertEqual(ratio_score(3, 4), 75.0)

    def test_ratio_with_zero_denominator(self):
        self.assertEqual(ratio_score(0, 0), 0.0)

    def test_ratio_with_missing_value(self):
        self.assertIsNone(ratio_score(None, 10))

    def test_weighted_average(self):
        result = weighted_average([
            (80, 0.60),
            (60, 0.40),
        ])
        self.assertEqual(result, 72)

    def test_weighted_average_redistributes_missing_weight(self):
        result = weighted_average([
            (80, 0.60),
            (None, 0.40),
        ])
        self.assertEqual(result, 80)

    def test_weighted_average_with_no_data(self):
        self.assertIsNone(weighted_average([
            (None, 0.60),
            (None, 0.40),
        ]))


class TestSocietyScoring(unittest.TestCase):

    def setUp(self):
        self.society = sample_society()

    def test_activity_score(self):
        self.assertEqual(calculate_activity(self.society), 70)

    def test_events_score(self):
        result = calculate_events(self.society)
        self.assertEqual(result, 100)
        self.assertIsInstance(result, int)

    def test_community_score(self):
        self.assertEqual(calculate_community(self.society), 54)

    def test_innovation_score(self):
        self.assertEqual(calculate_innovation(self.society), 54)

    def test_technical_skill_score(self):
        self.assertEqual(
            calculate_technical_skill(self.society), 85
        )

    def test_all_missing_categories_return_none(self):
        society = {
            "society_id": "002",
            "activity": {},
            "events": {},
            "community": {},
            "innovation": {},
            "technical_skill": {},
        }

        result = calculate_society_stats(society)

        for field in (
            "activity",
            "events",
            "community",
            "innovation",
            "technical_skill",
        ):
            self.assertIsNone(result[field])

    def test_missing_activity_components(self):
        self.society["activity"] = {
            "events_last_90_days": None,
            "updates_last_30_days": None,
        }
        self.assertIsNone(calculate_activity(self.society))


class TestInputValidation(unittest.TestCase):

    def setUp(self):
        self.society = sample_society()

    def validate_society(self, society):
        validate_input({"societies": [society]})

    def test_valid_society(self):
        validate_input({"societies": [self.society]})

    def test_negative_event_count_rejected(self):
        self.society["events"]["total_events_last_12_months"] = -1

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)

    def test_active_members_cannot_exceed_total(self):
        self.society["community"]["active_members"] = 150

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)

    def test_engaged_followers_cannot_exceed_followers(self):
        self.society["community"][
            "engaged_followers_last_30_days"
        ] = 2000

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)

    def test_invalid_complexity_rejected(self):
        self.society["technical_skill"]["domain_complexity"] = 6

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)

    def test_duplicate_society_ids_rejected(self):
        another = sample_society()

        with self.assertRaises(StatsEngineError):
            validate_input({
                "societies": [self.society, another]
            })

    def test_recent_events_cannot_exceed_annual_events(self):
        self.society["activity"]["events_last_90_days"] = 20

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)

    def test_boolean_count_rejected(self):
        self.society["events"]["total_events_last_12_months"] = True

        with self.assertRaises(StatsEngineError):
            self.validate_society(self.society)


class TestFileOperations(unittest.TestCase):

    def test_load_valid_json(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "input.json"

            path.write_text(
                json.dumps({"societies": [sample_society()]}),
                encoding="utf-8",
            )

            data = load_input(path)

            self.assertEqual(len(data["societies"]), 1)

    def test_invalid_json_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "invalid.json"
            path.write_text("{invalid json", encoding="utf-8")

            with self.assertRaises(StatsEngineError):
                load_input(path)

    def test_missing_file_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "missing.json"

            with self.assertRaises(StatsEngineError):
                load_input(path)

    def test_output_file_generation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "output" / "stats.json"

            records = [
                calculate_society_stats(sample_society())
            ]

            write_output(records, path)

            self.assertTrue(path.exists())

            saved = json.loads(
                path.read_text(encoding="utf-8")
            )

            self.assertEqual(saved[0]["society_id"], "001")
            self.assertEqual(saved[0]["events"], 100)
            self.assertIsInstance(saved[0]["events"], int)


if __name__ == "__main__":
    unittest.main()
