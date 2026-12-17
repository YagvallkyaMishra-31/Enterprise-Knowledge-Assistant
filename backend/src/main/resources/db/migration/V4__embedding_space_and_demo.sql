-- All pre-migration embeddings were created by Nomic.
ALTER TABLE document_chunks ADD COLUMN embedding_model varchar(128)
    NOT NULL DEFAULT 'nomic-embed-text';

CREATE TABLE demo_usage (
    day_utc date PRIMARY KEY,
    requests integer NOT NULL CHECK (requests > 0)
);
