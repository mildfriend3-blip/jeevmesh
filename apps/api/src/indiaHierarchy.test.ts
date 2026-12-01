import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase, runMigrations, type DatabaseClient } from './db.js';
import { seedDemoData } from './seed.js';
import { buildApp } from './server.js';
import type { FastifyInstance } from 'fastify';

describe('@jeevmesh/api India hierarchy, role-specific logins & ERSS-112', () => {
  let db: DatabaseClient;
  let app: FastifyInstance;

  before(async () => {
    db = await createDatabase({ driver: 'pglite' });
    await runMigrations(db);
    await seedDemoData(db);
    app = await buildApp({
      db,
      corsOrigin: '*',
      security: {
        accessSecret: 'india-hierarchy-test-secret-32-bytes',
        refreshSecret: 'india-hierarchy-refresh-secret-32-bytes',
        accessTtlSeconds: 900,
        refreshTtlSeconds: 3600,
        cookieSecure: false,
      },
    });
  });

  after(async () => {
    await app.close();
    await db.close();
  });

  it('provisions logins for all 28 States + 8 UTs and ~785+ District Hospitals', async () => {
    const dir = await app.inject({ method: 'GET', url: '/api/v1/jurisdictions' });
    assert.equal(dir.statusCode, 200);
    const body = dir.json();
    assert.equal(body.totalStates, 28);
    assert.equal(body.totalUnionTerritories, 8);
    assert.ok(body.totalDistricts >= 780);

    // Ensure every single district has all 4 district-level roles + all 36 States/UTs have STATE_MINISTRY
    for (const role of ['DISTRICT_HOSPITAL', 'HEALTH_CENTRE', 'HEALTH_WORKER', 'AMBULANCE_OPERATOR']) {
      const cnt = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM users WHERE role = $1', [role]);
      assert.ok(Number(cnt.rows[0]?.c ?? 0) >= body.totalDistricts, `Missing users for role ${role}`);
    }
    const stCnt = await db.query<{ c: string }>("SELECT COUNT(*)::text AS c FROM users WHERE role = 'STATE_MINISTRY'");
    assert.equal(Number(stCnt.rows[0]?.c ?? 0), 36);

    // Spot-check logins across distant states/UTs (Jharkhand, Maharashtra, Ladakh, Kerala, Tamil Nadu)
    for (const distCode of ['JH-RANCHI', 'MH-PUNE', 'LA-LEH', 'KL-ERNAKULAM', 'TN-CHENNAI']) {
      for (const [role, prefix, pwd] of [
        ['DISTRICT_HOSPITAL', 'HOSP', 'India@113'],
        ['HEALTH_CENTRE', 'PHC', 'indiA@112'],
        ['HEALTH_WORKER', 'HW', 'India@113'],
        ['AMBULANCE_OPERATOR', 'AMB', 'India@113'],
      ] as const) {
        const cred = `${prefix}-${distCode}`;
        const r = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/portal/login',
          payload: {
            role,
            credentialId: cred,
            password: pwd,
          },
        });
        assert.equal(r.statusCode, 200, `Expected 200 for ${role} ${cred}`);
      }
    }

    for (const stCred of ['STATE-JH', 'STATE-MH', 'STATE-DL', 'STATE-TN']) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/portal/login',
        payload: {
          role: 'STATE_MINISTRY',
          credentialId: stCred,
          password: 'INDIa@114',
        },
      });
      assert.equal(r.statusCode, 200, `Expected 200 for ${stCred}`);
    }
  });

  it('authenticates Citizens via Aadhaar/ABHA OTP without exposing raw Aadhaar and links 112 SOS', async () => {
    const reqOtp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/citizen/otp/request',
      payload: {
        idType: 'AADHAAR',
        identifier: '412398765432',
        stateCode: 'JH',
        districtCode: 'JH-RANCHI',
        fullName: 'Kiran Oraon',
      },
    });
    assert.equal(reqOtp.statusCode, 201);
    const { challengeId, sandboxOtpHint, maskedIdentity } = reqOtp.json();
    assert.equal(maskedIdentity, 'XXXX-XXXX-5432');
    assert.ok(sandboxOtpHint);

    const verifyOtp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/citizen/otp/verify',
      payload: { challengeId, otp: sandboxOtpHint },
    });
    assert.equal(verifyOtp.statusCode, 200);
    const citizenToken = verifyOtp.json().accessToken as string;

    const now = new Date();
    const sos112 = await app.inject({
      method: 'POST',
      url: '/api/v1/incidents/sync',
      headers: { authorization: `Bearer ${citizenToken}` },
      payload: {
        clientEventId: randomUUID(),
        title: '112 Road Emergency SOS',
        summary: 'Citizen triggered internet + 112 SOS',
        severity: 'CRITICAL',
        source: 'MANUAL_SOS',
        provenance: 'LIVE_VERIFIED',
        stateCode: 'JH',
        districtCode: 'JH-RANCHI',
        connect112: true,
        lamportClock: 1,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
      },
    });
    assert.equal(sos112.statusCode, 201);
    assert.equal(sos112.json().erss112Status, 'DISPATCHED_112_SANDBOX');
    assert.match(sos112.json().erss112ReferenceId, /^ERSS112-JH-RANCHI-/);
  });

  it('verifies Doctor NMC license registry, Health Worker, and Ambulance Operator logins', async () => {
    const badDoc = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/doctor/login',
      payload: { licenseId: 'FAKE-999999', password: 'India@113' },
    });
    assert.equal(badDoc.statusCode, 403);

    const goodDoc = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/doctor/login',
      payload: { licenseId: 'NMC-JH-2026-1042', password: 'India@113' },
    });
    assert.equal(goodDoc.statusCode, 200);
    assert.equal(goodDoc.json().user.role, 'DOCTOR');

    const hw = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/portal/login',
      payload: { role: 'HEALTH_WORKER', credentialId: 'HW-JH-RANCHI-01', password: 'India@113' },
    });
    assert.equal(hw.statusCode, 200);

    const amb = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/portal/login',
      payload: { role: 'AMBULANCE_OPERATOR', credentialId: 'AMB-112-JH-09', password: 'India@113' },
    });
    assert.equal(amb.statusCode, 200);
  });

  it('strictly isolates District Hospital, State Ministry, and Central Ministry visibility', async () => {
    const loginPortal = async (role: string, credentialId: string, password: string) => {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/portal/login',
        payload: { role, credentialId, password },
      });
      assert.equal(r.statusCode, 200);
      return r.json().accessToken as string;
    };

    const ranchiHospToken = await loginPortal('DISTRICT_HOSPITAL', 'HOSP-JH-RANCHI', 'India@113');
    const jhMinistryToken = await loginPortal('STATE_MINISTRY', 'STATE-JH', 'INDIa@114');
    const centralToken = await loginPortal('CENTRAL_MINISTRY', 'MOHFW-CENTRAL-IN', 'LOkESh@119');

    // Ranchi District Hospital sees ONLY JH-RANCHI (never JH-DHANBAD or MH-PUNE)
    const ranchiRes = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${ranchiHospToken}` },
    });
    const ranchiIncidents = ranchiRes.json().incidents as Array<{
      id: string;
      district_code: string;
      state_code: string;
    }>;
    assert.ok(ranchiIncidents.length >= 1);
    assert.ok(ranchiIncidents.every((i) => i.district_code === 'JH-RANCHI' && i.state_code === 'JH'));

    // Jharkhand State Ministry sees BOTH JH-RANCHI and JH-DHANBAD, but zero MH or DL records
    const jhRes = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${jhMinistryToken}` },
    });
    const jhIncidents = jhRes.json().incidents as Array<{
      id: string;
      district_code: string;
      state_code: string;
    }>;
    const jhDistricts = new Set(jhIncidents.map((i) => i.district_code));
    assert.ok(jhDistricts.has('JH-RANCHI'));
    assert.ok(jhDistricts.has('JH-DHANBAD'));
    assert.ok(jhIncidents.every((i) => i.state_code === 'JH'));

    // Central Ministry sees ALL States & UTs (JH, MH, DL)
    const centralRes = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${centralToken}` },
    });
    const centralStates = new Set(
      (centralRes.json().incidents as Array<{ state_code: string }>).map((i) => i.state_code)
    );
    assert.ok(centralStates.has('JH'));
    assert.ok(centralStates.has('MH'));
    assert.ok(centralStates.has('DL'));

    // Ranchi Hospital attempting to mutate a Dhanbad incident must get 403 JURISDICTION_FORBIDDEN
    const dhanbadInc = jhIncidents.find((i) => i.district_code === 'JH-DHANBAD');
    assert.ok(dhanbadInc);
    const crossDistrictMutate = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidents/${dhanbadInc.id}/status`,
      headers: { authorization: `Bearer ${ranchiHospToken}` },
      payload: { lifecycleState: 'ACKNOWLEDGED' },
    });
    assert.equal(crossDistrictMutate.statusCode, 403);
    assert.equal(crossDistrictMutate.json().error, 'JURISDICTION_FORBIDDEN');

    // Clickable district inspector enforces same strict geo boundaries
    const ranchiSelfSummary = await app.inject({
      method: 'GET',
      url: '/api/v1/geo/district/JH-RANCHI/summary',
      headers: { authorization: `Bearer ${ranchiHospToken}` },
    });
    assert.equal(ranchiSelfSummary.statusCode, 200);

    const ranchiCrossSummary = await app.inject({
      method: 'GET',
      url: '/api/v1/geo/district/JH-DHANBAD/summary',
      headers: { authorization: `Bearer ${ranchiHospToken}` },
    });
    assert.equal(ranchiCrossSummary.statusCode, 403);

    const stateDhanbadSummary = await app.inject({
      method: 'GET',
      url: '/api/v1/geo/district/JH-DHANBAD/summary',
      headers: { authorization: `Bearer ${jhMinistryToken}` },
    });
    assert.equal(stateDhanbadSummary.statusCode, 200);

    // State Ministry user triggering personal SOS must succeed (never 403)
    const now = new Date();
    const stateUserSos = await app.inject({
      method: 'POST',
      url: '/api/v1/incidents/sync',
      headers: { authorization: `Bearer ${jhMinistryToken}` },
      payload: {
        clientEventId: randomUUID(),
        title: 'Personal SOS by Official',
        summary: 'Every signed-in role can trigger emergency SOS',
        severity: 'CRITICAL',
        source: 'MANUAL_SOS',
        provenance: 'LIVE_VERIFIED',
        stateCode: 'JH',
        districtCode: 'JH-RANCHI',
        connect112: true,
        lamportClock: 1,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
      },
    });
    assert.equal(stateUserSos.statusCode, 201);

    // Nearest responders spatial endpoint
    const nearest = await app.inject({
      method: 'GET',
      url: '/api/v1/geo/nearest-responders?lat=23.3441&lon=85.3096',
      headers: { authorization: `Bearer ${centralToken}` },
    });
    assert.equal(nearest.statusCode, 200);
    assert.ok(nearest.json().nearest.length >= 1);
    assert.equal(typeof nearest.json().nearest[0].distanceKm, 'number');
  });
});
