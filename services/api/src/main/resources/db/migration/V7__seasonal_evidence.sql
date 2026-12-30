CREATE TABLE signal_snapshots (
    fingerprint char(64) PRIMARY KEY,
    signal text NOT NULL,
    instrument text NOT NULL,
    source_version text NOT NULL,
    policy_version text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    observations jsonb NOT NULL CHECK(jsonb_typeof(observations)='array')
);
CREATE INDEX signal_lookup ON signal_snapshots(signal,instrument,created_at DESC);
