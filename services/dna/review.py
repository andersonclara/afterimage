"""Private, terminal-based rights review. No operator routes on the public site."""
import argparse
import hashlib
import io
import json
import re
from urllib.parse import urlencode, urlsplit

import psycopg
from psycopg.types.json import Jsonb
from PIL import Image

from discover import fetch

LICENSES = {"CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
            **{f"CC BY {v}": f"https://creativecommons.org/licenses/by/{v}/"
               for v in ("2.0", "2.5", "3.0", "4.0")}}


def validate(facts):
    license_name = facts["license"]
    if (license_name not in LICENSES or facts.get("restrictions") or not facts.get("artist")
            or not facts.get("sha1") or not facts.get("title") or not facts.get("credit")
            or facts.get("mime") != "image/jpeg"
            or re.search("review needed|disputed|deletion request|personality rights warning",
                         facts.get("categories", ""), re.I)):
        raise ValueError("Missing evidence, rights conflict or unsupported license")
    if facts.get("licenseUrl", "").rstrip("/") != LICENSES[license_name].rstrip("/"):
        raise ValueError("License URL mismatch")


def decide(db, page, revision, approve, note, collection=None, author=None, caption=None):
    if not note.strip():
        raise ValueError("Document the decision")
    with db.transaction():
        row = db.execute("""SELECT facts FROM photo_review WHERE page_id=%s AND revision=%s
            AND state IN ('pending','failed') FOR UPDATE""", (page, revision)).fetchone()
        if not row:
            raise ValueError("Not pending")
        if approve:
            validate(row[0])
            db.execute("SELECT pg_advisory_xact_lock(4637274)")
            if db.execute("""SELECT 1 FROM photo_review WHERE state IN ('approved','processing','published')
                AND (page_id=%s OR facts->>'sha1'=%s)""",(page,row[0]['sha1'])).fetchone():
                raise ValueError("Page or source bytes already accepted")
            if not collection or not author or not author.strip() or not caption or not caption.strip():
                raise ValueError("Collection, author and caption required")
        db.execute("""UPDATE photo_review SET state=%s,collection_id=%s,attribution=%s,caption=%s,
            reviewed_at=now(),updated_at=now(),evidence=%s,attempts=0,error=NULL
            WHERE page_id=%s AND revision=%s""",
            ("approved" if approve else "rejected",collection,author,caption,note,page,revision))


def safe(value):
    return "".join(c if c.isprintable() else " " for c in str(value))


def inspect_queue(db, query):
    offset = 0
    while True:
        rows = db.execute("""SELECT page_id,revision,facts FROM photo_review
            WHERE state IN ('pending','failed') AND strpos(lower(facts::text),lower(%s))>0
            ORDER BY page_id,revision DESC LIMIT 21 OFFSET %s""",(query,offset)).fetchall()
        if not rows and offset:
            offset -= 20
            continue
        for i,(page,revision,facts) in enumerate(rows[:20]):
            print(i+1, safe(facts["title"]), safe(facts.get("license")))
        if not rows:
            return
        action = input("Number to review, n/p for pages, /search term, Enter to exit > ")
        if not action:
            return
        if action.startswith("/"):
            query = action[1:]
            offset = 0
            continue
        if action in ("n","p"):
            if action == "p":
                offset = max(0, offset - 20)
            elif len(rows) > 20:
                offset += 20
            continue
        if not action.isdigit() or not 1 <= int(action) <= min(20,len(rows)):
            continue
        page,revision,facts = rows[int(action)-1]
        print(f"https://commons.wikimedia.org/wiki/Special:PermanentLink/{revision}")
        print(json.dumps(facts, ensure_ascii=True, indent=2))
        command = input("Verify original, model rights, event and license. approve / reject / skip > ")
        if command not in ("approve","reject"):
            continue
        note = input("Decision and evidence URL > ")
        if command == "reject":
            decide(db,page,revision,False,note)
            continue
        if input("Independently verified creator, subject rights, event, storage, display, embeddings and redistribution? Type verified > ")!="verified":
            continue
        from triage import evidence
        note=json.dumps(dict(reason=note,original=evidence(input("Original source URL > ")),
                             licenseEvidence=evidence(input("Rights proof URL > ")),
                             eventEvidence=evidence(input("Event evidence URL > ")),allUsesVerified=True))
        house = input("Find a collection by house > ")
        for row in db.execute("SELECT id,house,title,kind FROM edition_index WHERE house ILIKE %s ORDER BY year DESC LIMIT 25",
                              ("%" + house + "%",)):
            print(safe(row))
        decide(db,page,revision,True,note,int(input("Verified collection ID > ")),
               input("Exact photographer credit > "),input("Accurate caption > "))


