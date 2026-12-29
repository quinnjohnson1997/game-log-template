-- "next" lines separate the statements for src/setup.js
CREATE TABLE entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  lookup TEXT,                -- name to search with, when it differs from the title
  status TEXT NOT NULL CHECK (status IN ('backlog','playing','ongoing','finished','bounced','played')),
  started TEXT, finished TEXT, -- YYYY-MM-DD
  start_year TEXT,            -- when the start day isn't known
  precision TEXT NOT NULL DEFAULT 'day' CHECK (precision IN ('day','month','year')), -- how much of the date is real
  platform TEXT, price REAL, rating REAL,
  metacritic INTEGER, metacritic_url TEXT,
  genres TEXT NOT NULL DEFAULT '[]', -- JSON array
  art_url TEXT, released TEXT,
  hltb REAL, hours REAL,
  completed INTEGER NOT NULL DEFAULT 0, gamepass INTEGER NOT NULL DEFAULT 0,
  replay INTEGER NOT NULL DEFAULT 0, owned INTEGER NOT NULL DEFAULT 1,
  paused INTEGER NOT NULL DEFAULT 0, -- ongoing games only: set aside, not over
  notes TEXT, source TEXT,
  rawg_id INTEGER, rawg_slug TEXT, steam_id INTEGER,
  checked_at TEXT,            -- when it was last looked up
  art_pass INTEGER NOT NULL DEFAULT 0, -- 1 once art with the title in it has been looked for
  match_state TEXT NOT NULL DEFAULT 'pending' CHECK (match_state IN ('pending','matched','review')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- next
CREATE TABLE login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL);
-- next
CREATE INDEX login_failures_ip ON login_failures (ip, at);
-- next
CREATE INDEX entries_lookup ON entries (match_state, checked_at);
-- next
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
