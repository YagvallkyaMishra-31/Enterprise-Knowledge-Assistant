ALTER TABLE documents ADD COLUMN collection_name varchar(60) NOT NULL DEFAULT '';
ALTER TABLE qa_pairs ADD COLUMN helpful boolean;
CREATE INDEX IF NOT EXISTS qa_session_time ON qa_pairs(chat_session_id, created_at DESC);
