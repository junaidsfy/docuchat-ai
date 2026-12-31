-- Security precautions 38-50 (2026-12-31). Backend ensureTables ye sab
-- khud bana leta hai; ye file sirf record ke liye hai.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id TEXT, user_email TEXT, action TEXT, detail TEXT, ts INTEGER
);
CREATE INDEX IF NOT EXISTS audit_log_idx ON audit_log (business_id, ts);
ALTER TABLE users ADD COLUMN email_norm TEXT;
ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;
