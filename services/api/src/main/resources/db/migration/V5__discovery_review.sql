ALTER TABLE discovery_sources ADD COLUMN cursor_state jsonb;
CREATE TABLE photo_review (
    page_id bigint NOT NULL, revision bigint NOT NULL, facts jsonb NOT NULL,
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','processing','published','failed')),
    collection_id bigint REFERENCES runway_editions, evidence text, attribution text, caption text,
    reviewed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), error text,
    attempts integer NOT NULL DEFAULT 0, PRIMARY KEY(page_id,revision)
);
CREATE INDEX review_status ON photo_review(state,updated_at);
CREATE INDEX inbox_latest ON discovery_inbox(source,external_id,discovered_at DESC);
CREATE INDEX job_ready ON processing_jobs(status,available_at);
CREATE INDEX edition_dates ON runway_editions(added_at DESC,collection_id);
CREATE INDEX image_asset_digest ON image_assets(sha256);
CREATE INDEX observation_dimension ON runway_observations(dimension,look_id);
CREATE VIEW edition_index AS
SELECT c.id,d.name AS house,c.title,c.season,c.year,c.collection_type AS kind,c.source_url AS source,
       e.designer_credit AS designer,e.director_credit AS director,e.fashion_week AS week,e.city,
       e.show_date::text AS show_date,e.scheduled_date::text AS scheduled,e.calendar_url AS calendar,
       e.added_at::text AS added,(c.year/10*10)::text||'s' AS period
FROM runway_editions e JOIN collections c ON c.id=e.collection_id
JOIN designers d ON d.id=c.designer_id WHERE NOT c.development_fixture;

CREATE VIEW dna_pictures AS
SELECT l.id AS key,a.sha256 AS digest,l.title,'/api/images/'||i.id AS image,i.credit,
       d.name AS creator,c.year::text AS date_label,c.year AS first_year,c.year AS last_year,
       c.id AS collection_id,i.source_url AS source,i.license
FROM runway_access a JOIN looks l ON a.id=l.id JOIN image_assets i ON i.id=l.image_asset_id
JOIN collections c ON c.id=l.collection_id JOIN designers d ON d.id=c.designer_id
WHERE a.searchable
UNION ALL
SELECT -id,digest,title,'/api/garments/'||id||'/image',credit,creators,date_label,
       earliest_year,latest_year,NULL,citation,license_url FROM visible_garments WHERE searchable;

ALTER TABLE visual_candidates ADD COLUMN confidence text NOT NULL DEFAULT 'unknown'
    CHECK (confidence IN ('unknown','uncertain','candidate'));
ALTER TABLE visual_candidates ADD COLUMN margin double precision;
CREATE VIEW current_predictions AS
SELECT DISTINCT ON (p.key,v.dimension) p.key,v.dimension,v.label,v.model,v.confidence,v.score,v.margin
FROM dna_pictures p JOIN visual_candidates v ON p.digest=v.digest
ORDER BY p.key,v.dimension,v.model DESC;
