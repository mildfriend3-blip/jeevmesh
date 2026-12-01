-- JeevMesh Cloudflare D1 Migration 0002: Alarm Verification, Exact Support Dispatch & Live GPS Tracks

ALTER TABLE incidents ADD COLUMN alarm_verification TEXT NOT NULL DEFAULT 'UNVERIFIED';
ALTER TABLE incidents ADD COLUMN verified_by_user_id TEXT;
ALTER TABLE incidents ADD COLUMN verified_at TEXT;
ALTER TABLE incidents ADD COLUMN verification_note TEXT;
ALTER TABLE incidents ADD COLUMN dispatch_origin_lat REAL;
ALTER TABLE incidents ADD COLUMN dispatch_origin_lon REAL;
ALTER TABLE incidents ADD COLUMN dispatch_target_lat REAL;
ALTER TABLE incidents ADD COLUMN dispatch_target_lon REAL;
ALTER TABLE incidents ADD COLUMN dispatched_at TEXT;

CREATE TABLE IF NOT EXISTS live_location_tracks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL,
  incident_id TEXT REFERENCES incidents(id) ON DELETE CASCADE,
  track_kind TEXT NOT NULL CHECK (track_kind IN ('ALERT_ORIGIN', 'SUPPORT_UNIT', 'CITIZEN_LIVE')),
  unit_code TEXT,
  state_code TEXT,
  district_code TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  accuracy_meters REAL,
  captured_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_d1_live_loc_geo
  ON live_location_tracks (tenant_id, state_code, district_code, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_d1_live_loc_incident
  ON live_location_tracks (incident_id, captured_at DESC);
