-- Accounts: every master CV and application now belongs to a user.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,                    -- pbkdf2-sha256$iterations$salt$hash
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                    -- SHA-256 of the cookie token; the token itself is never stored
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Failed sign-in attempts per email, to slow down password guessing.
CREATE TABLE login_attempts (
  email        TEXT PRIMARY KEY COLLATE NOCASE,
  window_start TEXT NOT NULL,
  count        INTEGER NOT NULL
);

-- AI requests per user per day (UTC), for the daily limit.
CREATE TABLE ai_usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  count   INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- One master CV per user. The old single-user master_profile row is moved here by the first account.
CREATE TABLE master_cv (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  cv_json     TEXT,
  legacy_text TEXT,
  updated_at  TEXT NOT NULL
);

-- Existing applications have no owner (NULL) until the first account claims them.
ALTER TABLE job_application ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX idx_app_user ON job_application(user_id, updated_at DESC);
