-- DocuChat AI SaaS Phase 1: accounts, businesses, payments.
-- Demo documents keep business_id NULL.
ALTER TABLE documents ADD COLUMN business_id TEXT;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, password_hash TEXT, google_sub TEXT UNIQUE, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, expires_at TEXT);
CREATE TABLE IF NOT EXISTS businesses (id TEXT PRIMARY KEY, owner_id TEXT, name TEXT, public_key TEXT UNIQUE, plan TEXT, questions_limit INTEGER, questions_used INTEGER, period_end TEXT, channels TEXT, setup_paid INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, business_id TEXT, razorpay_order_id TEXT UNIQUE, razorpay_payment_id TEXT, plan TEXT, amount_paise INTEGER, status TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS auth_attempts (email TEXT, ts INTEGER);
