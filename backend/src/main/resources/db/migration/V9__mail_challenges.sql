ALTER TABLE users ADD COLUMN verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN session_epoch integer NOT NULL DEFAULT 0;
CREATE TABLE mail_challenges (
    address_hash text NOT NULL,
    purpose text NOT NULL,
    digest text NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (address_hash, purpose)
);
