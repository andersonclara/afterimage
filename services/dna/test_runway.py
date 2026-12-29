from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock, skipUnless
import os

import numpy as np
import psycopg
import discover
from runway import collection
import process


class Feeds(TestCase):
    def test_calendar_and_release(self):
        body = b"BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART;VALUE=DATE:20260912\nSUMMARY:Test\nEND:VEVENT\nEND:VCALENDAR"
        self.assertEqual(list(discover.calendar(body)), [("1", {"DTSTART":"20260912","SUMMARY":"Test"})])
        rss = b"<rss><channel><item><link>https://example.org/show</link></item></channel></rss>"
        self.assertEqual(len(list(discover.releases(rss))), 1)
        with self.assertRaises(ValueError):
            list(discover.releases(b"<!DOCTYPE rss><rss/>"))

    def test_api_error_withheld(self):
        with self.assertRaises(ValueError):
            list(discover.commons(b'{"error":{}}'))


@skipUnless(os.getenv("MET_TEST_DATABASE"), "requires isolated PostgreSQL")
class Pipeline(TestCase):
    def test_checkpoint_and_metadata_only(self):
        with psycopg.connect(os.environ["MET_TEST_DATABASE"]) as db, db.transaction(force_rollback=True):
            db.execute("CREATE SCHEMA runway_test")
            db.execute("SET LOCAL search_path = runway_test")
            folder = Path(__file__).resolve().parents[1] / "api/src/main/resources/db/migration"
            for migration in sorted(folder.glob("V[1234]__*.sql")):
                db.execute(migration.read_text(encoding="utf8"))
            row = dict(house="Test only", year=2025, season="spring-summer", type="Test",
                       title="Test", source="https://example.org/show")
            cid = collection(db, row)
            self.assertEqual(collection(db, row), cid)
            self.assertEqual(collection(db, row | {"designer": "Test credit"}), cid)
            self.assertEqual(db.execute("SELECT count(*) FROM collections").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT count(*) FROM runway_access").fetchone()[0], 0)
            source = {"kind": "rss", "name": "demo", "url": "https://example.org"}
            feed = b"<rss><channel><item><link>https://example.org/show</link></item></channel></rss>"
            with mock.patch.object(discover, "fetch", return_value=(feed,"tag")):
                discover.check(db, source, True)
                discover.check(db, source, True)
            self.assertEqual(db.execute("SELECT count(*) FROM discovery_inbox").fetchone()[0], 1)
            with mock.patch.object(process, "refresh", side_effect=ValueError):
                with self.assertRaises(ValueError):
                    process.work(db)
            self.assertEqual(db.execute("SELECT attempts,status FROM processing_jobs").fetchone(), (1, "pending"))
            db.execute("UPDATE processing_jobs SET available_at=now()")
            with mock.patch.object(process, "refresh"):
                self.assertTrue(process.work(db))
                self.assertFalse(process.work(db))
