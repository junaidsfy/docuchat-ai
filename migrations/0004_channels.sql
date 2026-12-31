-- Phase 3 Instagram + Phase 4 WhatsApp channel accounts.
-- Access tokens are stored AES-GCM encrypted (CHANNEL_ENCRYPTION_KEY secret),
-- never in plain text. One external account can belong to one business only.
CREATE TABLE IF NOT EXISTS channel_accounts (
  id TEXT PRIMARY KEY,
  business_id TEXT,
  channel TEXT,
  external_id TEXT,
  display_name TEXT,
  token_enc TEXT,
  created_at TEXT,
  UNIQUE(channel, external_id)
);
-- Meta webhook retries: one message id is processed once, so the
-- question packet is never deducted twice for the same message.
CREATE TABLE IF NOT EXISTS processed_events (
  event_id TEXT PRIMARY KEY,
  channel TEXT,
  ts INTEGER
);
