CREATE TABLE IF NOT EXISTS classroom_desk_skill_download_requests (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  skill_version TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS classroom_desk_skill_download_requests_time_idx
  ON classroom_desk_skill_download_requests(requested_at);

