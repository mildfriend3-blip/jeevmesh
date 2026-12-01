-- JeevMesh Migration 003: Ministry of Health Live Records Outbox & Gateway State

CREATE TABLE IF NOT EXISTS ministry_sync_outbox (
  id UUID PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  state_code TEXT,
  district_code TEXT,
  fhir_bundle_json JSONB NOT NULL,
  sync_status TEXT NOT NULL CHECK (sync_status IN ('PENDING', 'AWAITING_GOV_CREDENTIALS', 'SYNCED_TO_MINISTRY', 'FAILED')),
  external_ack_id TEXT,
  error_detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  synced_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ministry_outbox_scope ON ministry_sync_outbox (tenant_id, sync_status, state_code, district_code);
