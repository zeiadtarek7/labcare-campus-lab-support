CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) BETWEEN 3 AND 40),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'technician')),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 2 AND 80),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS labs (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) BETWEEN 2 AND 20),
  code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) BETWEEN 2 AND 20),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
  building TEXT NOT NULL CHECK (length(trim(building)) BETWEEN 1 AND 40),
  floor INTEGER NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lab_id TEXT NOT NULL REFERENCES labs(id) ON DELETE RESTRICT,
  workstation_id TEXT NOT NULL CHECK (length(trim(workstation_id)) BETWEEN 1 AND 40),
  category TEXT NOT NULL CHECK (category IN ('hardware', 'software', 'network', 'equipment')),
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  summary TEXT NOT NULL CHECK (length(trim(summary)) BETWEEN 10 AND 300),
  resolution_note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_requests_unique_open_key
  ON requests (lab_id, lower(trim(workstation_id)), category)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_requests_status ON requests (status);
CREATE INDEX IF NOT EXISTS idx_requests_lab_id ON requests (lab_id);
CREATE INDEX IF NOT EXISTS idx_requests_created_by ON requests (created_by);
