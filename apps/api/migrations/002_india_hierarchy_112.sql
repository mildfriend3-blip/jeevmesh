-- JeevMesh Migration 002: India Health Hierarchy (28 States, 8 UTs, ~800 Districts),
-- Role-Specific Logins (Aadhaar/ABHA OTP, NMC Doctor, Health Worker, Ambulance, PHC, District Hospital,
-- State Ministry, Central Ministry), and ERSS-112 Dispatch Bridge.

CREATE TABLE IF NOT EXISTS states_uts (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('STATE', 'UNION_TERRITORY'))
);

CREATE TABLE IF NOT EXISTS districts (
  district_code TEXT PRIMARY KEY,
  state_code TEXT NOT NULL REFERENCES states_uts(code) ON DELETE CASCADE,
  district_name TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_districts_state ON districts (state_code);

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (
  role IN (
    'CITIZEN', 'HEALTH_WORKER', 'DOCTOR', 'AMBULANCE_OPERATOR',
    'HEALTH_CENTRE', 'DISTRICT_HOSPITAL', 'STATE_MINISTRY', 'CENTRAL_MINISTRY',
    'RESPONDER', 'COMMANDER', 'GOVERNANCE_ADMIN', 'HEALTH_ANALYST'
  )
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS state_code TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS district_code TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS credential_id TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS aadhaar_abha_hash TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS masked_identity TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS facility_name TEXT;

CREATE INDEX IF NOT EXISTS idx_users_geo ON users (state_code, district_code, role);

CREATE TABLE IF NOT EXISTS medical_license_registry (
  license_id TEXT PRIMARY KEY,
  council_name TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  state_code TEXT NOT NULL,
  district_code TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id UUID PRIMARY KEY,
  id_type TEXT NOT NULL CHECK (id_type IN ('AADHAAR', 'ABHA')),
  identifier_hash TEXT NOT NULL,
  masked_identity TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  state_code TEXT NOT NULL,
  district_code TEXT NOT NULL,
  full_name TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS state_code TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS district_code TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS erss112_status TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS erss112_reference_id TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS erss112_dispatched_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_incidents_geo ON incidents (state_code, district_code, created_at DESC);

CREATE TABLE IF NOT EXISTS erss_112_dispatches (
  id UUID PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  reference_id TEXT NOT NULL UNIQUE,
  state_code TEXT,
  district_code TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('SANDBOX_SIMULATED', 'LIVE_GATEWAY', 'DIAL_112_FALLBACK')),
  status TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
