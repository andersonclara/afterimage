"""Single index writer. Run once or poll continuously, outside Spring."""
import argparse
import tempfile
import pathlib
import json
from functools import cache
import time

import numpy as np
import psycopg
from index_archive import Clip, INDEX, MODEL, REVISION, SQL, build, version
from ranking import normalize

# Restricted prompt vocabulary, not labels from a trained garment classifier.
PROMPTS = {
    "silhouette": ["fitted", "flared", "oversized", "straight cut"],
    "color": ["blue", "yellow", "red", "pink", "black", "white", "green"],
    "texture": ["smooth", "ruffled", "ribbed", "quilted"],
    "construction": ["layered", "pleated", "draped", "tailored"],
}
CLASSIFIER = version() + "/candidate-v2"


@cache
def concepts():
    from transformers import CLIPTextModelWithProjection, CLIPTokenizer
    import torch
    tokenizer = CLIPTokenizer.from_pretrained(MODEL, revision=REVISION)
    text = CLIPTextModelWithProjection.from_pretrained(MODEL, revision=REVISION, use_safetensors=False).eval()
    with torch.inference_mode():
        return {key: normalize(text(**tokenizer([f"a photograph of a {word} garment" for word in words],
                                                return_tensors="pt", padding=True)).text_embeds.numpy())
                for key, words in PROMPTS.items()}


@cache
def encoder():
    return Clip()


def classify(scores):
    # Conservative abstention heuristic. These are cosine gaps, not probabilities.
    best = int(np.argmax(scores))
    margin = float(scores[best] - np.partition(scores, -2)[-2])
    state = "unknown" if scores[best] < .18 or margin < .004 else (
        "uncertain" if margin < .015 else "candidate")
    return best, margin, state


def refresh(db):
    cached = {}
    if INDEX.exists():
        with np.load(INDEX, allow_pickle=False) as old:
            if str(old["version"]) == version():
                cached = dict(zip(old["hashes"], old["vectors"]))
    calculated = 0

    def encode(data):
        import hashlib
        nonlocal calculated
        digest = hashlib.sha256(data).hexdigest()
        if digest not in cached:
            cached[digest] = encoder()(data)
            calculated += 1
        return cached[digest]

    with db.transaction():
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        with db.cursor(name="eligible") as cursor:
            cursor.itersize = 8
            cursor.execute(SQL)
            count = build(cursor, encode, INDEX)
        with np.load(INDEX, allow_pickle=False) as snapshot:
            done = {row[0] for row in db.execute(
                "SELECT digest FROM visual_candidates WHERE model=%s GROUP BY digest HAVING count(*)=%s",
                (CLASSIFIER,len(PROMPTS)))}
            for digest, vector in zip(snapshot["hashes"], snapshot["vectors"]):
                if digest in done:
                    continue
                for dimension, matrix in concepts().items():
                    scores = matrix @ vector
                    best, margin, state = classify(scores)
                    db.execute("""INSERT INTO visual_candidates VALUES (%s,%s,%s,%s,%s,%s,%s)
                         ON CONFLICT DO NOTHING""", (str(digest), CLASSIFIER, dimension,
                         PROMPTS[dimension][best] if state != "unknown" else "unknown", float(scores[best]), state, margin))
        db.execute("REFRESH MATERIALIZED VIEW runway_observations")
    import os
    if os.getenv('DNA_PARSER'):
        from garment_index import refresh_regions
        print(json.dumps({'regionInputs':refresh_regions(db,encoder())}),flush=True)
    from forecast import collect
    with db.transaction():
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        print(json.dumps(collect(db)),flush=True)
    print(json.dumps({"indexed": count, "computed": calculated, "reused": count-calculated}), flush=True)


def work(db):
    if not db.execute("SELECT pg_try_advisory_lock(4637273)").fetchone()[0]:
        return False
    try:
        jobs = db.execute("""UPDATE processing_jobs SET status='running',changed_at=now(),attempts=attempts+1
              WHERE (status='pending' AND available_at<=now()) OR status='running' RETURNING id""").fetchall()
        if not jobs:
            return False
        ids = [job[0] for job in jobs]
        try:
            refresh(db)
            db.execute("""UPDATE processing_jobs SET status='complete',changed_at=now(),last_error=NULL
                          WHERE id=ANY(%s)""", (ids,))
        except Exception as error:
            db.execute("""UPDATE processing_jobs SET status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'pending' END,
                last_error=%s,changed_at=now(),available_at=now()+interval '30 seconds'*attempts
                WHERE id=ANY(%s)""", (type(error).__name__, ids))
            raise
        return True
    finally:
        db.execute("SELECT pg_advisory_unlock(4637273)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--retry-failed", action="store_true")
    args = parser.parse_args()
    with psycopg.connect(autocommit=True) as db:
        if args.refresh or not INDEX.exists():
            db.execute("INSERT INTO processing_jobs DEFAULT VALUES")
        if args.retry_failed:
            db.execute("UPDATE processing_jobs SET status='pending', attempts=0,available_at=now() WHERE status='failed'")
        while True:
            try:
                work(db)
            except Exception as exc:
                print(json.dumps({"error": type(exc).__name__}), flush=True)
                if not args.watch:
                    raise
            if not args.watch:
                break
            pathlib.Path(tempfile.gettempdir(), "heartbeat").touch()
            time.sleep(15)
