ALTER TABLE users ADD COLUMN recovery_digest text;
ALTER TABLE users ADD COLUMN recovery_created_at timestamptz;
ALTER TABLE users ADD COLUMN password_reset_at timestamptz;
ALTER TABLE qa_pairs ADD COLUMN bookmarked boolean NOT NULL DEFAULT false;
ALTER TABLE chat_sessions ADD COLUMN pinned boolean NOT NULL DEFAULT false;
ALTER TABLE refresh_tokens ADD COLUMN session_epoch integer NOT NULL DEFAULT 0;
UPDATE refresh_tokens r SET session_epoch=u.session_epoch FROM users u WHERE u.id=r.user_id;
