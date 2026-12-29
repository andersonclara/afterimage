import hashlib
import io
import os
from pathlib import Path
import re
import tempfile

import numpy as np
from ranking import normalize

MODEL = "openai/clip-vit-base-patch32"
REVISION = os.getenv("CLIP_REVISION", "3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268")
INDEX = Path(os.getenv("DNA_INDEX", "archive.npz"))
SQL = """
SELECT l.id, b.sha256, b.content
FROM looks l JOIN collections c ON c.id = l.collection_id
JOIN image_assets i ON i.id = l.image_asset_id
JOIN image_blobs b ON b.sha256 = i.sha256
WHERE NOT c.development_fixture AND i.rights_status = 'approved'
UNION ALL
SELECT -g.id, b.sha256, b.content
FROM visible_garments g JOIN image_blobs b ON b.sha256=g.digest
WHERE g.searchable
ORDER BY 1
"""


def version():
    revision = REVISION
    if not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("Pin CLIP_REVISION to a full commit hash")
    return f"{MODEL}@{revision}/rgb-v1"


class Clip:
    def __init__(self):
        import torch
        from transformers import CLIPImageProcessor, CLIPVisionModelWithProjection
        self.torch = torch
        revision = REVISION
        self.processor = CLIPImageProcessor.from_pretrained(MODEL, revision=revision)
        self.model = CLIPVisionModelWithProjection.from_pretrained(
            MODEL, revision=revision, use_safetensors=False).cpu().eval()

    def __call__(self, content):
        from PIL import Image
        with Image.open(io.BytesIO(content)) as image, self.torch.inference_mode():
            if image.width * image.height > 40_000_000:
                raise ValueError("Image exceeds pixel budget")
            inputs = self.processor(images=image.convert("RGB"), return_tensors="pt")
            return self.model(**inputs).image_embeds[0].numpy()


def build(rows, encode, destination):
    ids, hashes, vectors = [], [], []
    for look, digest, content in rows:
        if hashlib.sha256(content).hexdigest() != digest:
            raise ValueError(f"Blob mismatch for look {look}")
        ids.append(look)
        hashes.append(digest)
        vectors.append(encode(content))
    matrix = normalize(vectors) if ids else np.empty((0, 512))
    if matrix.shape != (len(ids), 512):
        raise ValueError("Unexpected CLIP dimension")
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as output:
        np.savez(output, version=version(), ids=ids, hashes=hashes, vectors=matrix)
    os.replace(output.name, destination)
    return len(ids)


if __name__ == "__main__":
    import psycopg
    version()
    encoder = Clip()
    with psycopg.connect() as db:
        db.read_only = True
        with db.cursor(name="archive") as cursor:
            cursor.itersize = 8
            cursor.execute(SQL)
            count = build(cursor, encoder, INDEX)
            print(version(), count, "approved images indexed")