def thumbnail(page,rev,facts,bound):
    from discover import photo_facts
    validate(facts)
    url = "https://commons.wikimedia.org/w/api.php?" + urlencode(dict(action="query",pageids=page,
        prop="info|imageinfo",iiprop="url|sha1|mime|extmetadata",iiurlwidth=bound,format="json",formatversion=2))
    body,_ = fetch(url,None,2)
    item = json.loads(body)["query"]["pages"][0]
    fresh = photo_facts(item)
    validate(fresh)
    if item["lastrevid"] != rev or item["pageid"] != page or any(
            facts[k] != fresh[k] for k in ("sha1","license","title","artist")):
        raise ValueError("Source changed")
    thumb = item["imageinfo"][0]["thumburl"]
    if (urlsplit(thumb).hostname not in {"thumb.wikimedia.org","upload.wikimedia.org"}
            or not urlsplit(thumb).path.startswith("/wikipedia/commons/thumb/")):
        raise ValueError("Untrusted media host")
    data,_ = fetch(thumb,None,2)
    with Image.open(io.BytesIO(data)) as image:
        if image.format != "JPEG" or image.width > bound or image.height > 2000:
            raise ValueError("Not a bounded JPEG")
        image.load()
        width,height=image.size
    return item,data


def publish(db, task):
    page, rev, facts, cid, author, caption, note = task
    item,data=thumbnail(page,rev,facts,500)
    with Image.open(io.BytesIO(data)) as image:
        width,height=image.size
    digest = hashlib.sha256(data).hexdigest()
    name = facts["title"].removeprefix("File:")
    credit = f"{author} · {name} · resized by Wikimedia Commons"
    license_text = facts["license"] + " " + LICENSES[facts["license"]]
    permanent = f"https://commons.wikimedia.org/wiki/Special:PermanentLink/{rev}"
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(4637274)")
        if db.execute("SELECT 1 FROM image_assets WHERE sha256=%s",(digest,)).fetchone():
            raise ValueError("Duplicate image")
        db.execute("INSERT INTO image_blobs VALUES (%s,%s,%s,'image/jpeg',%s) ON CONFLICT DO NOTHING",
                   (digest,width,height,data))
        asset = db.execute("""INSERT INTO image_assets(source_url,credit,license,rights_status,sha256,alt_text)
               VALUES (%s,%s,%s,'approved',%s,%s) RETURNING id""",(permanent,credit,license_text,digest,caption)).fetchone()[0]
        db.execute("""INSERT INTO runway_permissions VALUES (%s,'commons',%s,%s,%s,true,true,true,true)""",
                   (asset,facts["title"],str(rev),Jsonb({"page":item,"decision":note})))
        db.execute("INSERT INTO looks(collection_id,image_asset_id,source_key,title) VALUES (%s,%s,%s,%s)",
                   (cid,asset,"commons:"+facts["title"],caption))
        db.execute("UPDATE photo_review SET state='published',updated_at=now() WHERE page_id=%s AND revision=%s",
                   (page,rev))


def drain(db, limit=5):
    for _ in range(limit):
        task = db.execute("""UPDATE photo_review SET state='processing',attempts=attempts+1,updated_at=now()
            WHERE (page_id,revision)=(SELECT page_id,revision FROM photo_review
            WHERE state='approved' OR (state='processing' AND updated_at<now()-interval '15 minutes')
            ORDER BY updated_at FOR UPDATE SKIP LOCKED LIMIT 1)
            RETURNING page_id,revision,facts,collection_id,attribution,caption,evidence""").fetchone()
        if task is None:
            return
        try:
            publish(db,task)
        except Exception as exc:
            db.execute("""UPDATE photo_review SET state='failed',error=%s,updated_at=now()
                         WHERE page_id=%s AND revision=%s""",(type(exc).__name__,*task[:2]))
            print(json.dumps(dict(page=task[0],error=type(exc).__name__)),flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--find",default="")
    parser.add_argument("--drain",action="store_true")
    args = parser.parse_args()
    with psycopg.connect(autocommit=True) as db:
        if args.drain:
            drain(db)
        else:
            inspect_queue(db,args.find)
