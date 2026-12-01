-- JeevMesh Migration 004: PostGIS Spatial Indexing & Vitals Monitoring
-- Enables PostGIS geography columns & GIST indexes on full PostgreSQL + PostGIS deployments.
-- Gracefully skips extension DDL on embedded PGlite test instances that do not load C PostGIS libraries.

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS postgis;
  ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_geog GEOGRAPHY(POINT, 4326);
  ALTER TABLE responder_status ADD COLUMN IF NOT EXISTS location_geog GEOGRAPHY(POINT, 4326);

  UPDATE incidents
  SET location_geog = ST_SetSRID(ST_MakePoint(location_lon, location_lat), 4326)::geography
  WHERE location_lat IS NOT NULL AND location_lon IS NOT NULL AND location_geog IS NULL;

  UPDATE responder_status
  SET location_geog = ST_SetSRID(ST_MakePoint(last_lon, last_lat), 4326)::geography
  WHERE last_lat IS NOT NULL AND last_lon IS NOT NULL AND location_geog IS NULL;

  CREATE INDEX IF NOT EXISTS idx_incidents_geog ON incidents USING GIST (location_geog);
  CREATE INDEX IF NOT EXISTS idx_responders_geog ON responder_status USING GIST (location_geog);
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'PostGIS extension unavailable on current engine (using Haversine fallback): %', SQLERRM;
END $$;

CREATE TABLE IF NOT EXISTS heart_rate_alerts (
  id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bpm INTEGER NOT NULL,
  spo2_percent INTEGER,
  outcome TEXT NOT NULL CHECK (outcome IN ('SELF_RESOLVED', 'ESCALATED_TO_SOS')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
