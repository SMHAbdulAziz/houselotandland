-- BatchData store (Dec 17, 2026; Harvey: "I shouldn't have to pay twice for information I've already gotten").
-- Every BatchData answer any dashboard or scheduled task receives is kept here whole, before it is sorted or filtered:
-- one row per property per answer. kind: 'property' (lookup_property, every record of a search or comps page),
-- 'skiptrace' (skip_trace_property), 'comps' (the comparable list for a subject property).
-- addr_key = propertyKey() from js/hub-keys.js. Dashboards read the newest row (DealAdvisor.bd in advisor.js) before
-- they spend a credit, and only call BatchData again when Harvey taps Refresh.
CREATE TABLE IF NOT EXISTS bd_raw (
  id TEXT PRIMARY KEY,
  addr_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  tool TEXT,
  app TEXT,
  fetched_at TEXT NOT NULL,
  address TEXT, city TEXT, state TEXT, zip TEXT,
  payload TEXT NOT NULL,
  bytes INTEGER
);
CREATE INDEX IF NOT EXISTS bd_raw_key ON bd_raw (addr_key, kind, fetched_at);
CREATE INDEX IF NOT EXISTS bd_raw_fetched ON bd_raw (fetched_at);
