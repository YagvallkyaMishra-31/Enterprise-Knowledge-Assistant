-- Only opt-in private workspaces store small originals in PostgreSQL.
CREATE TABLE document_originals (
    document_id UUID PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 1048576)
);

-- Answers contain excerpts. Removing a database original also retires any
-- exchange that cited it, while preserving unrelated exchanges in that chat.
CREATE FUNCTION purge_original_citations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM qa_pairs
    WHERE context_chunks @> jsonb_build_array(jsonb_build_object('documentId', OLD.document_id::text));
    RETURN OLD;
END;
$$;
CREATE TRIGGER purge_original_citations AFTER DELETE ON document_originals
    FOR EACH ROW EXECUTE FUNCTION purge_original_citations();

-- Serialize a streamed answer's final write with concurrent source deletion.
-- An answer finishing after its source disappears must not restore excerpts.
CREATE FUNCTION check_citation_ownership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source_id uuid;
BEGIN
    FOR source_id IN SELECT DISTINCT (item->>'documentId')::uuid
        FROM jsonb_array_elements(NEW.context_chunks) item ORDER BY 1
    LOOP
        PERFORM 1 FROM documents d JOIN chat_sessions s ON s.user_id=d.user_id
            WHERE d.id=source_id AND s.id=NEW.chat_session_id FOR KEY SHARE OF d;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Citation is no longer available' USING ERRCODE='23503';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;
CREATE TRIGGER check_citation_ownership BEFORE INSERT OR UPDATE OF context_chunks ON qa_pairs
    FOR EACH ROW EXECUTE FUNCTION check_citation_ownership();
