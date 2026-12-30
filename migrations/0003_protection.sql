-- Load protection: rate limit, repeat cache, faltu-sawal strikes, owner phone.
-- Backend ensureTables() ye khud bhi bana leta hai; ye file record ke liye hai.
ALTER TABLE businesses ADD COLUMN contact_phone TEXT;
CREATE TABLE IF NOT EXISTS ask_log (business_id TEXT, visitor TEXT, kind TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS ask_log_idx ON ask_log (business_id, visitor, ts);
CREATE TABLE IF NOT EXISTS answer_cache (business_id TEXT, q_hash TEXT, answer TEXT, created_at INTEGER, PRIMARY KEY (business_id, q_hash));
