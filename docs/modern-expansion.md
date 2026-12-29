# Modern runway expansion

## Local snapshot on 2026-12-29

101 editions across 25 house credits and one university. Season years include 2012 (2), 2022 (1), 2023 (1), 2024 (29), 2025 (30), 2026 (32) and 2027 (6). Of 84 additions, 78 are calendar entries. In total 79 records use the calendar itself as the source. These establish scheduling only. Keep scheduled and actual dates separate. See the [Paris schedule](https://www.fhcm.paris/sites/default/files/w/files/paris-fashion-week-r-official-calendar-womenswear-fw26-27_7.pdf) and [Milan schedule](https://www.cameramoda.it/rfile/OQ25taUZhc2hpb25TaG93RWRpdGlvbjticm9jaHVyZTsxODE7ZGVmYXVsdA%3D%3D___ec8fcc9a.pdf).

11 photographs across four events (751,881 JPEG bytes). The seven Accra CC0 photographs remain. Four new Wikimedia renditions by Christopher Macsurak under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) add 362,635 bytes. Preserve photographer, title, revision, license link and resizing credit.

- Paris SS 2012 [Basil Soda](https://commons.wikimedia.org/?curid=23022530) and [Gustavo Lins](https://commons.wikimedia.org/?curid=23023388)
- Milan FW 2022 Roberto Cavalli [detail](https://commons.wikimedia.org/?curid=115962317) and [runway frame](https://commons.wikimedia.org/?curid=115963575). Two photographs do not establish two distinct looks.

97 editions lack a cleared photo. Ten Met references remain separate. All 21 images were indexed. No dataset or private snapshot is needed in Git.

## Acquisition and permissions

The initial metadata survey sampled up to 50 entries in each of 30 Commons categories, including fashion weeks, individual years and houses. It found 606 distinct JPEG page IDs and hashes. Reported tags included 31 CC0, 19 public domain, 273 CC BY and 283 CC BY-SA. These include shops, attendees, backstage scenes and portraits. The rolling queue overlaps the survey and must not be added to it. Its snapshot held 727 pending, six rejected and four published. Hold Marc Jacobs FW12 personality warnings, the Fashion Mavericks extra linking conditions and the Gucci FW95 missing original. Inspect professional photographer archives by event before expanding broad house categories.

- [Flickr](https://www.flickr.com/services/api/misc.api_keys.html) requires separate API access review and per-photo evidence. [Europeana](https://pro.europeana.eu/files/Europeana_Professional/Publications/Publishing_Framework/Europeana%20Publishing%20Framework%20V2.0%20English.pdf) record access does not convey item rights. [FIT/CFDA](https://fashioncalendar.fitnyc.edu/page/cfda) has research and education restrictions.
- [Chanel](https://www.chanel.com/ae-en/legal-statement/) and [Prada](https://www.prada.com/us/en/info/terms-conditions.html) have no blanket grant established here. Request a direct photographer or press agreement. No unattended official calendar extraction or publisher feeds enabled.
- Ask [Condé Nast licensing](https://www.condenast.com/contact) at image_licensing@condenast.com about a bounded Vogue Runway research sample. Ask the [FashionDB maintainers](https://huggingface.co/datasets/traopia/FashionDB/discussions) for provenance, permitted access and evidence of underlying photographer grants. Request separate written terms for storage, embeddings, vector retention, thumbnails, redistribution, credit, expiration and withdrawals. No outreach sent or permission assumed.
- [Dress Code](https://github.com/aimagelab/dress-code/blob/main/LICENCE) has academic restrictions. [Fashionpedia](https://github.com/cvdfoundation/fashionpedia) offers masks for research with separate image rights. A learned segmentation trial needs cleared evaluation pairs and a garment relevance judgment set. Keep DeepFashion2 on hold.

## Operator workflow

Apply Flyway through Spring. Use the private libpq settings described in [the pilot guide](contemporary-runway.md). In services/dna run the following as separate processes or one-off commands.

```sh
python discover.py --week "Milan Fashion Week" --year 2022 --depth 2 --pages 3 --force
python discover.py --health
python review.py --find Cavalli
python discover.py --watch
python process.py --watch
```

The category, designer, house, collection and week switches are aliases accepting exact Commons category names without the namespace. Repeat for multiple roots. Year matches source text and cannot verify a collection season. Each root, depth and year stores an independent traversal with continuation. Default traversal covers six roots, two pages of 25 per root per pass. Depth is 0–3 with a 200-category bound. Repeat custom options in watch mode for recurring backfills. Active scans resume after 15 minutes and completed scans refresh daily.

Use n/p to page, /term to narrow results and a number to inspect a revision. Verify original source, subject rights, exact event, creator, license and all four uses before approval. Record the decision with supporting URLs. Skip unresolved cases. Only clear CC0 or supported CC BY JPEGs with complete evidence. Approval grants all four uses together. Partial grants must remain withheld. The scheduler drains approvals, checks fresh evidence and hashes, and inserts the look transactionally. The existing processing queue handles embeddings. Review failed items again before retrying. No automatic approvals. Use independent permission flags for later withdrawals.

## Scaling and verification

Try /api/runway?page=0&size=20&photos=yes, /api/trends?dimension=color&group=year and /api/dna/11?scope=Historical&limit=2 locally. Catalog pages cap at 50, gallery pages at 24 and DNA at 32. Exact ranking still scans eligible vectors and refreshes still scan eligible blobs. The internal key list caps at 100,000. Run benchmark.py with OPENBLAS_NUM_THREADS=1. At 4,096 synthetic 512-dimensional vectors, median top-10 took 1.244 ms with NumPy and 2.97 ms with native ranking. These are local ranking times only.

Run benchmark_foreground.py with cached CLIP. With seeded side-border noise on 11 photographs, full frames recovered 11/11 at rank one (median paired cosine 0.9299, 2.93 s) and edge-color masking recovered 9/11 (0.9039, 3.08 s). This tests self-retrieval only. Keep the full frame. The four prompt groups produced 13 candidates, 19 uncertain and 12 unknown outputs. Thresholds are uncalibrated. Exclude abstentions from candidate counts.

Validate with `docker compose -f compose.yaml -f compose.services.yaml config --quiet`. Provision the model_cache volume with the approved Hugging Face cache before starting offline workers. Use the same Compose project to retain the database volume. Stop duplicate native workers before switching. The web proxy binds loopback port 8180. Processing writes dna_index and inference reads it. Health checks and restart policies do not replace monitoring or authentication. Only configuration was validated, with no stack image builds or deployment. See [verification instructions](contemporary-runway.md#verification) for synthetic and live checks.
