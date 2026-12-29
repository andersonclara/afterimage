import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock
import numpy as np
from fastapi.testclient import TestClient
import app
from index_archive import build, version


class IndexTest(TestCase):
    def test_round_trip_and_stale_image(self):
        # Numeric test inputs only. Never inserted into the archive.
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.npz"
            rows = [(i, hashlib.sha256(bytes([i])).hexdigest(), bytes([i])) for i in (1, 2)]
            build(rows, lambda content: np.ones(512), path)
            with mock.patch.object(app, "INDEX", path), TestClient(app.app) as client:
                self.assertEqual(client.get("/similar/1?sha256=stale").status_code, 404)
                response = client.get("/similar/1", params={"sha256": rows[0][1]}).json()
                self.assertEqual(response["version"], version())
                self.assertEqual([hit["id"] for hit in response["matches"]], [2])
            with mock.patch.object(app, "INDEX", path), mock.patch.object(app, "version", return_value="different"):
                with self.assertRaises(ValueError), TestClient(app.app):
                    pass

    def test_museum_and_runway_keys_never_mix(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.npz"
            rows = [(i, hashlib.sha256(str(i).encode()).hexdigest(), str(i).encode())
                    for i in (-2, -1, 1, 2)]
            build(rows, lambda content: np.ones(512), path)
            with mock.patch.object(app, "INDEX", path), TestClient(app.app) as client:
                response = client.get("/compare/-2", params={"sha256": rows[0][1]})
                self.assertEqual(len(response.json()["matches"]), 4)
                self.assertEqual(client.post("/compare", content=b"bad", headers={
                    "Content-Type": "application/octet-stream"}).status_code, 400)
                response=client.post("/rank",json={"allowed":[-2,2],"key":-1,"digest":rows[1][1],"limit":1})
                self.assertEqual([m["id"] for m in response.json()["matches"]],[-2])
                self.assertEqual(client.post("/rank",json={"allowed":[],"limit":100}).status_code,422)
                for i, digest, _ in rows:
                    response = client.get(f"/similar/{i}", params={"sha256": digest}).json()
                    self.assertEqual([hit["id"] for hit in response["matches"]],
                                     [3 - i if i > 0 else -3 - i])

    def test_empty(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.npz"
            build([], None, path)
            with mock.patch.object(app, "INDEX", path), TestClient(app.app) as client:
                self.assertEqual(client.get("/similar/1?sha256=missing").status_code, 404)
