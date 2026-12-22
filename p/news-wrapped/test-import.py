import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("importer", Path(__file__).with_name("import-news.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

FIXTURE = """
<li id="t-permalink"><a href="/w/index.php?title=Portal:Current_events/January_2026&amp;oldid=123">Permanent link</a></li>
<div class="current-events-main vevent"><span class="dtstart">2026-01-01</span>
<div class="current-events-content"><p><b>Business and economy</b></p>
<ul><li>A parent heading<ul><li>Bulgaria adopts the euro in a significant change to its national currency.
<a class="external text" href="https://example.com/report">(Example)</a>
<a class="external text" href="https://example.org/report">(Other)</a></li></ul></li>
<li>An unsourced statement that must never be counted as a sourced dispatch.</li></ul>
<p><b>Science and Technology</b></p><ul><li>Scientists in Canada announce a major discovery in a published research study.
<a class="external text" href="https://example.com/science">(Science)</a></li></ul></div></div>
<div class="vevent"><span class="dtstart">2026-01-03</span><div class="current-events-content">
<p><b>Sports</b></p><ul><li>A future-dated sourced sporting event that must not appear before the cutoff.
<a class="external text" href="https://example.com/future">(Future)</a></li></ul></div></div>
"""

class ExtractionTests(unittest.TestCase):
    def test_extraction(self):
        rows, page = module.parse_month(FIXTURE, 1, "2026-01-02")
        self.assertEqual(len(rows), 2)
        first, second = rows
        self.assertEqual(first["context"], ["A parent heading"])
        self.assertNotIn("Example", first["summary"])
        self.assertEqual(first["regions"], ["Europe"])
        self.assertEqual(len(first["sources"]), 2)
        self.assertEqual(second["topic"], "Science & technology")
        self.assertEqual(second["regions"], ["North America"])
        self.assertIn("oldid=123", page["revision"])
        self.assertEqual(page["entries"], 2)

    def test_sourced_parent_is_not_lost_or_duplicated(self):
        fixture = FIXTURE.replace("A parent heading<ul>", 'A major parent event that also has a sourced sub-update. <a class="external text" href="https://example.com/parent">(Parent)</a><ul>')
        rows, _ = module.parse_month(fixture, 1, "2026-01-02")
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["sources"], [{"name": "Parent", "url": "https://example.com/parent"}])
        self.assertNotIn("Bulgaria", rows[0]["summary"])
        self.assertEqual(rows[1]["sources"][0]["name"], "Example")

if __name__ == "__main__":
    unittest.main()
