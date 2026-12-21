-- Civic module, migration 1. Plain SQL that also runs on PostgreSQL after replacing
-- "INTEGER PRIMARY KEY AUTOINCREMENT" with "BIGSERIAL PRIMARY KEY" and the datetime defaults with now().
-- Times are stored as UTC ISO-8601 text. No contact details of citizens are stored at all.

CREATE TABLE organisations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1))
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL REFERENCES organisations(id),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('officer', 'supervisor')),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL
);
CREATE INDEX login_attempts_email_at ON login_attempts (email, at);

CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- what the citizen is given, e.g. KKD-261221-7QX4M2
  client_id TEXT NOT NULL UNIQUE,           -- chosen by the device; makes a retried or queued submission safe
  area_id TEXT NOT NULL,
  zone_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('water_on_road', 'water_in_building', 'blocked_drain', 'other')),
  depth_class TEXT NOT NULL CHECK (depth_class IN ('unknown', 'ankle', 'knee', 'waist')),
  description TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'te')),
  observed_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'verified', 'rejected', 'duplicate', 'assigned', 'in_progress', 'resolved', 'closed')),
  assigned_to INTEGER REFERENCES users(id),
  duplicate_of TEXT,
  is_synthetic INTEGER NOT NULL DEFAULT 0 CHECK (is_synthetic IN (0, 1)),   -- 1 = made-up demo data
  source_key TEXT NOT NULL                  -- salted hash of the sender, for the hourly limit only
);
CREATE INDEX reports_status ON reports (status, created_at);
CREATE INDEX reports_zone ON reports (zone_id);
CREATE INDEX reports_source ON reports (source_key, created_at);

CREATE TABLE report_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL REFERENCES reports(id),
  at TEXT NOT NULL,
  actor_user_id INTEGER REFERENCES users(id),   -- NULL = the citizen / the system
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  public INTEGER NOT NULL DEFAULT 0 CHECK (public IN (0, 1))   -- 1 = the citizen may read the note
);
CREATE INDEX report_events_report ON report_events (report_id, at);
