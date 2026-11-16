-- Custom Vitae schema (Cloudflare D1 / SQLite). JSON columns hold the shapes in frontend/src/types.ts.

CREATE TABLE master_profile (
  id          INTEGER PRIMARY KEY CHECK (id = 1),   -- single-user app: one master CV
  cv_json     TEXT,                                 -- MasterCv
  legacy_text TEXT,                                 -- free-text profile from older app versions, for import
  updated_at  TEXT NOT NULL
);

CREATE TABLE job_application (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  company              TEXT NOT NULL DEFAULT '',
  role                 TEXT NOT NULL DEFAULT '',
  location             TEXT NOT NULL DEFAULT '',
  work_mode            TEXT NOT NULL DEFAULT '',
  seniority            TEXT NOT NULL DEFAULT '',
  job_url              TEXT,
  job_post_text        TEXT NOT NULL DEFAULT '',
  status               TEXT NOT NULL DEFAULT 'DRAFT',
  analysis_json        TEXT,                        -- JobAnalysis
  master_snapshot_json TEXT,                        -- MasterCv when the application started
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE TABLE cv_version (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES job_application(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  note           TEXT NOT NULL DEFAULT '',
  base_label     TEXT,
  content_json   TEXT NOT NULL,                     -- VersionContent
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  sent_at        TEXT,                              -- set once: the version is then locked
  UNIQUE (application_id, version_number)
);

CREATE INDEX idx_version_app ON cv_version(application_id, version_number DESC);
CREATE INDEX idx_app_updated ON job_application(updated_at DESC);
