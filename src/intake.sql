-- Two-step cash-offer intake (Dec 29, 2026; src/intake.js).
-- Step 1 (homepage): name, phone, email, address, consent -> leads row with a finish_token.
-- Step 2 (/finish?t=<token>): the rest of the form -> same row (step2_at), photos -> lead_photos.
ALTER TABLE leads ADD COLUMN finish_token TEXT;
ALTER TABLE leads ADD COLUMN step2_at TEXT;          -- when the visitor finished step 2 (last save)
ALTER TABLE leads ADD COLUMN step2_synced_at TEXT;   -- when the hourly task copied step 2 to the Deal Desk
ALTER TABLE leads ADD COLUMN photos INTEGER DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS leads_finish_token ON leads (finish_token);

-- Photos are kept here (base64, resized in the browser to about 1600 px) and emailed to Harvey's Gmail
-- by the Worker (Email Service binding EMAIL). emailed_at stays NULL until an email goes out.
CREATE TABLE IF NOT EXISTS lead_photos (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, ref TEXT, created_at TEXT NOT NULL,
  name TEXT, type TEXT, bytes INTEGER, data TEXT NOT NULL,
  emailed_at TEXT, email_error TEXT, tries INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS lead_photos_lead ON lead_photos (lead_id, created_at);
CREATE INDEX IF NOT EXISTS lead_photos_pending ON lead_photos (emailed_at, created_at);
