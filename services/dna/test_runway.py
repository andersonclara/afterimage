from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock, skipUnless
import os

import numpy as np
import psycopg
import discover
from runway import collection
import process
from review import validate, decide
from ranking import topk


class Feeds(TestCase):
    def test_confidence_and_ties(self):
        self.assertEqual(process.classify(np.array([.12,.01]))[2],"unknown")
        self.assertEqual(process.classify(np.array([.31,.30]))[2],"uncertain")
        self.assertEqual(process.classify(np.array([.34,.30]))[2],"candidate")
        np.testing.assert_array_equal(topk(np.array([1.,2.,2.,2.]),2), [1,2])
        with self.assertRaises(ValueError):
            validate({"license":"CC BY-SA 4.0"})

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
            for migration in sorted(folder.glob("V[1234567]__*.sql")):
                db.execute(migration.read_text(encoding="utf8"))
            row = dict(house="Test only", year=2025, season="spring-summer", type="Test",
                       title="Test", source="https://example.org/show")
            cid = collection(db, row)
            self.assertEqual(collection(db, row), cid)
            self.assertEqual(collection(db, row | {"designer": "Test credit"}), cid)
            self.assertEqual(db.execute("SELECT count(*) FROM collections").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT count(*) FROM runway_access").fetchone()[0], 0)
            from forecast import collect
            self.assertFalse(collect(db)['published'])
            collect(db)
            self.assertEqual(db.execute("SELECT count(*) FROM signal_snapshots").fetchone()[0],20)
            self.assertEqual(db.execute("SELECT count(*) FROM active_regions").fetchone()[0],0)
            first = {"query":{"pages":[{"pageid":98,"lastrevid":7,"title":"File:Test.jpg","ns":6,
                     "imageinfo":[{"sha1":"sample","mime":"image/jpeg","extmetadata":{}}]}]},
                     "continue":{"gcmcontinue":"testnext","continue":"gcmcontinue||"}}
            import json
            with mock.patch.object(discover,"fetch",side_effect=[
                    (json.dumps(first).encode(),None), (b'{"batchcomplete":true}',None)]) as fetch:
                discover.scan(db,"Synthetic",1,1,True)
                discover.scan(db,"Synthetic",1,1,True)
                self.assertIn("gcmcontinue=testnext",fetch.call_args.args[0])
            with self.assertRaises(ValueError):
                decide(db,98,7,True,"missing grant",cid,"Author","Test")
            from triage import apply_batch
            from psycopg.types.json import Jsonb
            sample=dict(title="File:Synthetic.jpg",license="CC BY 2.0",artist="Synthetic",
                        licenseUrl="https://creativecommons.org/licenses/by/2.0/",credit="Synthetic",
                        sha1="abc",mime="image/jpeg")
            for page in (99,100):
                db.execute("INSERT INTO photo_review(page_id,revision,facts) VALUES (%s,1,%s)",(page,Jsonb(sample)))
            grant=dict(page=99,revision=1,action="approve",reason="Test only",collection=cid,author="Synthetic",
                       caption="Fixture",sha1="abc",creatorVerified=True,eventVerified=True,subjectRights=True,
                       embedding=True,storage=True,display=True,redistribution=True,original="https://example.invalid/a",
                       licenseEvidence="https://example.invalid/b",eventEvidence="https://example.invalid/c")
            apply_batch(db,[grant])
            with self.assertRaises(ValueError):
                apply_batch(db,[grant,grant|dict(page=100)],True)
            with self.assertRaises(ValueError):
                apply_batch(db,[grant|dict(display=False)],True)
            self.assertEqual(db.execute("SELECT count(*) FROM photo_review WHERE state='approved'").fetchone()[0],0)
            apply_batch(db,[grant],True)
            self.assertEqual(db.execute("SELECT state FROM photo_review WHERE page_id=99").fetchone()[0],"approved")
            decide(db,98,7,False,"Unverified image")
            self.assertEqual(db.execute("SELECT state FROM photo_review WHERE page_id=98").fetchone()[0],"rejected")
            source = {"kind": "rss", "name": "demo", "url": "https://example.org"}
            feed = b"<rss><channel><item><link>https://example.org/show</link></item></channel></rss>"
            with mock.patch.object(discover, "fetch", return_value=(feed,"tag")):
                discover.check(db, source, True)
                discover.check(db, source, True)
            self.assertEqual(db.execute("SELECT count(*) FROM discovery_inbox WHERE source='demo'").fetchone()[0], 1)
            with mock.patch.object(process, "refresh", side_effect=ValueError):
                with self.assertRaises(ValueError):
                    process.work(db)
            self.assertEqual(db.execute("SELECT attempts,status FROM processing_jobs").fetchone(), (1, "pending"))
            db.execute("UPDATE processing_jobs SET available_at=now()")
            with mock.patch.object(process, "refresh"):
                self.assertTrue(process.work(db))
                self.assertFalse(process.work(db))
