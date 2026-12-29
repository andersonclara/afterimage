from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query
import numpy as np
from index_archive import INDEX, version
from ranking import normalize, rank


@asynccontextmanager
async def lifespan(app):
    with np.load(INDEX, allow_pickle=False) as data:
        ids, hashes, vectors = data["ids"], data["hashes"], data["vectors"]
        if (str(data["version"]) != version() or vectors.shape != (len(ids), 512)
                or len(hashes) != len(ids) or not np.all(ids[1:] > ids[:-1])):
            raise ValueError("Incompatible index")
        app.state.index = (ids, hashes, normalize(vectors))
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/similar/{look}")
def similar(look: int, sha256: str, limit: int = Query(12, ge=1, le=32)):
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
