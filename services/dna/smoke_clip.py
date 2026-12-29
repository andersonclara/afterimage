"""Offline-capable CPU smoke test. No database, published images or persistent index."""
import hashlib
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

import app
from index_archive import Clip, build


def sample(number, color):
    buffer = BytesIO()
    Image.new("RGB", (224, 224), color).save(buffer, "PNG")
    content = buffer.getvalue()
    return number, hashlib.sha256(content).hexdigest(), content


with TemporaryDirectory() as directory:
    path = Path(directory) / "smoke.npz"
    rows = [sample(1, "blue"), sample(2, "red"), sample(3, "blue")]
    build(rows, Clip(), path)
    with patch.object(app, "INDEX", path), TestClient(app.app) as client:
        response = client.get("/similar/1", params={"sha256": rows[0][1]})
        response.raise_for_status()
        matches = response.json()["matches"]
        assert [item["id"] for item in matches] == [3, 2]
        assert abs(matches[0]["score"] - 1) < 1e-6
        print("CPU embedding, index reload and identical-image retrieval passed")
