-- Hash the legacy UUID strings without invalidating outstanding client tokens.
UPDATE refresh_tokens SET token = encode(sha256(convert_to(token, 'UTF8')), 'hex');
ALTER TABLE refresh_tokens ADD CONSTRAINT refresh_token_sha256
    CHECK (token ~ '^[0-9a-f]{64}$');
