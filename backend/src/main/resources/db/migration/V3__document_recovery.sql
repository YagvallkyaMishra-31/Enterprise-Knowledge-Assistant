ALTER TABLE documents
    ADD COLUMN failure_reason varchar(255),
    ADD COLUMN attempt_id uuid DEFAULT gen_random_uuid() NOT NULL,
    ADD COLUMN content_hash varchar(64),
    ADD CONSTRAINT unique_owner_content UNIQUE (user_id, content_hash);

UPDATE documents d SET upload_status = 'FAILED', updated_at = now(),
    failure_reason = 'No indexed text. Retry with a readable document.'
WHERE upload_status = 'READY'
AND NOT EXISTS (SELECT 1 FROM document_chunks c WHERE c.document_id = d.id);
