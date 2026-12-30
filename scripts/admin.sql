CREATE TABLE IF NOT EXISTS quality_admin_entries (
  scope_key VARCHAR(160) NOT NULL,
  version_no INTEGER NOT NULL,
  editor VARCHAR(64) NOT NULL,
  saved_at BIGINT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY(scope_key,version_no)
);
