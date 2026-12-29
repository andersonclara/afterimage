"""Bounded, reviewed Costume Institute pilot. No search or bulk import."""
from hashlib import sha256
from io import BytesIO
import json
import re
from urllib.request import HTTPRedirectHandler, build_opener

from PIL import Image
import psycopg
from psycopg.types.json import Jsonb

API = "https://collectionapi.metmuseum.org/public/collection/v1/objects/"
CATALOG = "https://www.metmuseum.org/art/collection/search/"
POLICY = "https://www.metmuseum.org/hubs/open-access"
CC0 = "https://creativecommons.org/publicdomain/zero/1.0/"
PILOT = {
    159193: "2009.300.64", 155770: "2009.300.1094a–g",
    159303: "2009.300.73a, b", 159187: "2009.300.635a, b",
    159304: "2009.300.74", 155966: "2009.300.127",
    156423: "2009.300.1681", 159244: "2009.300.686a, b",
    159482: "2009.300.900", 81708: "C.I.42.88",
}
# Curated authority links only. The source's role alone cannot identify a person.
PEOPLE = {162762: "Charles Frederick Worth", 27724: "Jean-Philippe Worth"}
HOUSES = {165602: "House of Worth"}


class MetRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        expected = req.full_url.replace("https://images.metmuseum.org/", "https://images2.metmuseum.org/")
        if expected == req.full_url or newurl != expected:
            raise ValueError("Unreviewed image redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read(url, limit):
    with build_opener(MetRedirect).open(url, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Response exceeds pilot size limit")
    return data


def eligible(record):
    return (record.get("isPublicDomain") is True
            and not (record.get("rightsAndReproduction") or "").strip()
            and bool(re.fullmatch(r"https://images\.metmuseum\.org/CRDImages/ci/web-large/[\w.-]+\.jpg",
                                  record.get("primaryImageSmall") or "", re.I)))


def dates(record):
    label = record.get("objectDate") or None
    first, last = record.get("objectBeginDate"), record.get("objectEndDate")
    if (first, last) == (0, 0) or (first is not None and last is not None and first > last):
        return label, None, None
    return label, first, last


def credits(db, revision, record):
    for position, item in enumerate(record.get("constituents") or []):
        name, role = item.get("name"), item.get("role")
        if not name:
            continue
        number = item.get("constituentID")
        key = f"met:{number}"
        house = person = None
        if role == "Design House" and HOUSES.get(number) == name:
            db.execute("INSERT INTO fashion_houses VALUES (%s,%s) ON CONFLICT DO NOTHING", (key, name))
            house = key
        if role == "Designer" and PEOPLE.get(number) == name:
            db.execute("INSERT INTO individual_designers VALUES (%s,%s) ON CONFLICT DO NOTHING", (key, name))
            person = key
        db.execute("INSERT INTO object_credits VALUES (%s,%s,%s,%s,%s,%s)",
                   (revision, position, name, role, house, person))


def fingerprint_for(record, digest):
    # Measurement order varies across API reads. Preserve the original payload in JSONB.
    comparable = dict(record)
    if isinstance(record.get("measurements"), list):
        comparable["measurements"] = sorted(record["measurements"],
                                            key=lambda value: json.dumps(value, sort_keys=True))
    return sha256(json.dumps([comparable, digest, POLICY, CC0], sort_keys=True).encode()).hexdigest()


def ingest(db, number, record, fetch=read):
    if (number not in PILOT or record.get("objectID") != number
            or record.get("accessionNumber") != PILOT[number]
            or record.get("department") != "Costume Institute"
            or record.get("objectURL") != CATALOG + str(number)):
        raise ValueError(f"Review identity for {number}")
    source = db.execute("""
        INSERT INTO historical_sources(provider,external_id) VALUES ('met',%s)
        ON CONFLICT(provider,external_id) DO UPDATE SET external_id=excluded.external_id
        RETURNING id""", (str(number),)).fetchone()[0]
    local = db.execute("SELECT storage_allowed FROM museum_garments WHERE source_id=%s FOR UPDATE",
                       (source,)).fetchone()
    allowed = eligible(record) and (local is None or local[0])
    digest = None
    url = record.get("primaryImageSmall")
    if allowed:
        data = fetch(url, 5_000_000)
        with Image.open(BytesIO(data)) as image:
            if image.format != "JPEG" or image.width * image.height > 20_000_000:
                raise ValueError("Invalid Met image")
            image.load()
            digest = sha256(data).hexdigest()
            db.execute("""INSERT INTO image_blobs(sha256,width,height,media_type,content)
                          VALUES (%s,%s,%s,'image/jpeg',%s) ON CONFLICT DO NOTHING""",
                       (digest, image.width, image.height, data))
    fingerprint = fingerprint_for(record, digest)
    current = db.execute("""
        SELECT r.metadata,r.digest,r.policy_url,r.license_url
        FROM museum_garments g JOIN source_revisions r ON r.id=g.revision_id
        WHERE g.source_id=%s""", (source,)).fetchone()
    if (current and current[2:] == (POLICY, CC0 if allowed else None)
            and fingerprint_for(current[0], current[1]) == fingerprint):
        return source, digest
    revision = db.execute("""
        INSERT INTO source_revisions(source_id,api_url,metadata,fingerprint,image_url,digest,
            license_url,policy_url,storage_allowed,embedding_allowed,display_allowed,redistribution_allowed)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT DO NOTHING RETURNING id""",
        (source, API + str(number), Jsonb(record), fingerprint, url, digest,
         CC0 if allowed else None, POLICY, allowed, allowed, allowed, allowed)).fetchone()
    if revision:
        revision_id = revision[0]
        credits(db, revision_id, record)
    else:
        revision_id = db.execute("SELECT id FROM source_revisions WHERE source_id=%s AND fingerprint=%s",
                                 (source, fingerprint)).fetchone()[0]
    db.execute("""
        INSERT INTO museum_garments(source_id,revision_id,accession,title,date_label,earliest_year,
            latest_year,materials,credit,citation,storage_allowed,embedding_allowed,
            display_allowed,redistribution_allowed)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        ON CONFLICT(source_id) DO UPDATE SET revision_id=excluded.revision_id,
            title=excluded.title,date_label=excluded.date_label,earliest_year=excluded.earliest_year,
            latest_year=excluded.latest_year,materials=excluded.materials,credit=excluded.credit,
            citation=excluded.citation""",
        (source, revision_id, PILOT[number], record["title"], *dates(record),
         record.get("medium") or None, record.get("creditLine") or None, record["objectURL"],
         allowed, allowed, allowed, allowed))
    return source, digest


if __name__ == "__main__":
    if len(PILOT) > 10:
        raise ValueError("Pilot limit exceeded")
    with psycopg.connect(autocommit=True) as connection:
        for number in PILOT:
            record = json.loads(read(API + str(number), 500_000))
            with connection.transaction():
                source, digest = ingest(connection, number, record)
            print(number, source, digest or "withheld")
