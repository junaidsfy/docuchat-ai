-- Email verification + password reset (backend ensureTables khud banata hai,
-- ye file record ke liye hai)
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY, user_id TEXT, purpose TEXT,
  expires_at INTEGER, created_at INTEGER
);
