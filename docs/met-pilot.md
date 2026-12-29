# M3A · Costume Institute pilot

The local pilot contains ten objects, ten JPEG blobs and no runway looks. The Met's [Open Access policy](https://www.metmuseum.org/hubs/open-access) makes eligible public-domain images and basic object data available under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The adapter checks object ID, accession, department, catalogue URL, public-domain flag, absence of conflicting rights text and the Met image host and path. A fixed list replaces discovery at import time. No external collection is crawled.

| Met record | Accession | Published title and date | Designer credit |
| --- | --- | --- | --- |
| [81708](https://www.metmuseum.org/art/collection/search/81708) | C.I.42.88 | Coat, 19th century | Unrecorded |
| [159244](https://www.metmuseum.org/art/collection/search/159244) | 2009.300.686a, b | Dress, ca. 1855 | Unrecorded |
| [159187](https://www.metmuseum.org/art/collection/search/159187) | 2009.300.635a, b | Evening dress, ca. 1882 | Charles Frederick Worth |
| [159482](https://www.metmuseum.org/art/collection/search/159482) | 2009.300.900 | Dress, 1886–88 | Unrecorded |
| [155770](https://www.metmuseum.org/art/collection/search/155770) | 2009.300.1094a–g | Evening ensemble, 1887 | Charles Frederick Worth |
| [155966](https://www.metmuseum.org/art/collection/search/155966) | 2009.300.127 | Evening mantle, ca. 1887 | Charles Frederick Worth |
| [156423](https://www.metmuseum.org/art/collection/search/156423) | 2009.300.1681 | Afternoon dress, 1889 | Charles Frederick Worth |
| [159303](https://www.metmuseum.org/art/collection/search/159303) | 2009.300.73a, b | Walking suit, ca. 1889 | Charles Frederick Worth |
| [159304](https://www.metmuseum.org/art/collection/search/159304) | 2009.300.74 | Evening jacket, ca. 1890 | Charles Frederick Worth |
| [159193](https://www.metmuseum.org/art/collection/search/159193) | 2009.300.64 | Evening coat, 1901 | Jean-Philippe Worth |

Every object has a date label, source bounds, material, accession, credit line and image. Six explicitly credit House of Worth. The evening ensemble credits the designer only. No employment dates, director appointments, runway seasons or missing makers were inferred. The sample is intentionally narrow and unsuitable for trend estimates.

## Model and policy

Flyway V3 leaves V1/V2 and legacy designer credits intact. Source revisions preserve JSONB metadata and evidence independently of canonical entities. The provider and external ID identify an object. SHA-256 identifies shared bytes. One extra source snapshot for 155770 was retained after the API reordered measurements. Measurement order is now ignored for comparison. The following reimport left 11 snapshots, 10 objects and 10 blobs unchanged.

The revision and local record must both permit an operation. Missing grants default to false. This pilot grants all four uses on verified CC0 records. Local restrictions survive refresh. The storage switch stops image ingestion and use. Withdrawing display hides records and both image routes. Embedding also gates the public similarity route and index query. Redistribution gates the separate attachment route. Displayed images can still be copied by a browser. Withdrawal does not erase historical bytes or immediately purge the private offline index. Rebuild and restart after rights changes. Keep FastAPI private. Identity mismatches stop ingestion for manual review.

The private worker stores museum IDs as negative numbers and runway IDs as positive numbers. It ranks within each group using the same versioned model. Public IDs remain positive. Spring checks the current digest and permissions on each source and result. GET /api/garments supports q. Append /{id}, /{id}/image, /{id}/download or /{id}/similar for a record, display image, download or matches.

## Reproduce locally

1. Start the existing database and API to apply V3. Keep secrets out of shell history. Configure libpq PGHOST, PGPORT, PGUSER, PGDATABASE and a protected password file for the target archive.
2. In services/dna with Python 3.12, run `python -m pip install -r requirements.txt` then `python met.py`. Use an ingestion account with write access. The reviewed set is capped at ten. Running it again refreshes only those objects.
3. Follow [Fashion DNA](fashion-dna.md) with a read-only indexing account and private DNA_INDEX. Run `python index_archive.py`, restart the worker, enable Spring similarity and visit /garments.
4. Run `python -m unittest -v` with MET_TEST_DATABASE pointing to a separate empty test database. The PostgreSQL adapter test creates a transaction-local schema and rolls it back. Without this setting the database test skips. Run `python smoke_clip.py` to exercise real inference.
5. Build the frontend and run the [isolated archive tests](rotation.md#regression-tests). With the live pilot running on 5173, run `node apps/web/scripts/check-museum.mjs` from the root. Set AFTERIMAGE_BROWSER_CHANNEL=msedge for installed Edge.
