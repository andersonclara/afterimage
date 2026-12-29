"""Review-only discovery. Never imports media or promotes a candidate automatically."""
import argparse
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import re
import time
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
import xml.etree.ElementTree as ET

import psycopg
from psycopg.types.json import Jsonb
from runway import fingerprint


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Review new endpoint before following redirect")


def public(url):
    return urlsplit(url).scheme == "https" and bool(urlsplit(url).hostname)


def fetch(url, checkpoint, delay):
    if not public(url):
        raise ValueError("HTTPS only")
    headers = {"User-Agent": "AfterimageResearch/1.0 (https://github.com/andersonclara/afterimage)"}
    if checkpoint:
        headers["If-None-Match"] = checkpoint
    for attempt in range(4):
        time.sleep(max(1, delay))
        try:
            with build_opener(Direct).open(Request(url, headers=headers), timeout=20) as response:
                body = response.read(1_000_001)
                if len(body) > 1_000_000:
                    raise ValueError("Feed exceeds cap")
                return body, response.headers.get("ETag")
        except HTTPError as error:
            if error.code == 304:
                return None, checkpoint
            if error.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
            retry = error.headers.get("Retry-After", "0")
            wait = int(retry) if retry.isdigit() else (parsedate_to_datetime(retry)-datetime.now(timezone.utc)).total_seconds()
            time.sleep(max(wait, 2 ** attempt))
        except URLError:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def commons(body):
    payload = json.loads(body)
    if "error" in payload:
        raise ValueError("Commons API error")
    for page in payload.get("query", {}).get("pages", []):
        yield str(page["pageid"]), {"reference": page["title"], "revision": page["lastrevid"],
                                     "url": f"https://commons.wikimedia.org/?curid={page['pageid']}"}


def calendar(body):
    if b"BEGIN:VCALENDAR" not in body:
        raise ValueError("Invalid iCalendar")
    lines = re.sub(r"\r?\n[ \t]", "", body.decode("utf-8")).splitlines()
    event = None
    for line in lines:
        if line == "BEGIN:VEVENT":
            event = {}
        elif line == "END:VEVENT" and event is not None:
            if event.get("UID") and event.get("DTSTART"):
                yield event.pop("UID"), event
            event = None
        elif event is not None:
            key, _, value = line.partition(":")
            key = key.split(";")[0]
            if key in ("UID", "DTSTART", "SUMMARY", "LOCATION", "STATUS", "URL"):
                event[key] = value[:400]


def releases(body):
    if b"<!DOCTYPE" in body.upper() or b"<!ENTITY" in body.upper():
        raise ValueError("DTD disabled")
    root = ET.fromstring(body)
    if root.tag != "rss":
        raise ValueError("Expected RSS")
    for item in root.iter("item"):
        link = item.findtext("link", "")
        if public(link):
            yield item.findtext("guid") or link, {"url": link, "published": item.findtext("pubDate"),
                                                 "headline": item.findtext("title", "")[:240]}


PARSERS = {"commons": commons, "ical": calendar, "rss": releases}
COMMONS = {"name": "commons-runway", "kind": "commons", "seconds": 2,
           "url": "https://commons.wikimedia.org/w/api.php?" + urlencode(dict(
               action="query", format="json", formatversion=2, generator="categorymembers",
               gcmtitle="Category:Fashion shows", gcmtype="file",
               gcmlimit=25, gcmsort="timestamp", gcmdir="desc", prop="info"))}


def check(db, source, force=False):
    key = source["name"]
    db.execute("INSERT INTO discovery_sources(source) VALUES (%s) ON CONFLICT DO NOTHING", (key,))
    state = db.execute("""UPDATE discovery_sources SET checked_at=now(),next_check=now()+interval '15 minutes'
        WHERE source=%s AND (next_check<=now() OR %s) RETURNING checkpoint""", (key, force)).fetchone()
    if not state:
        return
    try:
        body, tag = fetch(source["url"], state[0], source.get("seconds", 3))
        active = any(start <= date.today().isoformat() <= end for start, end in source.get("weeks", []))
        hours = max(1, source.get("peakHours", 6)) if active else 24
        new = 0
        with db.transaction():
            if body is not None:
                for external, facts in PARSERS[source["kind"]](body):
                    new += db.execute("""INSERT INTO discovery_inbox(source,external_id,fingerprint,facts)
                        VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING""",
                        (key, external, fingerprint(facts), Jsonb(facts))).rowcount
            db.execute("""UPDATE discovery_sources SET checkpoint=%s,last_success=now(),error=NULL,
                next_check=now()+interval '1 hour'*%s WHERE source=%s""", (tag, hours, key))
        print(json.dumps(dict(source=key, new=new, intervalHours=hours)), flush=True)
    except Exception as error:
        db.execute("UPDATE discovery_sources SET error=%s WHERE source=%s", (type(error).__name__, key))
        print(json.dumps(dict(source=key, error=type(error).__name__)), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--feeds", type=Path)
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--health", action="store_true")
    args = parser.parse_args()
    sources = [COMMONS]
    if args.feeds:
        for item in json.loads(args.feeds.read_text(encoding="utf-8-sig")):
            if not item.get("permissionEvidence") or item["kind"] not in ("rss", "ical"):
                raise ValueError("Provide approved calendar or release feeds with a rights basis")
            sources.append(item)
    with psycopg.connect(autocommit=True) as db:
        if args.health:
            for row in db.execute("SELECT source,last_success,error,next_check FROM discovery_sources"):
                print(json.dumps(row, default=str))
        else:
            while True:
                for source in sources:
                    check(db, source, args.force)
                args.force = False
                if not args.watch:
                    break
                time.sleep(300)
