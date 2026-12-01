import { createHash, randomUUID } from 'node:crypto';
import { INDIA_STATES_AND_UTS, getAllDistrictEntries } from '@jeevmesh/shared';
import type { DatabaseClient } from './db.js';
import { hashPassword } from './security.js';

function deterministicUuid(seedText: string): string {
  const h = createHash('sha256').update(seedText).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sqlLiteral(val: string | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  return `'${val.replace(/'/g, "''")}'`;
}

export async function seedJurisdictions(db: DatabaseClient): Promise<void> {
  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM states_uts');
  if (Number(existing.rows[0]?.count ?? 0) === 0) {
    const stateValues = INDIA_STATES_AND_UTS.map(
      (s) => `(${sqlLiteral(s.code)}, ${sqlLiteral(s.name)}, ${sqlLiteral(s.kind)})`
    ).join(',\n');
    await db.exec(
      `INSERT INTO states_uts (code, name, kind) VALUES ${stateValues} ON CONFLICT (code) DO NOTHING;`
    );
  }

  const existingDist = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM districts');
  if (Number(existingDist.rows[0]?.count ?? 0) === 0) {
    const allDistricts = getAllDistrictEntries();
    // Chunk bulk insert to stay well within SQL parser limits
    for (let i = 0; i < allDistricts.length; i += 200) {
      const chunk = allDistricts.slice(i, i + 200);
      const vals = chunk
        .map(
          (d) =>
            `(${sqlLiteral(d.districtCode)}, ${sqlLiteral(d.stateCode)}, ${sqlLiteral(d.districtName)})`
        )
        .join(',\n');
      await db.exec(
        `INSERT INTO districts (district_code, state_code, district_name) VALUES ${vals} ON CONFLICT (district_code) DO NOTHING;`
      );
    }
  }
}

export async function seedDemoData(db: DatabaseClient): Promise<void> {
  await seedJurisdictions(db);

  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  if (Number(existing.rows[0]?.count ?? 0) > 0) {
    return;
  }

  const tenantId = 'india-health-grid';
  // Role-tier passwords (compute scrypt hashes once per tier for fast bulk seeding)
  const statePassHash = hashPassword('INDIa@114');
  const districtPassHash = hashPassword('India@113');
  const phcPassHash = hashPassword('indiA@112');
  const centralPassHash = hashPassword('LOkESh@119');
  const defaultDemoHash = hashPassword('JeevMeshDemo!2026');

  function hashForRole(role: string): string {
    if (role === 'STATE_MINISTRY') return statePassHash;
    if (role === 'CENTRAL_MINISTRY') return centralPassHash;
    if (role === 'HEALTH_CENTRE') return phcPassHash;
    if (
      role === 'DISTRICT_HOSPITAL' ||
      role === 'HEALTH_WORKER' ||
      role === 'AMBULANCE_OPERATOR' ||
      role === 'DOCTOR' ||
      role === 'RESPONDER' ||
      role === 'COMMANDER'
    ) {
      return districtPassHash;
    }
    return defaultDemoHash;
  }

  const citizenId = '10000000-0000-4000-8000-000000000001';
  const responderId = '10000000-0000-4000-8000-000000000002';
  const commanderId = '10000000-0000-4000-8000-000000000003';
  const govId = '10000000-0000-4000-8000-000000000004';
  const analystId = '10000000-0000-4000-8000-000000000005';
  const doctorId = '10000000-0000-4000-8000-000000000006';
  const healthWorkerId = '10000000-0000-4000-8000-000000000007';
  const ambulanceId = '10000000-0000-4000-8000-000000000008';
  const phcId = '10000000-0000-4000-8000-000000000009';
  const centralMinistryId = '10000000-0000-4000-8000-000000000010';

  const coreUsers: Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    stateCode: string | null;
    districtCode: string | null;
    credentialId: string | null;
    facilityName: string | null;
  }> = [
    {
      id: citizenId,
      email: 'citizen@demo.jeevmesh.local',
      name: 'Aarav Sharma (Demo Citizen)',
      role: 'CITIZEN',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'ABHA-14-9001-0001',
      facilityName: null,
    },
    {
      id: responderId,
      email: 'responder@demo.jeevmesh.local',
      name: 'Priya Nair (Demo Responder)',
      role: 'RESPONDER',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'RESP-JH-RANCHI-01',
      facilityName: 'Ranchi Rapid Mesh Unit',
    },
    {
      id: commanderId,
      email: 'command@demo.jeevmesh.local',
      name: 'Vikram Rao (Demo District Commander)',
      role: 'COMMANDER',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'CMD-JH-RANCHI-01',
      facilityName: 'Ranchi Emergency Control Room',
    },
    {
      id: govId,
      email: 'governance@demo.jeevmesh.local',
      name: 'Meera Iyer (Demo Governance)',
      role: 'GOVERNANCE_ADMIN',
      stateCode: null,
      districtCode: null,
      credentialId: 'GOV-ADMIN-01',
      facilityName: 'National IoT & Privacy Governance',
    },
    {
      id: analystId,
      email: 'analyst@demo.jeevmesh.local',
      name: 'Dr. Kabir Sen (Demo Analyst)',
      role: 'HEALTH_ANALYST',
      stateCode: null,
      districtCode: null,
      credentialId: 'ANALYST-PH-01',
      facilityName: 'Public Health Surveillance Cell',
    },
    {
      id: doctorId,
      email: 'doctor@demo.jeevmesh.local',
      name: 'Dr. Ananya Verma (NMC Verified)',
      role: 'DOCTOR',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'NMC-JH-2026-1042',
      facilityName: 'RIMS Ranchi Emergency Tele-Triage',
    },
    {
      id: healthWorkerId,
      email: 'healthworker@demo.jeevmesh.local',
      name: 'Sunita Devi (Trained First-Aid / ASHA)',
      role: 'HEALTH_WORKER',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'HW-JH-RANCHI-01',
      facilityName: 'Kanke Block First-Aid Post',
    },
    {
      id: ambulanceId,
      email: 'ambulance@demo.jeevmesh.local',
      name: 'Ramesh Kumar (112/108 ALS Ambulance)',
      role: 'AMBULANCE_OPERATOR',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'AMB-112-JH-09',
      facilityName: 'ERSS-112 Ambulance Fleet JH-01-G-1129',
    },
    {
      id: phcId,
      email: 'phc@demo.jeevmesh.local',
      name: 'PHC Ormanjhi Health Centre',
      role: 'HEALTH_CENTRE',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      credentialId: 'PHC-JH-RANCHI-01',
      facilityName: 'Primary Health Centre Ormanjhi',
    },
    {
      id: centralMinistryId,
      email: 'central@mohfw.demo.jeevmesh.in',
      name: 'Central Ministry of Health & Family Welfare (National)',
      role: 'CENTRAL_MINISTRY',
      stateCode: null,
      districtCode: null,
      credentialId: 'MOHFW-CENTRAL-IN',
      facilityName: 'Ministry of Health & Family Welfare — National Command',
    },
  ];

  // Add all 36 State/UT Ministry accounts + all ~788 District Hospital accounts
  for (const st of INDIA_STATES_AND_UTS) {
    coreUsers.push({
      id: deterministicUuid(`STATE_MINISTRY:${st.code}`),
      email: `state.${st.code.toLowerCase()}@demo.jeevmesh.in`,
      name: `${st.name} Health Ministry`,
      role: 'STATE_MINISTRY',
      stateCode: st.code,
      districtCode: null,
      credentialId: `STATE-${st.code}`,
      facilityName: `State Ministry of Health — ${st.name}`,
    });
  }

  for (const dist of getAllDistrictEntries()) {
    coreUsers.push(
      {
        id: deterministicUuid(`DISTRICT_HOSPITAL:${dist.districtCode}`),
        email: `hosp.${dist.districtCode.toLowerCase()}@demo.jeevmesh.in`,
        name: `District Hospital ${dist.districtName}`,
        role: 'DISTRICT_HOSPITAL',
        stateCode: dist.stateCode,
        districtCode: dist.districtCode,
        credentialId: `HOSP-${dist.districtCode}`,
        facilityName: `District Hospital, ${dist.districtName} (${dist.stateName})`,
      },
      {
        id: deterministicUuid(`HEALTH_CENTRE:${dist.districtCode}`),
        email: `phc.${dist.districtCode.toLowerCase()}@demo.jeevmesh.in`,
        name: `Health Centre (PHC/CHC) ${dist.districtName}`,
        role: 'HEALTH_CENTRE',
        stateCode: dist.stateCode,
        districtCode: dist.districtCode,
        credentialId: `PHC-${dist.districtCode}`,
        facilityName: `Primary Health Centre, ${dist.districtName} (${dist.stateName})`,
      },
      {
        id: deterministicUuid(`HEALTH_WORKER:${dist.districtCode}`),
        email: `hw.${dist.districtCode.toLowerCase()}@demo.jeevmesh.in`,
        name: `ASHA / Health Worker (${dist.districtName})`,
        role: 'HEALTH_WORKER',
        stateCode: dist.stateCode,
        districtCode: dist.districtCode,
        credentialId: `HW-${dist.districtCode}`,
        facilityName: `First-Aid & ASHA Post, ${dist.districtName} (${dist.stateName})`,
      },
      {
        id: deterministicUuid(`AMBULANCE_OPERATOR:${dist.districtCode}`),
        email: `amb.${dist.districtCode.toLowerCase()}@demo.jeevmesh.in`,
        name: `112 Ambulance Unit (${dist.districtName})`,
        role: 'AMBULANCE_OPERATOR',
        stateCode: dist.stateCode,
        districtCode: dist.districtCode,
        credentialId: `AMB-${dist.districtCode}`,
        facilityName: `ERSS-112 Ambulance Fleet, ${dist.districtName} (${dist.stateName})`,
      }
    );
  }

  for (let i = 0; i < coreUsers.length; i += 200) {
    const chunk = coreUsers.slice(i, i + 200);
    const vals = chunk
      .map(
        (u) =>
          `(${sqlLiteral(u.id)}, ${sqlLiteral(tenantId)}, ${sqlLiteral(u.email)}, ${sqlLiteral(hashForRole(u.role))}, ${sqlLiteral(u.name)}, ${sqlLiteral(u.role)}, ${sqlLiteral(u.stateCode)}, ${sqlLiteral(u.districtCode)}, ${sqlLiteral(u.credentialId)}, ${sqlLiteral(u.facilityName)})`
      )
      .join(',\n');
    await db.exec(
      `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code, credential_id, facility_name)
       VALUES ${vals} ON CONFLICT (email) DO NOTHING;`
    );
  }

  // Register NMC / State Medical Council verified doctors in registry
  await db.query(
    `INSERT INTO medical_license_registry (license_id, council_name, doctor_name, specialty, state_code, district_code, verified)
     VALUES
       ('NMC-JH-2026-1042', 'National Medical Commission (NMC)', 'Dr. Ananya Verma', 'Emergency Medicine', 'JH', 'JH-RANCHI', TRUE),
       ('NMC-MH-2026-2201', 'Maharashtra Medical Council', 'Dr. Rohan Deshmukh', 'Trauma & Critical Care', 'MH', 'MH-PUNE', TRUE),
       ('SMC-DL-2026-3310', 'Delhi Medical Council', 'Dr. Nidhi Kapoor', 'General Medicine', 'DL', 'DL-NEW-DELHI', TRUE)
     ON CONFLICT (license_id) DO NOTHING`
  );

  await db.query(
    `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon)
     VALUES
       ($1, $3, 'UNIT-R14', TRUE, 23.346, 85.311),
       ($2, $3, 'AMB-112-JH-09', TRUE, 23.352, 85.320)
     ON CONFLICT (user_id) DO NOTHING`,
    [responderId, ambulanceId, tenantId]
  );

  // Provision local support teams in responder_status for ALL 791 districts (city/district-specific ambulances, health workers, PHCs & district hospitals)
  await db.query(
    `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon)
     SELECT id, tenant_id, credential_id, TRUE,
            CASE district_code
              WHEN 'MH-PUNE' THEN 18.5284
              WHEN 'DL-NEW-DELHI' THEN 28.6289
              WHEN 'JH-DHANBAD' THEN 23.7998
              WHEN 'JH-RANCHI' THEN 23.3520
              ELSE NULL
            END,
            CASE district_code
              WHEN 'MH-PUNE' THEN 73.8478
              WHEN 'DL-NEW-DELHI' THEN 77.2190
              WHEN 'JH-DHANBAD' THEN 86.4350
              WHEN 'JH-RANCHI' THEN 85.3200
              ELSE NULL
            END
     FROM users
     WHERE tenant_id = $1
       AND role IN ('AMBULANCE_OPERATOR', 'HEALTH_WORKER', 'DISTRICT_HOSPITAL', 'HEALTH_CENTRE')
       AND credential_id IS NOT NULL
     ON CONFLICT (user_id) DO NOTHING`,
    [tenantId]
  );

  await db.query(
    `INSERT INTO retention_policies (tenant_id, incident_days, sensor_summary_hours, audit_days)
     VALUES ($1, 365, 24, 730) ON CONFLICT (tenant_id) DO NOTHING`,
    [tenantId]
  );

  await db.query(
    `INSERT INTO emergency_profiles (user_id, tenant_id, display_name, blood_group, allergies, medications, emergency_instructions, share_medical_on_sos)
     VALUES ($1, $2, 'Aarav Sharma (Demo)', 'O+', 'Penicillin', 'None', 'Notify primary contact & ERSS-112.', TRUE)
     ON CONFLICT (user_id) DO NOTHING`,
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
       ($1, $2, 'MICROPHONE', FALSE, 'User opted out of acoustic monitoring')
     ON CONFLICT (user_id, permission) DO NOTHING`,
    [citizenId, tenantId]
  );

  const now = new Date();
  const demoIncidents = [
    {
      clientEventId: '90000000-0000-4000-8000-000000000001',
      title: '[DEMO] Ranchi Highway Trauma SOS -> ERSS-112',
      summary: 'Simulated 112-connected SOS in Ranchi district.',
      severity: 'CRITICAL',
      source: 'MANUAL_SOS',
      lifecycle: 'ACKNOWLEDGED',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
      lat: 23.3441,
      lon: 85.3096,
      offsetMin: -28,
    },
    {
      clientEventId: '90000000-0000-4000-8000-000000000002',
      title: '[DEMO] Dhanbad Mine-Road BLE Relay Drill',
      summary: 'Simulated offline beacon forwarded across 2 hops in Dhanbad district.',
      severity: 'HIGH',
      source: 'MESH_RELAY',
      lifecycle: 'DISPATCHED',
      stateCode: 'JH',
      districtCode: 'JH-DHANBAD',
      lat: 23.7957,
      lon: 86.4304,
      offsetMin: -14,
    },
    {
      clientEventId: '90000000-0000-4000-8000-000000000003',
      title: '[DEMO] Pune Ghat Heat Exhaustion Case',
      summary: 'Simulated incident in Pune, Maharashtra (isolated from Jharkhand Ministry).',
      severity: 'MEDIUM',
      source: 'MANUAL_SOS',
      lifecycle: 'OPEN',
      stateCode: 'MH',
      districtCode: 'MH-PUNE',
      lat: 18.5204,
      lon: 73.8567,
      offsetMin: -20,
    },
    {
      clientEventId: '90000000-0000-4000-8000-000000000004',
      title: '[DEMO] New Delhi Metro Station Cardiac Advisory',
      summary: 'Simulated 112 SOS in New Delhi UT (visible to Delhi State & Central Ministry).',
      severity: 'CRITICAL',
      source: 'MANUAL_SOS',
      lifecycle: 'RESOLVED',
      stateCode: 'DL',
      districtCode: 'DL-NEW-DELHI',
      lat: 28.6139,
      lon: 77.2090,
      offsetMin: -65,
    },
  ];

  for (const inc of demoIncidents) {
    const incId = randomUUID();
    const createdAt = new Date(now.getTime() + inc.offsetMin * 60_000).toISOString();
    const expiresAt = new Date(now.getTime() + 3600_000).toISOString();
    const ref112 = `ERSS112-${inc.districtCode}-${inc.clientEventId.slice(-4)}`;
    await db.query(
      `INSERT INTO incidents (
        id, client_event_id, tenant_id, citizen_id, state_code, district_code,
        title, summary, severity, source,
        provenance, lifecycle_state, delivery_state, ack_id, ack_confirmed_at, acknowledged_by,
        erss112_status, erss112_reference_id, erss112_dispatched_at,
        location_lat, location_lon, location_accuracy, location_consent,
        assigned_responder_id, lamport_clock, created_at, updated_at, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10,
        'SIMULATED_DEMO', $11, 'DELIVERED_CONFIRMED', $12, $13, 'demo-seeder',
        'DISPATCHED_112_SANDBOX', $14, $13,
        $15, $16, 18, TRUE,
        $17, 1, $18, $18, $19
      )`,
      [
        incId,
        inc.clientEventId,
        tenantId,
        citizenId,
        inc.stateCode,
        inc.districtCode,
        inc.title,
        inc.summary,
        inc.severity,
        inc.source,
        inc.lifecycle,
        `demo-ack-${inc.clientEventId.slice(-4)}`,
        createdAt,
        ref112,
        inc.lat,
        inc.lon,
        inc.lifecycle === 'OPEN'
          ? null
          : deterministicUuid(`AMBULANCE_OPERATOR:${inc.districtCode}`),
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
