# Archive foundation

## Repository audit

The checkout started clean on main at 8d30985. That commit introduced PostgreSQL, JPA and Flyway. The Java 21 Spring Boot 4.1.1 service at services/api had health and two designer read endpoints, one Spring context test and V1 for designers. Compose specifies PostgreSQL 17 and host port 5433. The Spring password comes from POSTGRES_PASSWORD in the process environment. The repository had no frontend, ML service, C++ ranker or archive dataset.

The local .env is tracked in 8d30985. The file was removed from the Git index and remains on disk. The root ignore rule excludes it from future adds. The staged deletion must be committed to remove it from future snapshots. If the earlier commit contains a real credential, rotate it. Historical copies are still present.

Docker and port 5433 were unavailable in the implementation environment. The audit used a dedicated PostgreSQL 18.6 cluster on a different port. Baseline Spring startup and V1 passed against an empty database before V2 was introduced. The Windows wrapper failed in the restricted shell, and cached Maven 3.10.0 provided the fallback.

## Architecture

V2 adds collections, looks, image assets and reviewed attributes. A nullable source key lets imports identify designers without modifying existing designer IDs or response fields. Designer remains the legacy catalog label. Existing entries may represent a house, a person or an unspecified catalog identity.

Archive queries use Spring JDBC with bound filters and explicit DTOs. Each page and its count share a read transaction. The designer API keeps its Spring Data JPA implementation. Asset bytes live in PostgreSQL for this small local archive. Image delivery applies the same rights checks as look delivery. This avoids a separate file store for the first milestone and provides a path to object storage as the corpus grows.

## Run locally

Start PostgreSQL with `docker compose up -d db` from the root. Copy .env.example to .env only if you do not already have one. Set POSTGRES_PASSWORD in your shell to the matching database password. Compose reads .env for interpolation. A Spring process launched from your shell uses the environment variable.

From services/api on Windows PowerShell, import the included dataset and then run the API.

```powershell
.\mvnw.cmd spring-boot:run '-Dspring-boot.run.profiles=archive-import' '-Dspring-boot.run.jvmArguments=-Dspring.devtools.restart.enabled=false' '-Dspring-boot.run.arguments=--afterimage.import.manifest=../../data/manifests/development.json'
.\mvnw.cmd spring-boot:run '-Dspring-boot.run.arguments=--afterimage.archive.show-fixtures=true'
```

On Unix, use `./mvnw` with the same Maven arguments. The import runs without a web server and exits. Run it twice to check stable IDs and counts. Fixture results require the explicit show-fixtures flag. Leave that flag off when serving approved data.

```powershell
Invoke-RestMethod 'http://localhost:8080/api/health'
Invoke-RestMethod 'http://localhost:8080/api/collections?season=spring-summer&year=2024'
$page = Invoke-RestMethod 'http://localhost:8080/api/looks?q=studio&attribute=silhouette:a-line&size=1'
$look = Invoke-RestMethod "http://localhost:8080/api/looks/$($page.items[0].id)"
$look.image
```

Use the returned image URL with the same server. Try `size=101` for a 400, an unused numeric ID for a 404 and a nonsense search for an empty page.

## Manifest and rights

Use development.json as the schema version 1 example. Every row carries stable keys for one designer, one collection and one look. Images must be PNG or JPEG files inside the manifest directory, at most 10 MiB and 20 million pixels. The import reads files locally and never fetches source URLs. Supply verified credit, license, source URL, rights status and alt text for each image. Confirm the asset grant before asserting approved status. The importer checks the manifest and image structure. The operator verifies the license.

The included garment drawings were created for this project, and the drawing script can regenerate them on Windows. Titles, season labels and years are synthetic test values. The fixture manifest uses reserved fixture keys and provenance URNs. Approved manifests use HTTPS provenance URLs and separate keys. Repeat designer and collection metadata consistently across rows that share a key. An import reports row numbers and exits unsuccessfully if any row fails. Successful rows stay committed and can be retried safely by source key. Each manifest row replaces its previously imported human tags. Inference and embedding reindexing are planned for M3.

## Integration tests

Create a dedicated PostgreSQL database and point SPRING_DATASOURCE_URL at it before running the import command above. Set AFTERIMAGE_TEST_JDBC_URL to the same URL, and set AFTERIMAGE_TEST_DB_USER and AFTERIMAGE_TEST_DB_PASSWORD to the corresponding credentials. The original context test uses SPRING_DATASOURCE_URL and POSTGRES_PASSWORD. Run the tests from services/api with .\mvnw.cmd test on Windows or ./mvnw test on Unix. The opt-in integration suite expects the three development looks and creates a designer in the dedicated database.

The machine-readable HTTP contract is [archive.openapi.json](archive.openapi.json).

## Endpoints

Both lists return items, page, size, totalElements and totalPages. Page is zero-based and size defaults to 24 with a maximum of 100. Collection items sort by year descending, season, then ID.

| Route | Filters or output |
| --- | --- |
| GET /api/collections | designerId, season, year, page, size |
| GET /api/collections/{id} | Collection metadata and designer ID |
| GET /api/looks | q, designerId, collectionId, season, year, attribute, page, size, sort |
| GET /api/looks/{id} | Look, collection, image attribution and reviewed attributes |
| GET /api/images/{id} | Rights-checked image bytes |

Season accepts spring-summer, fall-winter, resort, pre-fall or other. Look sort accepts newest, oldest or look-number. Supply an attribute as category:slug, such as color:ink. Search is case insensitive and matches designer, collection, look title and reviewed tag labels. Filters intersect. Look results include stable numeric ID tie-breaks. A collection's ordered looks can be paged with collectionId and sort=look-number.

Designer creation is available on the local-authoring profile. The profile binds Spring to 127.0.0.1. Set a private AFTERIMAGE_AUTHORING_TOKEN before starting that profile and pass it as an Authorization Bearer header in a JSON POST to /api/designers. The body accepts name, country and yearFounded. The API returns 201 and a Location header.

## Milestones

1. M1 persists and serves the archive with an additive migration, local authoring and a repeatable import.
2. M2 builds the editorial React and TypeScript interface and verifies archive navigation on mobile and desktop.
3. M3 adds CLIP inference, the C++ ranker, versioned indexing and upload search.
4. M4 adds reviewed-attribute aggregates, denominators, charts and archive drilldowns.
5. M5 covers integration hardening, accessibility, CI, deployment and measured performance.
