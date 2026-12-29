CREATE TABLE runway_editions (
    collection_id bigint PRIMARY KEY REFERENCES collections,
    house_key text REFERENCES fashion_houses,
    designer_credit text, director_credit text,
    fashion_week text, city text, show_date date, scheduled_date date,
    calendar_url text, fingerprint text NOT NULL,
    added_at timestamptz NOT NULL DEFAULT now(),
    checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE runway_permissions (
    asset_id bigint PRIMARY KEY REFERENCES image_assets,
    provider text NOT NULL, external_id text NOT NULL, revision text NOT NULL,
    evidence jsonb NOT NULL, storage_allowed boolean NOT NULL DEFAULT false,
    display_allowed boolean NOT NULL DEFAULT false,
    embedding_allowed boolean NOT NULL DEFAULT false,
    redistribution_allowed boolean NOT NULL DEFAULT false,
    UNIQUE(provider,external_id)
);
CREATE VIEW runway_access AS
SELECT l.id, i.sha256,
       CASE WHEN e.collection_id IS NULL THEN true
            ELSE coalesce(p.embedding_allowed,false) END AS searchable
FROM looks l JOIN collections c ON c.id=l.collection_id
JOIN image_assets i ON i.id=l.image_asset_id
LEFT JOIN runway_editions e ON e.collection_id=c.id
LEFT JOIN runway_permissions p ON p.asset_id=i.id
WHERE NOT c.development_fixture AND i.rights_status='approved'
  AND (e.collection_id IS NULL AND p.asset_id IS NULL OR p.storage_allowed AND p.display_allowed);

CREATE TABLE discovery_sources (
    source text PRIMARY KEY, checked_at timestamptz, last_success timestamptz,
    checkpoint text, error text, next_check timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE discovery_inbox (
    source text REFERENCES discovery_sources, external_id text, fingerprint text NOT NULL,
    facts jsonb NOT NULL, discovered_at timestamptz DEFAULT now(),
    PRIMARY KEY(source,external_id,fingerprint)
);
CREATE TABLE processing_jobs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','running','complete','failed')),
    available_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0,
    last_error text, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION mark_index_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO processing_jobs DEFAULT VALUES;
    RETURN NULL;
END $$;
CREATE TRIGGER look_jobs AFTER INSERT OR UPDATE ON looks FOR EACH STATEMENT EXECUTE FUNCTION mark_index_dirty();
CREATE TRIGGER permission_jobs AFTER INSERT OR UPDATE ON runway_permissions FOR EACH STATEMENT EXECUTE FUNCTION mark_index_dirty();
CREATE TRIGGER asset_jobs AFTER UPDATE ON image_assets FOR EACH STATEMENT EXECUTE FUNCTION mark_index_dirty();
CREATE TRIGGER museum_jobs AFTER INSERT OR UPDATE ON museum_garments FOR EACH STATEMENT EXECUTE FUNCTION mark_index_dirty();
CREATE TRIGGER revision_jobs AFTER UPDATE ON source_revisions FOR EACH STATEMENT EXECUTE FUNCTION mark_index_dirty();

CREATE TABLE visual_candidates (
    digest char(64) REFERENCES image_blobs, model text NOT NULL, dimension text NOT NULL,
    label text NOT NULL, score double precision NOT NULL,
    PRIMARY KEY(digest,model,dimension)
);
CREATE MATERIALIZED VIEW runway_observations AS
SELECT a.id AS look_id,a.sha256, v.dimension,v.label,v.model,v.score
FROM runway_access a JOIN visual_candidates v ON v.digest=a.sha256 WHERE a.searchable;
INSERT INTO processing_jobs DEFAULT VALUES;
