-- Only live, explicitly licensed sources may contribute to the derived space.
CREATE VIEW derivative_inputs AS
SELECT p.* FROM dna_pictures p JOIN looks l ON l.id=p.key
JOIN runway_permissions r ON r.asset_id=l.image_asset_id
WHERE r.storage_allowed AND r.display_allowed AND r.embedding_allowed AND r.redistribution_allowed
  AND p.license IN ('CC0 1.0','CC BY 2.0 https://creativecommons.org/licenses/by/2.0/')
UNION ALL
SELECT p.* FROM dna_pictures p JOIN visible_garments g ON -g.id=p.key
WHERE g.redistributable AND p.license='https://creativecommons.org/publicdomain/zero/1.0/';

CREATE TABLE region_runs (
    digest char(64) REFERENCES image_blobs(sha256),
    space text NOT NULL, analyzed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (digest,space)
);
CREATE TABLE garment_features (
    digest char(64) NOT NULL, space text NOT NULL,
    category text NOT NULL, pixel_share real NOT NULL CHECK(pixel_share BETWEEN 0 AND 1),
    attributes jsonb NOT NULL, embedding real[] NOT NULL CHECK(cardinality(embedding)=512),
    PRIMARY KEY(digest,space,category),
    FOREIGN KEY(digest,space) REFERENCES region_runs
);
CREATE INDEX garment_category ON garment_features(space,category);
CREATE VIEW active_regions AS
SELECT p.key,p.collection_id,f.* FROM derivative_inputs p JOIN garment_features f ON f.digest=p.digest;
