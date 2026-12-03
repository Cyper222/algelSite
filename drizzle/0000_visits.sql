CREATE TABLE visits (
  id TEXT PRIMARY KEY NOT NULL,
  opened_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ended_at INTEGER,
  active_ms INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX visits_opened_idx ON visits(opened_at DESC, id);
--> statement-breakpoint
CREATE TABLE visit_events (
  visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  kind TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  PRIMARY KEY (visit_id, sequence)
);
--> statement-breakpoint
CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  deleted_through INTEGER NOT NULL
);
