import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { INDIA_STATES_AND_UTS, getAllDistrictEntries } from '../packages/shared/dist/index.js';

function sqlLit(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

function detUuid(seed) {
  const h = createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function makePbkdf2(pw) {
  const saltHex = randomBytes(16).toString('hex');
  const derivedHex = pbkdf2Sync(pw, saltHex, 60000, 32, 'sha256').toString('hex');
  return `pbkdf2$${saltHex}$${derivedHex}`;
}

const statePwHash = makePbkdf2('INDIa@114');
const districtPwHash = makePbkdf2('India@113');
const phcPwHash = makePbkdf2('indiA@112');
const centralPwHash = makePbkdf2('LOkESh@119');
const defaultPwHash = makePbkdf2('JeevMeshDemo!2026');

function hashForRole(role) {
  if (role === 'STATE_MINISTRY') return statePwHash;
  if (role === 'CENTRAL_MINISTRY') return centralPwHash;
  if (role === 'HEALTH_CENTRE') return phcPwHash;
  if (
    role === 'DISTRICT_HOSPITAL' ||
    role === 'HEALTH_WORKER' ||
    role === 'AMBULANCE_OPERATOR' ||
    role === 'DOCTOR' ||
    role === 'RESPONDER' ||
    role === 'COMMANDER'
  ) {
    return districtPwHash;
  }
  return defaultPwHash;
}

const lines = [];
const districts = getAllDistrictEntries();

lines.push('-- States and Union Territories (36)');
for (const s of INDIA_STATES_AND_UTS) {
  lines.push(
    `INSERT OR IGNORE INTO states_uts (code, name, kind) VALUES (${sqlLit(s.code)}, ${sqlLit(s.name)}, ${sqlLit(s.kind)});`
  );
}

lines.push('-- Districts (791)');
for (const d of districts) {
  lines.push(
    `INSERT OR IGNORE INTO districts (district_code, state_code, district_name) VALUES (${sqlLit(d.districtCode)}, ${sqlLit(d.stateCode)}, ${sqlLit(d.districtName)});`
  );
}

const tenant = 'india-health-grid';
const coreUsers = [
  ['10000000-0000-4000-8000-000000000001', 'citizen@demo.jeevmesh.local', 'Aarav Sharma (Demo Citizen)', 'CITIZEN', 'JH', 'JH-RANCHI', 'ABHA-14-9001-0001', null],
  ['10000000-0000-4000-8000-000000000002', 'responder@demo.jeevmesh.local', 'Priya Nair (Demo Responder)', 'RESPONDER', 'JH', 'JH-RANCHI', 'RESP-JH-RANCHI-01', 'Ranchi Rapid Mesh Unit'],
  ['10000000-0000-4000-8000-000000000003', 'command@demo.jeevmesh.local', 'Vikram Rao (Demo District Commander)', 'COMMANDER', 'JH', 'JH-RANCHI', 'CMD-JH-RANCHI-01', 'Ranchi Emergency Control Room'],
  ['10000000-0000-4000-8000-000000000004', 'governance@demo.jeevmesh.local', 'Meera Iyer (Demo Governance)', 'GOVERNANCE_ADMIN', null, null, 'GOV-ADMIN-01', 'National IoT & Privacy Governance'],
  ['10000000-0000-4000-8000-000000000005', 'analyst@demo.jeevmesh.local', 'Dr. Kabir Sen (Demo Analyst)', 'HEALTH_ANALYST', null, null, 'ANALYST-PH-01', 'Public Health Surveillance Cell'],
  ['10000000-0000-4000-8000-000000000006', 'doctor@demo.jeevmesh.local', 'Dr. Ananya Verma (NMC Verified)', 'DOCTOR', 'JH', 'JH-RANCHI', 'NMC-JH-2026-1042', 'RIMS Ranchi Emergency Tele-Triage'],
  ['10000000-0000-4000-8000-000000000007', 'healthworker@demo.jeevmesh.local', 'Sunita Devi (Trained First-Aid / ASHA)', 'HEALTH_WORKER', 'JH', 'JH-RANCHI', 'HW-JH-RANCHI-01', 'Kanke Block First-Aid Post'],
  ['10000000-0000-4000-8000-000000000008', 'ambulance@demo.jeevmesh.local', 'Ramesh Kumar (112/108 ALS Ambulance)', 'AMBULANCE_OPERATOR', 'JH', 'JH-RANCHI', 'AMB-112-JH-09', 'ERSS-112 Ambulance Fleet JH-01-G-1129'],
  ['10000000-0000-4000-8000-000000000009', 'phc@demo.jeevmesh.local', 'PHC Ormanjhi Health Centre', 'HEALTH_CENTRE', 'JH', 'JH-RANCHI', 'PHC-JH-RANCHI-01', 'Primary Health Centre Ormanjhi'],
  ['10000000-0000-4000-8000-000000000010', 'central@mohfw.demo.jeevmesh.in', 'Central Ministry of Health & Family Welfare (National)', 'CENTRAL_MINISTRY', null, null, 'MOHFW-CENTRAL-IN', 'Ministry of Health & Family Welfare — National Command'],
];

for (const s of INDIA_STATES_AND_UTS) {
  coreUsers.push([
    detUuid(`STATE_MINISTRY:${s.code}`),
    `state.${s.code.toLowerCase()}@demo.jeevmesh.in`,
    `${s.name} Health Ministry`,
    'STATE_MINISTRY',
    s.code,
    null,
    `STATE-${s.code}`,
    `State Ministry of Health — ${s.name}`,
  ]);
}

for (const d of districts) {
  coreUsers.push(
    [detUuid(`DISTRICT_HOSPITAL:${d.districtCode}`), `hosp.${d.districtCode.toLowerCase()}@demo.jeevmesh.in`, `District Hospital ${d.districtName}`, 'DISTRICT_HOSPITAL', d.stateCode, d.districtCode, `HOSP-${d.districtCode}`, `District Hospital, ${d.districtName} (${d.stateName})`],
    [detUuid(`HEALTH_CENTRE:${d.districtCode}`), `phc.${d.districtCode.toLowerCase()}@demo.jeevmesh.in`, `Health Centre (PHC/CHC) ${d.districtName}`, 'HEALTH_CENTRE', d.stateCode, d.districtCode, `PHC-${d.districtCode}`, `Primary Health Centre, ${d.districtName} (${d.stateName})`],
    [detUuid(`HEALTH_WORKER:${d.districtCode}`), `hw.${d.districtCode.toLowerCase()}@demo.jeevmesh.in`, `ASHA / Health Worker (${d.districtName})`, 'HEALTH_WORKER', d.stateCode, d.districtCode, `HW-${d.districtCode}`, `First-Aid & ASHA Post, ${d.districtName} (${d.stateName})`],
    [detUuid(`AMBULANCE_OPERATOR:${d.districtCode}`), `amb.${d.districtCode.toLowerCase()}@demo.jeevmesh.in`, `112 Ambulance Unit (${d.districtName})`, 'AMBULANCE_OPERATOR', d.stateCode, d.districtCode, `AMB-${d.districtCode}`, `ERSS-112 Ambulance Fleet, ${d.districtName} (${d.stateName})`]
  );
}

for (const [id, email, name, role, st, dist, cred, fac] of coreUsers) {
  lines.push(
    `INSERT OR IGNORE INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code, credential_id, facility_name) VALUES (${sqlLit(id)}, ${sqlLit(tenant)}, ${sqlLit(email)}, ${sqlLit(hashForRole(role))}, ${sqlLit(name)}, ${sqlLit(role)}, ${sqlLit(st)}, ${sqlLit(dist)}, ${sqlLit(cred)}, ${sqlLit(fac)});`
  );
}

lines.push(`INSERT OR IGNORE INTO medical_license_registry (license_id, council_name, doctor_name, specialty, state_code, district_code, verified) VALUES ('NMC-JH-2026-1042', 'National Medical Commission (NMC)', 'Dr. Ananya Verma', 'Emergency Medicine', 'JH', 'JH-RANCHI', 1);`);
lines.push(`INSERT OR IGNORE INTO medical_license_registry (license_id, council_name, doctor_name, specialty, state_code, district_code, verified) VALUES ('NMC-MH-2026-2201', 'Maharashtra Medical Council', 'Dr. Rohan Deshmukh', 'Trauma & Critical Care', 'MH', 'MH-PUNE', 1);`);
lines.push(`INSERT OR IGNORE INTO medical_license_registry (license_id, council_name, doctor_name, specialty, state_code, district_code, verified) VALUES ('SMC-DL-2026-3310', 'Delhi Medical Council', 'Dr. Nidhi Kapoor', 'General Medicine', 'DL', 'DL-NEW-DELHI', 1);`);

lines.push(`INSERT OR IGNORE INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon) VALUES ('10000000-0000-4000-8000-000000000002', 'india-health-grid', 'UNIT-R14', 1, 23.346, 85.311);`);
lines.push(`INSERT OR IGNORE INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon) VALUES ('10000000-0000-4000-8000-000000000008', 'india-health-grid', 'AMB-112-JH-09', 1, 23.352, 85.320);`);
lines.push(
  `INSERT OR IGNORE INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon) SELECT id, tenant_id, credential_id, 1, CASE district_code WHEN 'MH-PUNE' THEN 18.5284 WHEN 'DL-NEW-DELHI' THEN 28.6289 WHEN 'JH-DHANBAD' THEN 23.7998 WHEN 'JH-RANCHI' THEN 23.3520 ELSE NULL END, CASE district_code WHEN 'MH-PUNE' THEN 73.8478 WHEN 'DL-NEW-DELHI' THEN 77.2190 WHEN 'JH-DHANBAD' THEN 86.4350 WHEN 'JH-RANCHI' THEN 85.3200 ELSE NULL END FROM users WHERE role IN ('AMBULANCE_OPERATOR', 'HEALTH_WORKER', 'DISTRICT_HOSPITAL', 'HEALTH_CENTRE') AND credential_id IS NOT NULL;`
);
lines.push(`INSERT OR IGNORE INTO retention_policies (tenant_id, incident_days, sensor_summary_hours, audit_days) VALUES ('india-health-grid', 365, 24, 730);`);
lines.push(`INSERT OR IGNORE INTO emergency_profiles (user_id, tenant_id, display_name, blood_group, allergies, medications, emergency_instructions, share_medical_on_sos) VALUES ('10000000-0000-4000-8000-000000000001', 'india-health-grid', 'Aarav Sharma (Demo)', 'O+', 'Penicillin', 'None', 'Notify primary contact & ERSS-112.', 1);`);
lines.push(`INSERT OR IGNORE INTO emergency_contacts (id, user_id, tenant_id, name, relationship, phone, priority, notify_via_sms) VALUES ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'india-health-grid', 'Ananya Sharma', 'Spouse', '+91-98000-00101', 1, 1);`);
lines.push(`INSERT OR IGNORE INTO user_permissions (user_id, tenant_id, permission, granted, reason) VALUES ('10000000-0000-4000-8000-000000000001', 'india-health-grid', 'LOCATION', 1, 'User enabled SOS coordinate attachment');`);
lines.push(`INSERT OR IGNORE INTO user_permissions (user_id, tenant_id, permission, granted, reason) VALUES ('10000000-0000-4000-8000-000000000001', 'india-health-grid', 'BLUETOOTH', 1, 'User enabled BLE nearby responder discovery');`);
lines.push(`INSERT OR IGNORE INTO user_permissions (user_id, tenant_id, permission, granted, reason) VALUES ('10000000-0000-4000-8000-000000000001', 'india-health-grid', 'MICROPHONE', 0, 'User opted out of acoustic monitoring');`);

const nowIso = new Date().toISOString();
const expIso = new Date(Date.now() + 86400_000).toISOString();
const demoInc = [
  ['30000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', 'JH', 'JH-RANCHI', '[DEMO] Ranchi Highway Trauma SOS -> ERSS-112', 'Simulated 112-connected SOS in Ranchi district.', 'CRITICAL', 'MANUAL_SOS', 'ACKNOWLEDGED', 'ERSS112-JH-RANCHI-0001', 23.3441, 85.3096],
  ['30000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000002', 'JH', 'JH-DHANBAD', '[DEMO] Dhanbad Mine-Road BLE Relay Drill', 'Simulated offline beacon forwarded across 2 hops in Dhanbad district.', 'HIGH', 'MESH_RELAY', 'DISPATCHED', 'ERSS112-JH-DHANBAD-0002', 23.7957, 86.4304],
  ['30000000-0000-4000-8000-000000000003', '90000000-0000-4000-8000-000000000003', 'MH', 'MH-PUNE', '[DEMO] Pune Ghat Heat Exhaustion Case', 'Simulated incident in Pune, Maharashtra (isolated from Jharkhand Ministry).', 'MEDIUM', 'MANUAL_SOS', 'OPEN', 'ERSS112-MH-PUNE-0003', 18.5204, 73.8567],
  ['30000000-0000-4000-8000-000000000004', '90000000-0000-4000-8000-000000000004', 'DL', 'DL-NEW-DELHI', '[DEMO] New Delhi Metro Station Cardiac Advisory', 'Simulated 112 SOS in New Delhi UT (visible to Delhi State & Central Ministry).', 'CRITICAL', 'MANUAL_SOS', 'RESOLVED', 'ERSS112-DL-NEW-DELHI-0004', 28.6139, 77.209],
];
for (const [id, cid, st, dist, title, sum, sev, src, life, ref112, lat, lon] of demoInc) {
  const assignedUnit = life === 'OPEN' ? null : detUuid(`AMBULANCE_OPERATOR:${dist}`);
  lines.push(
    `INSERT OR IGNORE INTO incidents (id, client_event_id, tenant_id, citizen_id, state_code, district_code, title, summary, severity, source, provenance, lifecycle_state, delivery_state, ack_id, ack_confirmed_at, acknowledged_by, erss112_status, erss112_reference_id, erss112_dispatched_at, location_lat, location_lon, location_accuracy, location_consent, assigned_responder_id, lamport_clock, created_at, updated_at, expires_at) VALUES (${sqlLit(id)}, ${sqlLit(cid)}, 'india-health-grid', '10000000-0000-4000-8000-000000000001', ${sqlLit(st)}, ${sqlLit(dist)}, ${sqlLit(title)}, ${sqlLit(sum)}, ${sqlLit(sev)}, ${sqlLit(src)}, 'SIMULATED_DEMO', ${sqlLit(life)}, 'DELIVERED_CONFIRMED', ${sqlLit('demo-ack-' + cid.slice(-4))}, ${sqlLit(nowIso)}, 'demo-seeder', 'DISPATCHED_112_SANDBOX', ${sqlLit(ref112)}, ${sqlLit(nowIso)}, ${lat}, ${lon}, 18, 1, ${sqlLit(assignedUnit)}, 1, ${sqlLit(nowIso)}, ${sqlLit(nowIso)}, ${sqlLit(expIso)});`
  );
}

lines.push(`INSERT OR IGNORE INTO iot_devices (id, hardware_id, tenant_id, owner_user_id, name, firmware_version, sensors_json, battery_pct, provenance, status) VALUES ('40000000-0000-4000-8000-000000000001', 'ESP32S3-DEMO-001', 'india-health-grid', '10000000-0000-4000-8000-000000000001', 'Demo Sentinel Wearable Node', '0.1.0-sim', '["ESP32_S3","MPU6050","MAX30102","INMP441","GPS"]', 86, 'SIMULATED_DEMO', 'ONLINE');`);
lines.push(`INSERT OR IGNORE INTO iot_devices (id, hardware_id, tenant_id, owner_user_id, name, firmware_version, sensors_json, battery_pct, provenance, status) VALUES ('40000000-0000-4000-8000-000000000002', 'ESP32S3-DEMO-002', 'india-health-grid', '10000000-0000-4000-8000-000000000001', 'Demo Trail Relay Beacon', '0.1.0-sim', '["ESP32_S3","GPS"]', 41, 'SIMULATED_DEMO', 'DEGRADED');`);

writeFileSync('apps/cf-api/seed-d1.sql', lines.join('\n') + '\n', 'utf8');
console.log(`Wrote apps/cf-api/seed-d1.sql with ${lines.length} statements (${coreUsers.length} users).`);
