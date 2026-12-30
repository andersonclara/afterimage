from io import BytesIO
import os
from pathlib import Path
from unittest import TestCase, skipUnless

from PIL import Image
import psycopg

from met import CATALOG, PILOT, dates, eligible, fingerprint_for, ingest


def example(number):
    # Synthetic inputs confined to the rolled-back test schema.
    return dict(objectID=number, accessionNumber=PILOT[number], department="Costume Institute",
                objectURL=CATALOG + str(number), title="Test only", isPublicDomain=True,
                primaryImageSmall="https://images.metmuseum.org/CRDImages/ci/web-large/test.jpg")


class MetadataTest(TestCase):
    def test_incomplete_and_approximate(self):
        self.assertEqual(dates({}), (None, None, None))
        self.assertEqual(dates(dict(objectDate="ca. 1882", objectBeginDate=1880, objectEndDate=1884)),
                         ("ca. 1882", 1880, 1884))
        self.assertEqual(dates(dict(objectDate="19th century")), ("19th century", None, None))
        self.assertEqual(dates(dict(objectBeginDate=0, objectEndDate=0)), (None, None, None))
        self.assertEqual(dates(dict(objectBeginDate=1880)), (None, 1880, None))

    def test_ambiguous_rights_and_foreign_hosts(self):
        record = example(159193)
        self.assertTrue(eligible(record))
        for changes in (dict(isPublicDomain=None), dict(isPublicDomain="true"),
                        dict(rightsAndReproduction="Contact owner"), dict(primaryImageSmall=""),
                        dict(primaryImageSmall="https://example.com/photo.jpg")):
            self.assertFalse(eligible(record | changes))

    def test_measurement_order(self):
        a = dict(measurements=[{"value": 1}, {"value": 2}])
        b = dict(measurements=list(reversed(a["measurements"])))
        self.assertEqual(fingerprint_for(a, "a"), fingerprint_for(b, "a"))
        self.assertNotEqual(fingerprint_for(a, "a"), fingerprint_for(b, "b"))


@skipUnless(os.getenv("MET_TEST_DATABASE"), "requires isolated PostgreSQL")
class ImportTest(TestCase):
    def test_reimport_deduplication_and_withdrawal(self):
        output = BytesIO()
        Image.new("RGB", (3, 3)).save(output, "JPEG")

        def fetch(url, limit):
            return output.getvalue()

        with psycopg.connect(os.environ["MET_TEST_DATABASE"]) as db, db.transaction(force_rollback=True):
            db.execute("CREATE SCHEMA met_test")
            db.execute("SET LOCAL search_path = met_test")
            folder = Path(__file__).resolve().parents[1] / "api/src/main/resources/db/migration"
            for migration in sorted(folder.glob("V[1234567]__*.sql")):
                db.execute(migration.read_text(encoding="utf8"))
            a, b = example(159193), example(159303)
            with self.assertRaises(ValueError):
                ingest(db, 159193, b, fetch)
            source, _ = ingest(db, 159193, a, fetch)
            ingest(db, 159193, a, fetch)
            ingest(db, 159303, b, fetch)
            for table, count in [("museum_garments", 2), ("visible_garments", 2),
                                 ("image_blobs", 1), ("source_revisions", 2), ("looks", 0)]:
                self.assertEqual(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], count)
            from unittest.mock import patch
            import numpy as np
            from garment_index import refresh_regions
            with patch.dict("os.environ",{"DNA_PARSER":"fixture"}), patch("garment_index.segment",
                    return_value=(np.full((3,3),7),np.ones((3,3)))), patch("garment_index.attributes",return_value=[]):
                self.assertEqual(refresh_regions(db,lambda _:np.ones(512)),1)
                self.assertEqual(refresh_regions(db,lambda _:None),0)
            self.assertEqual(db.execute("SELECT count(*) FROM active_regions").fetchone()[0],2)
            db.execute("UPDATE museum_garments SET embedding_allowed=false WHERE source_id=%s", (source,))
            ingest(db, 159193, a, fetch)
            self.assertEqual(db.execute("SELECT searchable,redistributable FROM visible_garments WHERE id=%s",
                                        (source,)).fetchone(), (False, True))
            self.assertEqual(db.execute("SELECT count(*) FROM active_regions").fetchone()[0],1)
            db.execute("UPDATE museum_garments SET redistribution_allowed=false,embedding_allowed=true")
            self.assertEqual(db.execute("SELECT count(*) FROM active_regions").fetchone()[0],0)
            self.assertEqual(db.execute("SELECT searchable,redistributable FROM visible_garments LIMIT 1")
                             .fetchone(), (True, False))
            db.execute("UPDATE museum_garments SET display_allowed=false WHERE source_id=%s", (source,))
            self.assertEqual(db.execute("SELECT count(*) FROM visible_garments").fetchone()[0], 1)
            ingest(db, 159303, b | dict(isPublicDomain=False), None)
            self.assertEqual(db.execute("SELECT count(*) FROM visible_garments").fetchone()[0], 0)
            db.execute("UPDATE museum_garments SET storage_allowed=false")
            ingest(db, 159193, a, None)
            self.assertEqual(db.execute("SELECT count(*) FROM visible_garments").fetchone()[0], 0)
