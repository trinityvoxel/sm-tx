INSERT OR IGNORE INTO jobs(id,description,enabled,expected_interval,created_at,updated_at)
VALUES('smtx-live-week-scraper','Live This Week: independent twice-daily retrieval with bounded retries',1,'12h',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
CREATE INDEX IF NOT EXISTS idx_job_runs_job_started ON job_runs(job_id,started_at DESC);
