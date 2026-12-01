-- JeevMesh Cloudflare D1 (SQLite) Production Schema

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

CREATE INDEX IF NOT EXISTS idx_d1_districts_state ON districts (state_code);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  state_code TEXT,
  district_code TEXT,
  credential_id TEXT UNIQUE,
  aadhaar_abha_hash TEXT UNIQUE,
  masked_identity TEXT,
  facility_name TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_d1_users_geo ON users (state_code, district_code, role);

CREATE TABLE IF NOT EXISTS medical_license_registry (
  license_id TEXT PRIMARY KEY,
  council_name TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  state_code TEXT NOT NULL,
  district_code TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  id_type TEXT NOT NULL,
  identifier_hash TEXT NOT NULL,
  masked_identity TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  state_code TEXT NOT NULL,
  district_code TEXT NOT NULL,
  full_name TEXT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emergency_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  blood_group TEXT,
  allergies TEXT,
  medications TEXT,
  medical_notes TEXT,
  emergency_instructions TEXT,
  share_medical_on_sos INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 1,
  notify_via_sms INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  permission TEXT NOT NULL,
  granted INTEGER NOT NULL,
  reason TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  client_event_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  citizen_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state_code TEXT,
  district_code TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL,
  source TEXT NOT NULL,
  provenance TEXT NOT NULL,
  lifecycle_state TEXT NOT NULL,
  delivery_state TEXT NOT NULL,
  ack_id TEXT,
  ack_confirmed_at TEXT,
  acknowledged_by TEXT,
  erss112_status TEXT NOT NULL DEFAULT 'NONE',
  erss112_reference_id TEXT,
  erss112_dispatched_at TEXT,
  location_lat REAL,
  location_lon REAL,
  location_accuracy REAL,
  location_consent INTEGER NOT NULL DEFAULT 0,
  sensor_snapshot_summary TEXT,
  assigned_responder_id TEXT,
  lamport_clock INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE (tenant_id, client_event_id)
);

CREATE INDEX IF NOT EXISTS idx_d1_incidents_geo ON incidents (tenant_id, state_code, district_code, created_at DESC);

CREATE TABLE IF NOT EXISTS incident_events (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  actor_user_id TEXT,
  event_type TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS erss_112_dispatches (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  reference_id TEXT NOT NULL UNIQUE,
  state_code TEXT,
  district_code TEXT,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  dispatched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS responder_status (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  unit_code TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  last_lat REAL,
  last_lon REAL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS iot_devices (
  id TEXT PRIMARY KEY,
  hardware_id TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  owner_user_id TEXT,
  name TEXT NOT NULL,
  firmware_version TEXT NOT NULL,
  sensors_json TEXT NOT NULL,
  battery_pct INTEGER NOT NULL DEFAULT 100,
  provenance TEXT NOT NULL,
  status TEXT NOT NULL,
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS retention_policies (
  tenant_id TEXT PRIMARY KEY,
  incident_days INTEGER NOT NULL DEFAULT 365,
  sensor_summary_hours INTEGER NOT NULL DEFAULT 24,
  audit_days INTEGER NOT NULL DEFAULT 730,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  actor_user_id TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ministry_sync_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  state_code TEXT,
  district_code TEXT,
  fhir_bundle_json TEXT NOT NULL,
  sync_status TEXT NOT NULL,
  external_ack_id TEXT,
  error_detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  synced_at TEXT
);

CREATE TABLE IF NOT EXISTS heart_rate_alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bpm INTEGER NOT NULL,
  spo2_percent INTEGER,
  outcome TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
