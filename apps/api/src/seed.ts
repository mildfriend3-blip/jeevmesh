import { randomUUID } from 'node:crypto';
import type { DatabaseClient } from './db.js';
import { hashPassword } from './security.js';

export async function seedDemoData(db: DatabaseClient): Promise<void> {
  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (Number(existing.rows[0]?.count ?? 0) > 0) {
    return;
  }

  const tenantId = 'metro-sector-1';
  // Demo-only development credentials (never used in production when ENABLE_DEMO_SEED=false)
  const demoPassHash = hashPassword('JeevMeshDemo!2026');

  const citizenId = '10000000-0000-4000-8000-000000000001';
  const responderId = '10000000-0000-4000-8000-000000000002';
  const commanderId = '10000000-0000-4000-8000-000000000003';
  const govId = '10000000-0000-4000-8000-000000000004';
  const analystId = '10000000-0000-4000-8000-000000000005';

  const users = [
    [citizenId, 'citizen@demo.jeevmesh.local', 'Aarav Sharma (Demo Citizen)', 'CITIZEN'],
    [responderId, 'responder@demo.jeevmesh.local', 'Priya Nair (Demo Responder)', 'RESPONDER'],
    [commanderId, 'command@demo.jeevmesh.local', 'Vikram Rao (Demo Commander)', 'COMMANDER'],
    [govId, 'governance@demo.jeevmesh.local', 'Meera Iyer (Demo Governance)', 'GOVERNANCE_ADMIN'],
    [analystId, 'analyst@demo.jeevmesh.local', 'Dr. Kabir Sen (Demo Analyst)', 'HEALTH_ANALYST'],
  ] as const;

  for (const [id, email, name, role] of users) {
    await db.query(
      `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, tenantId, email, demoPassHash, name, role]
    );
  }

  await db.query(
    `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon)
     VALUES ($1, $2, 'UNIT-R14', TRUE, 23.346, 85.311)`,
    [responderId, tenantId]
  );

  await db.query(
    `INSERT INTO retention_policies (tenant_id, incident_days, sensor_summary_hours, audit_days)
     VALUES ($1, 365, 24, 730) ON CONFLICT (tenant_id) DO NOTHING`,
    [tenantId]
  );

  await db.query(
    `INSERT INTO emergency_profiles (user_id, tenant_id, display_name, blood_group, allergies, medications, emergency_instructions, share_medical_on_sos)
     VALUES ($1, $2, 'Aarav Sharma (Demo)', 'O+', 'Penicillin', 'None', 'Notify primary contact immediately.', TRUE)`,
    [citizenId, tenantId]
  );

  await db.query(
    `INSERT INTO emergency_contacts (id, user_id, tenant_id, name, relationship, phone, priority, notify_via_sms)
     VALUES ($1, $2, $3, 'Ananya Sharma', 'Spouse', '+91-98000-00101', 1, TRUE)`,
    [randomUUID(), citizenId, tenantId]
  );

  await db.query(
    `INSERT INTO user_permissions (user_id, tenant_id, permission, granted, reason)
     VALUES
       ($1, $2, 'LOCATION', TRUE, 'User enabled SOS coordinate attachment'),
       ($1, $2, 'BLUETOOTH', TRUE, 'User enabled BLE nearby responder discovery'),
       ($1, $2, 'MICROPHONE', FALSE, 'User opted out of acoustic monitoring')`,
    [citizenId, tenantId]
  );

  const now = new Date();
  const demoIncidents = [
    {
      clientEventId: '90000000-0000-4000-8000-000000000001',
      title: '[DEMO] Trail Slip & Ankle Immobilization',
      summary: 'Simulated manual SOS drill with explicit location consent.',
      severity: 'HIGH',
      source: 'MANUAL_SOS',
      lifecycle: 'ACKNOWLEDGED',
      lat: 23.3441,
      lon: 85.3096,
      offsetMin: -28,
    },
    {
      clientEventId: '90000000-0000-4000-8000-000000000002',
      title: '[DEMO] BLE Mesh Relay Drill — Sector B',
      summary: 'Simulated offline beacon forwarded across 2 hops during cellular outage.',
      severity: 'CRITICAL',
      source: 'MESH_RELAY',
      lifecycle: 'DISPATCHED',
      lat: 23.3512,
      lon: 85.3182,
      offsetMin: -14,
    },
    {
      clientEventId: '90000000-0000-4000-8000-000000000003',
      title: '[DEMO] Heat Exhaustion Check-In',
      summary: 'Simulated resolved community response scenario.',
      severity: 'MEDIUM',
      source: 'MANUAL_SOS',
      lifecycle: 'RESOLVED',
      lat: 23.3395,
      lon: 85.3021,
      offsetMin: -95,
    },
  ];

  for (const inc of demoIncidents) {
    const createdAt = new Date(now.getTime() + inc.offsetMin * 60_000).toISOString();
    const expiresAt = new Date(now.getTime() + 3600_000).toISOString();
    await db.query(
      `INSERT INTO incidents (
        id, client_event_id, tenant_id, citizen_id, title, summary, severity, source,
        provenance, lifecycle_state, delivery_state, ack_id, ack_confirmed_at, acknowledged_by,
        location_lat, location_lon, location_accuracy, location_consent,
        assigned_responder_id, lamport_clock, created_at, updated_at, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        'SIMULATED_DEMO', $9, 'DELIVERED_CONFIRMED', $10, $11, 'demo-seeder',
        $12, $13, 18, TRUE,
        $14, 1, $15, $15, $16
      )`,
      [
        randomUUID(),
        inc.clientEventId,
        tenantId,
        citizenId,
        inc.title,
        inc.summary,
        inc.severity,
        inc.source,
        inc.lifecycle,
        `demo-ack-${inc.clientEventId.slice(-4)}`,
        createdAt,
        inc.lat,
        inc.lon,
        inc.lifecycle === 'OPEN' ? null : responderId,
        createdAt,
        expiresAt,
      ]
    );
  }

  await db.query(
    `INSERT INTO iot_devices (id, hardware_id, tenant_id, owner_user_id, name, firmware_version, sensors_json, battery_pct, provenance, status)
     VALUES
       ($1, 'ESP32S3-DEMO-001', $2, $3, 'Demo Sentinel Wearable Node', '0.1.0-sim', '["ESP32_S3","MPU6050","MAX30102","INMP441","GPS"]', 86, 'SIMULATED_DEMO', 'ONLINE'),
       ($4, 'ESP32S3-DEMO-002', $2, $3, 'Demo Trail Relay Beacon', '0.1.0-sim', '["ESP32_S3","GPS"]', 41, 'SIMULATED_DEMO', 'DEGRADED')`,
    [randomUUID(), tenantId, citizenId, randomUUID()]
  );
}
