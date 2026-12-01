-- JeevMesh PostgreSQL Initial Schema (001_initial.sql)
-- Strict tenant isolation, idempotent offline sync, and audit logging.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('CITIZEN', 'RESPONDER', 'COMMANDER', 'GOVERNANCE_ADMIN', 'HEALTH_ANALYST')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users (tenant_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  blood_group TEXT,
  allergies TEXT,
  medications TEXT,
  medical_notes TEXT,
  emergency_instructions TEXT,
  share_medical_on_sos BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 1,
  notify_via_sms BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contacts_user ON emergency_contacts (user_id);

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  permission TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY,
  client_event_id UUID NOT NULL,
  tenant_id TEXT NOT NULL,
  citizen_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  source TEXT NOT NULL CHECK (source IN ('MANUAL_SOS', 'EDGE_AI_ASSISTED', 'MESH_RELAY', 'COMMAND_DISPATCH')),
  provenance TEXT NOT NULL CHECK (provenance IN ('LIVE_VERIFIED', 'LOCAL_DEVICE', 'SIMULATED_DEMO')),
  lifecycle_state TEXT NOT NULL CHECK (lifecycle_state IN ('OPEN', 'ACKNOWLEDGED', 'DISPATCHED', 'ON_SCENE', 'RESOLVED', 'CANCELLED')),
  delivery_state TEXT NOT NULL,
  ack_id TEXT,
  ack_confirmed_at TIMESTAMPTZ,
  acknowledged_by TEXT,
  location_lat DOUBLE PRECISION,
  location_lon DOUBLE PRECISION,
  location_accuracy DOUBLE PRECISION,
  location_consent BOOLEAN NOT NULL DEFAULT FALSE,
  sensor_snapshot_summary TEXT,
  assigned_responder_id UUID REFERENCES users(id) ON DELETE SET NULL,
  lamport_clock INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  UNIQUE (tenant_id, client_event_id)
);

CREATE INDEX IF NOT EXISTS idx_incidents_tenant_state ON incidents (tenant_id, lifecycle_state, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_citizen ON incidents (citizen_id, created_at DESC);

CREATE TABLE IF NOT EXISTS incident_events (
  id UUID PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS responder_status (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  unit_code TEXT NOT NULL,
  available BOOLEAN NOT NULL DEFAULT TRUE,
  last_lat DOUBLE PRECISION,
  last_lon DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS iot_devices (
  id UUID PRIMARY KEY,
  hardware_id TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  owner_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  firmware_version TEXT NOT NULL,
  sensors_json JSONB NOT NULL,
  battery_pct INTEGER NOT NULL DEFAULT 100,
  provenance TEXT NOT NULL CHECK (provenance IN ('LIVE_VERIFIED', 'LOCAL_DEVICE', 'SIMULATED_DEMO')),
  status TEXT NOT NULL CHECK (status IN ('ONLINE', 'DEGRADED', 'OFFLINE', 'REVOKED')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_devices_tenant ON iot_devices (tenant_id);

CREATE TABLE IF NOT EXISTS retention_policies (
  tenant_id TEXT PRIMARY KEY,
  incident_days INTEGER NOT NULL DEFAULT 365,
  sensor_summary_hours INTEGER NOT NULL DEFAULT 24,
  audit_days INTEGER NOT NULL DEFAULT 730,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  actor_user_id UUID,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON audit_logs (tenant_id, created_at DESC);
