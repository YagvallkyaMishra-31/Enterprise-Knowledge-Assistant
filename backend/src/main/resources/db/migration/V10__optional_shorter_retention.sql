-- Existing files retain the seven-day default. A shorter deadline is opt-in.
ALTER TABLE documents ADD COLUMN delete_after timestamptz;
