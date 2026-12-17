CREATE TABLE workspace_usage (
    bucket text NOT NULL,
    period timestamptz NOT NULL,
    requests integer NOT NULL,
    PRIMARY KEY (bucket, period)
);
