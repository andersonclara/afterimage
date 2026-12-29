-- Existing designers are legacy runway credits, not necessarily natural persons.
CREATE TABLE fashion_houses (
    authority_key text PRIMARY KEY, name text NOT NULL
);
CREATE TABLE individual_designers (
    authority_key text PRIMARY KEY, name text NOT NULL
);
CREATE TABLE creative_roles (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    house_key text NOT NULL REFERENCES fashion_houses,
    designer_key text NOT NULL REFERENCES individual_designers,
    role_name text NOT NULL, start_year integer, end_year integer,
    dates_as_published text, citation text NOT NULL,
    CHECK (start_year <= end_year)
);

CREATE TABLE historical_sources (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider text NOT NULL, external_id text NOT NULL,
    UNIQUE (provider, external_id)
);
CREATE TABLE source_revisions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id bigint NOT NULL REFERENCES historical_sources,
    retrieved_at timestamptz NOT NULL DEFAULT now(),
    api_url text NOT NULL, metadata jsonb NOT NULL,
    fingerprint char(64) NOT NULL,
    image_url text, digest char(64) REFERENCES image_blobs,
    license_url text, policy_url text,
    storage_allowed boolean NOT NULL DEFAULT false,
    embedding_allowed boolean NOT NULL DEFAULT false,
    display_allowed boolean NOT NULL DEFAULT false,
    redistribution_allowed boolean NOT NULL DEFAULT false,
    CHECK (digest IS NULL OR storage_allowed),
    UNIQUE (source_id, fingerprint),
    UNIQUE (source_id, id)
);
CREATE TABLE museum_garments (
    source_id bigint PRIMARY KEY REFERENCES historical_sources,
    revision_id bigint NOT NULL,
    FOREIGN KEY (source_id, revision_id) REFERENCES source_revisions(source_id, id),
    accession text NOT NULL, title text NOT NULL,
    date_label text, earliest_year integer, latest_year integer,
    CHECK (earliest_year <= latest_year),
    materials text, credit text, citation text NOT NULL,
    -- Local restrictions survive source refreshes.
    storage_allowed boolean NOT NULL DEFAULT false,
    embedding_allowed boolean NOT NULL DEFAULT false,
    display_allowed boolean NOT NULL DEFAULT false,
    redistribution_allowed boolean NOT NULL DEFAULT false
);
CREATE TABLE object_credits (
    revision_id bigint NOT NULL REFERENCES source_revisions,
    position integer NOT NULL,
    published_name text NOT NULL, published_role text,
    house_key text REFERENCES fashion_houses,
    designer_key text REFERENCES individual_designers,
    PRIMARY KEY (revision_id, position),
    CHECK (num_nonnulls(house_key,designer_key) <= 1)
);

CREATE VIEW visible_garments AS
SELECT g.source_id AS id, s.provider, s.external_id, g.accession, g.title,
       g.date_label, g.earliest_year, g.latest_year, g.materials, g.credit, g.citation,
       r.digest, r.license_url, r.policy_url, r.image_url, r.api_url, r.retrieved_at,
       g.embedding_allowed AND r.embedding_allowed AS searchable,
       g.redistribution_allowed AND r.redistribution_allowed AS redistributable,
       (SELECT string_agg(concat_ws(': ',published_role,published_name), '; ' ORDER BY position)
          FROM object_credits WHERE revision_id=r.id) AS creators
FROM museum_garments g JOIN historical_sources s ON s.id=g.source_id
JOIN source_revisions r ON r.id=g.revision_id
WHERE g.storage_allowed AND r.storage_allowed AND g.display_allowed AND r.display_allowed
  AND r.digest IS NOT NULL AND r.license_url IS NOT NULL AND r.policy_url IS NOT NULL;
