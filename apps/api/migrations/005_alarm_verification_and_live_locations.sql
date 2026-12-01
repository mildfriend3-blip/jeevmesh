-- JeevMesh Migration 005: Alarm Verification (True/False), Support Dispatch Coordinates, & Live Location Tracks

ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS alarm_verification TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (alarm_verification IN ('UNVERIFIED', 'VERIFIED_TRUE', 'FALSE_ALARM')),
  ADD COLUMN IF NOT EXISTS verified_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_note TEXT,
  ADD COLUMN IF NOT EXISTS dispatch_origin_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dispatch_origin_lon DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dispatch_target_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dispatch_target_lon DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS live_location_tracks (
  id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL,
  incident_id UUID REFERENCES incidents(id) ON DELETE CASCADE,
  track_kind TEXT NOT NULL CHECK (track_kind IN ('ALERT_ORIGIN', 'SUPPORT_UNIT', 'CITIZEN_LIVE')),
  unit_code TEXT,
  state_code TEXT,
  district_code TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  accuracy_meters DOUBLE PRECISION,
  captured_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_loc_geo
  ON live_location_tracks (tenant_id, state_code, district_code, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_live_loc_incident
  ON live_location_tracks (incident_id, captured_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    ALTER TABLE live_location_tracks ADD COLUMN IF NOT EXISTS location_geog GEOGRAPHY(POINT, 4326);
    CREATE INDEX IF NOT EXISTS idx_live_loc_geog ON live_location_tracks USING GIST (location_geog);
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'PostGIS skipped on live_location_tracks: %', SQLERRM;
END $$;
