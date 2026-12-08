ALTER TABLE designers ADD COLUMN source_key text UNIQUE;

CREATE TABLE collections (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    designer_id bigint NOT NULL REFERENCES designers(id),
    source_key text NOT NULL UNIQUE,
    title text NOT NULL,
    season text NOT NULL CHECK (season IN ('spring-summer', 'fall-winter', 'resort', 'pre-fall', 'other')),
    year integer NOT NULL CHECK (year BETWEEN 1800 AND 2100),
    collection_type text NOT NULL,
    source_url text NOT NULL,
    development_fixture boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX collections_designer_idx ON collections(designer_id);
CREATE INDEX collections_year_season_idx ON collections(year, season, id);

CREATE TABLE image_blobs (
    sha256 char(64) PRIMARY KEY,
    width integer NOT NULL CHECK (width > 0),
    height integer NOT NULL CHECK (height > 0),
    media_type text NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg')),
    content bytea NOT NULL
);

CREATE TABLE image_assets (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_url text NOT NULL,
    credit text NOT NULL,
    license text NOT NULL,
    rights_status text NOT NULL CHECK (rights_status IN ('approved', 'development-fixture', 'withheld')),
    sha256 char(64) NOT NULL REFERENCES image_blobs(sha256),
    alt_text text NOT NULL,
    UNIQUE (sha256, rights_status, source_url, credit, license, alt_text)
);

CREATE TABLE looks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    collection_id bigint NOT NULL REFERENCES collections(id),
    image_asset_id bigint NOT NULL REFERENCES image_assets(id),
    source_key text NOT NULL UNIQUE,
    look_number integer CHECK (look_number > 0),
    title text NOT NULL,
    description text
);
CREATE INDEX looks_collection_idx ON looks(collection_id, look_number, id);
CREATE INDEX looks_asset_idx ON looks(image_asset_id);

CREATE TABLE attributes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category text NOT NULL CHECK (category IN ('color', 'silhouette', 'material', 'aesthetic', 'detail')),
    slug text NOT NULL,
    label text NOT NULL,
    UNIQUE (category, slug)
);

CREATE TABLE look_attributes (
    look_id bigint NOT NULL REFERENCES looks(id),
    attribute_id bigint NOT NULL REFERENCES attributes(id),
    provenance text NOT NULL CHECK (provenance IN ('human', 'model')),
    review_status text NOT NULL CHECK (review_status IN ('approved', 'pending', 'rejected')),
    PRIMARY KEY (look_id, attribute_id)
);
CREATE INDEX look_attributes_attribute_idx ON look_attributes(attribute_id, look_id);

