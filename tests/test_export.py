import unittest

from facebook_ads_bot import normalize_record


class NormalizeRecordTests(unittest.TestCase):
    def test_flattens_snapshot_and_card_fields(self) -> None:
        row = normalize_record(
            {
                "ad_archive_id": "123",
                "is_active": True,
                "publisher_platform": ["FACEBOOK", "INSTAGRAM"],
                "targeted_or_reached_countries": ["AU"],
                "snapshot": {
                    "page_name": "Best Plumbing AU",
                    "cta_text": "Learn More",
                    "body": {"text": "Emergency plumber available 24/7"},
                    "cards": [
                        {
                            "title": "Same-day plumbing",
                            "body": "Call now",
                            "link_url": "https://example.com",
                        }
                    ],
                },
            },
            keyword="plumbing",
        )

        self.assertEqual(row["search_keyword"], "plumbing")
        self.assertEqual(row["ad_archive_id"], "123")
        self.assertEqual(row["page_name"], "Best Plumbing AU")
        self.assertEqual(row["cards_count"], 1)
        self.assertEqual(row["card_1_title"], "Same-day plumbing")
        self.assertEqual(row["targeted_or_reached_countries"], "AU")
        self.assertEqual(row["publisher_platform"], "FACEBOOK | INSTAGRAM")


if __name__ == "__main__":
    unittest.main()
