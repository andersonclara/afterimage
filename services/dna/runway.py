"""Import a bounded, editorially reviewed file. Network discovery cannot publish directly."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
import psycopg
from psycopg.types.json import Jsonb


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def collection(db, row):
    house = row["house"].strip()
    if (not house or not row["title"].strip() or not 1990 <= row["year"] <= 2100
            or any(urlsplit(row[key]).scheme != "https" or not urlsplit(row[key]).hostname
                   for key in ("source", "calendar") if row.get(key))):
        raise ValueError("Invalid reviewed record")
    key = "editorial:" + house.casefold()
    edition = "runway:" + fingerprint([key, row["year"], row["season"], row["type"], row.get("edition")])
    checksum = fingerprint(row)
    existing = db.execute("""SELECT c.id,e.fingerprint FROM collections c JOIN runway_editions e
        ON c.id=e.collection_id WHERE c.source_key=%s""", (edition,)).fetchone()
    if existing and existing[1] == checksum:
        return existing[0]
    designer = db.execute("""INSERT INTO designers(name,source_key) VALUES (%s,%s)
        ON CONFLICT(source_key) DO UPDATE SET name=excluded.name RETURNING id""", (house, key)).fetchone()[0]
    if not row.get("institution"):
        db.execute("INSERT INTO fashion_houses VALUES (%s,%s) ON CONFLICT DO NOTHING", (key, house))
    cid = db.execute("""INSERT INTO collections(designer_id,source_key,title,season,year,collection_type,
        source_url,development_fixture) VALUES (%s,%s,%s,%s,%s,%s,%s,false)
        ON CONFLICT(source_key) DO UPDATE SET title=excluded.title,source_url=excluded.source_url RETURNING id""",
        (designer, edition, row["title"], row["season"], row["year"], row["type"], row["source"])).fetchone()[0]
    db.execute("""INSERT INTO runway_editions(collection_id,house_key,designer_credit,director_credit,
        fashion_week,city,show_date,scheduled_date,calendar_url,fingerprint)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(collection_id) DO UPDATE SET
        designer_credit=excluded.designer_credit,director_credit=excluded.director_credit,
        fashion_week=excluded.fashion_week,city=excluded.city,show_date=excluded.show_date,
        scheduled_date=excluded.scheduled_date,calendar_url=excluded.calendar_url,
        fingerprint=excluded.fingerprint,checked_at=now()""",
        (cid, None if row.get("institution") else key, row.get("designer"), row.get("director"),
         row.get("week"), row.get("city"), row.get("show"), row.get("scheduled"), row.get("calendar"), checksum))
    return cid


# Reviewed Commons revision, photographer and context. Frame 8 duplicates outfit 9.
FRAMES = {
    1: (1249787165, "Dark off-shoulder gown with geometric bodice"),
    2: (1249787201, "Asymmetric patterned dress with a single shoulder bow"),
    4: (1188817447, "Yellow flared skirt with a dark top"),
    5: (1249787205, "Blue layered look with a long open coat"),
    6: (1249787211, "Pale sculptural fan back and ruffled train"),
    7: (1249787216, "Pink sculptural dress with a ruffled hood"),
    9: (1249787227, "Blue tiered silhouette with matching headpiece"),
}


def commons(db, folder, number, cid):
    page = json.loads((folder / f"{number}.json").read_text(encoding="utf-8-sig"))
    info = page["imageinfo"][0]
    fields = info["extmetadata"]
    revision, caption = FRAMES[number]
    name = f"File:Fashion runway{number}.jpg"
    if (page["title"] != name or page["lastrevid"] != revision
            or fields["LicenseShortName"]["value"] != "CC0"
            or "Kwaku Berko" not in fields["Artist"]["value"]
            or fields["DateTimeOriginal"]["value"] != "2023-08-18"
            or "Accra Technical University" not in fields["ImageDescription"]["value"]
            or "Own work" not in fields["Credit"]["value"]
            or urlsplit(info["url"]).hostname != "upload.wikimedia.org"):
        raise ValueError("Review required for " + name)
    key = "commons:" + name
    if db.execute("SELECT 1 FROM looks WHERE source_key=%s", (key,)).fetchone():
        return
    data = (folder / f"{number}.jpg").read_bytes()
    if len(data) > 1_000_000 or hashlib.sha1(data).hexdigest() != info["sha1"]:
        raise ValueError("Commons file mismatch")
    digest = hashlib.sha256(data).hexdigest()
    with Image.open(io.BytesIO(data)) as image:
        if image.format != "JPEG" or image.width * image.height > 12_000_000:
            raise ValueError("Image rejected")
        image.load()
        db.execute("INSERT INTO image_blobs VALUES (%s,%s,%s,'image/jpeg',%s) ON CONFLICT DO NOTHING",
                   (digest, image.width, image.height, data))
    source = "https://commons.wikimedia.org/wiki/Special:PermanentLink/" + str(revision)
    asset = db.execute("""INSERT INTO image_assets(source_url,credit,license,rights_status,sha256,alt_text)
        VALUES (%s,'Kwaku Berko · Wikimedia Commons','CC0 1.0','approved',%s,%s) RETURNING id""",
        (source, digest, caption)).fetchone()[0]
    db.execute("""INSERT INTO runway_permissions VALUES (%s,'commons',%s,%s,%s,true,true,true,true)""",
               (asset, name, str(revision), Jsonb(page)))
    db.execute("""INSERT INTO looks(collection_id,image_asset_id,source_key,title)
                  VALUES (%s,%s,%s,%s)""", (cid, asset, key, caption))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("review", type=Path)
    parser.add_argument("--photos", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    rows = json.loads((args.review / "editions.json").read_text(encoding="utf-8-sig"))
    if len(rows) > 18:
        raise ValueError("Review batch exceeds approval")
    with psycopg.connect() as db, db.transaction(force_rollback=not args.apply):
        for row in rows:
            cid = collection(db, row)
            if args.photos and row["house"] == "Accra Technical University" and row.get("show") == "2023-08-18":
                for n in FRAMES:
                    commons(db, args.review, n, cid)
        print(json.dumps(dict(applied=args.apply, editions=len(rows),
                              visible=db.execute("SELECT count(*) FROM runway_access").fetchone()[0])))
