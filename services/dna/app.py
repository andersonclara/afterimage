from contextlib import asynccontextmanager
from functools import lru_cache
from threading import Lock
from fastapi import Body
from index_archive import Clip
from fastapi import FastAPI, HTTPException, Query
import numpy as np
from index_archive import INDEX, version
from ranking import normalize, rank


@asynccontextmanager
async def lifespan(app):
    app.state.stamp = None
    reload_index()
    yield


def reload_index():
    stamp = INDEX.stat().st_mtime_ns
    if getattr(app.state, "stamp", None) == stamp:
        return
    with np.load(INDEX, allow_pickle=False) as data:
        ids, hashes, vectors = data["ids"], data["hashes"], data["vectors"]
        if (str(data["version"]) != version() or vectors.shape != (len(ids), 512)
                or len(hashes) != len(ids) or not np.all(ids[1:] > ids[:-1])):
            raise ValueError("Incompatible index")
        app.state.index = (ids, hashes, normalize(vectors))
    app.state.stamp = stamp


app = FastAPI(lifespan=lifespan)


@app.get("/similar/{look}")
def similar(look: int, sha256: str, limit: int = Query(12, ge=1, le=32)):
    reload_index()
    ids, hashes, vectors = app.state.index
    # Negative internal keys identify museum records. Keep runway responses homogeneous.
    split = int(np.searchsorted(ids, 0))
    group = slice(None, split) if look < 0 else slice(split, None)
    ids, hashes, vectors = ids[group], hashes[group], vectors[group]
    pos = int(np.searchsorted(ids, look))
    if pos == len(ids) or ids[pos] != look or hashes[pos] != sha256:
        raise HTTPException(404, "Look not indexed")
    return {"version": version(), "matches": [
        {"id": int(ids[i]), "sha256": str(hashes[i]), "score": score}
        for i, score in rank(vectors, pos, limit)
    ]}

lock = Lock()


@lru_cache(maxsize=1)
def upload_encoder():
    return Clip()


def results(vector):
    ids, hashes, vectors = app.state.index
    scores = vectors @ vector
    return {"version": version(), "matches": [
        {"id": int(ids[i]), "sha256": str(hashes[i]), "score": float(scores[i])}
        for i in np.argsort(-scores, kind="stable")[:100]
    ]}


@app.get("/compare/{key}")
def compare(key: int, sha256: str):
    reload_index()
    ids, hashes, vectors = app.state.index
    pos = int(np.searchsorted(ids, key))
    if pos == len(ids) or ids[pos] != key or hashes[pos] != sha256:
        raise HTTPException(404, "Missing query")
    return results(vectors[pos])


@app.post("/compare")
def upload(content: bytes = Body(media_type="application/octet-stream")):
    if len(content) > 4_000_000 or not content.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):
        raise HTTPException(400, "Expected a JPEG or PNG up to 4 MB")
    import io
    from PIL import Image
    reload_index()
    with lock:
        try:
            with Image.open(io.BytesIO(content)) as image:
                if image.width * image.height > 12_000_000:
                    raise ValueError()
                image.load()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            raise HTTPException(400, "Invalid or oversized image")
        return results(normalize([upload_encoder()(content)])[0])
