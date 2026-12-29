from contextlib import asynccontextmanager
from functools import lru_cache
from threading import Lock
from fastapi import Body
from index_archive import Clip
from fastapi import FastAPI, HTTPException, Query
import numpy as np
from index_archive import INDEX, version
from ranking import normalize, rank, topk
from pydantic import BaseModel, Field
import base64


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


@app.get("/health")
def health():
    reload_index()
    return {"ready": True, "count": len(app.state.index[0])}


def results(vector, allowed=None, limit=24):
    ids, hashes, vectors = app.state.index
    scores = vectors @ vector
    subset = np.arange(len(ids)) if allowed is None else np.flatnonzero(np.isin(ids, allowed))
    return {"version": version(), "matches": [
        {"id": int(ids[i]), "sha256": str(hashes[i]), "score": float(scores[i])}
        for i in subset[topk(scores[subset], limit)]
    ]}


@app.get("/compare/{key}")
def compare(key: int, sha256: str):
    reload_index()
    ids, hashes, vectors = app.state.index
    pos = int(np.searchsorted(ids, key))
    if pos == len(ids) or ids[pos] != key or hashes[pos] != sha256:
        raise HTTPException(404, "Missing query")
    return results(vectors[pos])


def encode_upload(content):
    if len(content) > 4_000_000 or not content.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")):
        raise HTTPException(400, "Expected a JPEG or PNG up to 4 MB")
    from scanner import png
    reload_index()
    if not lock.acquire(blocking=False):
        raise HTTPException(429,"Inference already in progress")
    try:
        return normalize([upload_encoder()(png(checked_image(content)))])[0]
    finally:
        lock.release()


@app.post("/compare")
def upload(content: bytes = Body(media_type="application/octet-stream")):
    return results(encode_upload(content))


class Search(BaseModel):
    allowed: list[int] = Field(max_length=100000)
    limit: int = Field(ge=1, le=32)
    key: int | None = None
    digest: str | None = None
    content: str | None = None


@app.post("/rank")
def search(query: Search):
    reload_index()
    ids, hashes, vectors = app.state.index
    if query.content:
        vector = encode_upload(base64.b64decode(query.content, validate=True))
    else:
        if query.key is None:
            raise HTTPException(400, "Missing query")
        pos = int(np.searchsorted(ids,query.key))
        if pos == len(ids) or ids[pos] != query.key or hashes[pos] != query.digest:
            raise HTTPException(404, "Missing query")
        vector = vectors[pos]
    return results(vector,query.allowed,query.limit)


def checked_image(content):
    from PIL import Image
    from scanner import decode
    try:
        return decode(content)
    except (OSError,ValueError,SyntaxError,Image.DecompressionBombError):
        raise HTTPException(400,"Invalid or oversized image")


@app.post("/scan")
def analyze(content: bytes = Body(media_type="application/octet-stream")):
    from scanner import scan
    if not lock.acquire(blocking=False):
        raise HTTPException(429,"Inference already in progress")
    try:
        image=checked_image(content)
        reload_index()
        ids=app.state.index[0]
        def match(vector):
            return results(vector,ids[ids>0],6)["matches"] + results(vector,ids[ids<0],6)["matches"]
        return scan(image,upload_encoder(),match)
    finally:
        lock.release()


from analyst import Request as ResearchRequest, answer


@app.post("/analyst")
def research(request: ResearchRequest):
    return answer(request)
