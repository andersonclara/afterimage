"""No files written. Stress test with synthetic border noise, not a relevance benchmark."""
from io import BytesIO
from time import perf_counter

import numpy as np
from PIL import Image
import psycopg

from index_archive import Clip
from ranking import normalize


def test_view(rgb, foreground):
    if foreground:
        # Rough edge-color mask only. This is not a learned garment segmentation model.
        edges = np.concatenate([rgb[:, :8], rgb[:, -8:]], axis=1)
        background = np.median(edges, axis=(0, 1))
        distance = np.linalg.norm(rgb - background, axis=2)
        rgb = rgb.copy()
        rgb[distance < 42] = 127
    buffer = BytesIO()
    Image.fromarray(rgb).save(buffer, format="PNG")
    return buffer.getvalue()


if __name__ == "__main__":
    with psycopg.connect() as db:
        db.read_only = True
        rows = db.execute("""SELECT b.content FROM runway_access a JOIN image_blobs b
            ON a.sha256=b.sha256 WHERE a.searchable ORDER BY a.id LIMIT 24""").fetchall()
    encoder = Clip()
    rng = np.random.default_rng(29)
    pairs = []
    for data, in rows:
        original = np.asarray(Image.open(BytesIO(data)).convert("RGB").resize((320,448)))
        noisy = original.copy()
        for start in (0,272):
            noisy[:,start:start+48] = rng.integers(0,256,(448,48,3),dtype=np.uint8)
        pairs.append((original,noisy))
    for mask in (False,True):
        start = perf_counter()
        gallery, queries = [normalize([encoder(test_view(pair[i],mask)) for pair in pairs]) for i in (0,1)]
        scores = queries @ gallery.T
        print(dict(mask=mask,correct=int((scores.argmax(1)==np.arange(len(rows))).sum()),
                   total=len(rows),median_cosine=round(float(np.median(scores.diagonal())),4),
                   seconds=round(perf_counter()-start,2)))
