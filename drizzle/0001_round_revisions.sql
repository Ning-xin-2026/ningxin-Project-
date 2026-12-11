CREATE TABLE round_revisions (
  id TEXT NOT NULL,
  revision TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (id, revision)
);
