-- Tattletale collector schema (Cloudflare D1 / SQLite).
-- Raw IP addresses are never stored: ip_hash is a keyed HMAC (see core/token.ts hashIp).

-- A labeled test run: one known agent driven through the test site.
CREATE TABLE runs (
  id          TEXT PRIMARY KEY,
  agent       TEXT NOT NULL,          -- e.g. 'playwright-claude', 'browser-use', 'human-control'
  model       TEXT,                   -- model behind the agent, if known
  task        TEXT,                   -- task id the agent was given (harness/tasks.json)
  notes       TEXT,
  created_at  INTEGER NOT NULL        -- unix ms
);

-- One per page load (or per robots.txt / llms.txt fetch). Tokens derive from id.
CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,       -- 12-char base32 session id
  run_id      TEXT REFERENCES runs(id),
  origin      TEXT NOT NULL CHECK (origin IN ('page', 'robots', 'llms')),
  page        TEXT,                   -- path of the page that loaded the trap script
  ip_hash     TEXT NOT NULL,
  user_agent  TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX sessions_run ON sessions(run_id);
CREATE INDEX sessions_ip_time ON sessions(ip_hash, created_at);

-- Every request to a trap URL with a valid token.
CREATE TABLE hits (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL REFERENCES sessions(id),
  trap        TEXT NOT NULL CHECK (trap IN ('instruction', 'link', 'form', 'robots', 'llms')),
  method      TEXT NOT NULL,
  ip_hash     TEXT NOT NULL,          -- may differ from the session's: agent backends often fetch separately
  user_agent  TEXT,
  detail      TEXT,                   -- small JSON; never form values or page content
  created_at  INTEGER NOT NULL
);
CREATE INDEX hits_session ON hits(session_id);

-- Behavior signals reported by the trap script, one row per session (last report wins).
CREATE TABLE signals (
  session_id      TEXT PRIMARY KEY REFERENCES sessions(id),
  webdriver       INTEGER,            -- navigator.webdriver was true
  headless_hints  INTEGER,            -- count of headless-browser hints observed
  pointer_moves   INTEGER,
  key_presses     INTEGER,
  scrolls         INTEGER,
  first_input_ms  INTEGER,            -- ms from load to first pointer/key input, NULL if none
  dwell_ms        INTEGER,            -- ms from load to the report
  raw             TEXT,               -- the sanitized report as JSON
  updated_at      INTEGER NOT NULL
);
