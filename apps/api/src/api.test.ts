import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase, runMigrations, type DatabaseClient } from './db.js';
import { seedDemoData } from './seed.js';
import { buildApp } from './server.js';
import type { FastifyInstance } from 'fastify';

describe('@jeevmesh/api integration & security suite', () => {
  let db: DatabaseClient;
  let app: FastifyInstance;
  let citizenAToken = '';
  let citizenBToken = '';
  let responderToken = '';
  let commanderToken = '';
  let analystToken = '';
  let govToken = '';

  before(async () => {
    db = await createDatabase({ driver: 'pglite' });
    await runMigrations(db);
    await seedDemoData(db);
    app = await buildApp({
      db,
      corsOrigin: '*',
      security: {
        accessSecret: 'test-access-secret-must-be-32-chars-long',
        refreshSecret: 'test-refresh-secret-must-be-32-chars-long',
        accessTtlSeconds: 900,
        refreshTtlSeconds: 3600,
        cookieSecure: false,
      },
    });

    // Register two citizens in metro-sector-1
    const regA = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'alice@test.local',
        password: 'Password1234',
        fullName: 'Alice Citizen',
        role: 'CITIZEN',
      },
    });
    assert.equal(regA.statusCode, 201);
    citizenAToken = regA.json().accessToken;

    const regB = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'bob@test.local',
        password: 'Password1234',
        fullName: 'Bob Citizen',
        role: 'CITIZEN',
      },
    });
    assert.equal(regB.statusCode, 201);
    citizenBToken = regB.json().accessToken;

    const loginRole = async (email: string, password: string) => {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email, password },
      });
      assert.equal(r.statusCode, 200);
      return r.json().accessToken as string;
    };

    responderToken = await loginRole('responder@demo.jeevmesh.local', 'India@113');
    commanderToken = await loginRole('command@demo.jeevmesh.local', 'India@113');
    analystToken = await loginRole('analyst@demo.jeevmesh.local', 'JeevMeshDemo!2026');
    govToken = await loginRole('governance@demo.jeevmesh.local', 'JeevMeshDemo!2026');
  });

  after(async () => {
    await app.close();
    await db.close();
  });

  it('prevents privilege escalation on self-registration', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'attacker@test.local',
        password: 'Password1234',
        fullName: 'Attacker',
        role: 'COMMANDER',
      },
    });
    assert.equal(res.statusCode, 403);
  });

  it('enforces idempotent offline incident sync & blocks cross-user IDOR access', async () => {
    const eventId = randomUUID();
    const now = new Date();
    const syncPayload = {
      clientEventId: eventId,
      title: 'Offline SOS Alert',
      summary: 'Manual SOS created while offline',
      severity: 'CRITICAL',
      source: 'MANUAL_SOS',
      provenance: 'LOCAL_DEVICE',
      location: {
        latitude: 23.344,
        longitude: 85.309,
        accuracyMeters: 12,
        capturedAt: now.toISOString(),
        consentGranted: true,
      },
      lamportClock: 1,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
    };

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/incidents/sync',
      headers: { authorization: `Bearer ${citizenAToken}` },
      payload: syncPayload,
    });
    assert.equal(first.statusCode, 201);
    assert.equal(first.json().deliveryState, 'DELIVERED_CONFIRMED');

    // Replay same clientEventId -> deduplicated
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/incidents/sync',
      headers: { authorization: `Bearer ${citizenAToken}` },
      payload: syncPayload,
    });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().deduplicated, true);

    // Citizen B cannot see Citizen A's incidents
    const bobList = await app.inject({
      method: 'GET',
      url: '/api/v1/citizen/incidents',
      headers: { authorization: `Bearer ${citizenBToken}` },
    });
    assert.equal(bobList.statusCode, 200);
    const ids = (bobList.json().incidents as Array<{ client_event_id: string }>).map(
      (i) => i.client_event_id
    );
    assert.equal(ids.includes(eventId), false);

    // Citizen cannot read Command/Responder incident feed
    const forbiddenFeed = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${citizenAToken}` },
    });
    assert.equal(forbiddenFeed.statusCode, 403);
  });

  it('allows Responder status update and Commander allocation while blocking Citizen allocation', async () => {
    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${responderToken}` },
    });
    assert.equal(list.statusCode, 200);
    const target = list.json().incidents.find((i: { lifecycle_state: string }) => i.lifecycle_state === 'OPEN');
    assert.ok(target);

    const ackRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidents/${target.id}/status`,
      headers: { authorization: `Bearer ${responderToken}` },
      payload: { lifecycleState: 'ACKNOWLEDGED', note: 'Responder en route' },
    });
    assert.equal(ackRes.statusCode, 200);

    const allocForbidden = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidents/${target.id}/status`,
      headers: { authorization: `Bearer ${responderToken}` },
      payload: {
        lifecycleState: 'DISPATCHED',
        assignedResponderId: '10000000-0000-4000-8000-000000000002',
      },
    });
    assert.equal(allocForbidden.statusCode, 403);

    const allocOk = await app.inject({
      method: 'PATCH',
      url: `/api/v1/incidents/${target.id}/status`,
      headers: { authorization: `Bearer ${commanderToken}` },
      payload: {
        lifecycleState: 'DISPATCHED',
        assignedResponderId: '10000000-0000-4000-8000-000000000002',
        severity: 'CRITICAL',
      },
    });
    assert.equal(allocOk.statusCode, 200);
  });

  it('enforces Governance and privacy-preserving k-anonymous Analytics isolation', async () => {
    const gov = await app.inject({
      method: 'GET',
      url: '/api/v1/governance/overview',
      headers: { authorization: `Bearer ${govToken}` },
    });
    assert.equal(gov.statusCode, 200);
    assert.ok(Array.isArray(gov.json().auditLogs));

    const analytics = await app.inject({
      method: 'GET',
      url: '/api/v1/analytics/summary',
      headers: { authorization: `Bearer ${analystToken}` },
    });
    assert.equal(analytics.statusCode, 200);
    assert.equal(analytics.json().kAnonymityThreshold, 3);

    // Health analyst cannot access Governance audit logs or Citizen PII
    const analystForbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/governance/overview',
      headers: { authorization: `Bearer ${analystToken}` },
    });
    assert.equal(analystForbidden.statusCode, 403);
  });

  it('supports citizen data export and account deletion', async () => {
    const exp = await app.inject({
      method: 'GET',
      url: '/api/v1/citizen/export',
      headers: { authorization: `Bearer ${citizenBToken}` },
    });
    assert.equal(exp.statusCode, 200);
    assert.equal(exp.json().user.email, 'bob@test.local');

    const del = await app.inject({
      method: 'DELETE',
      url: '/api/v1/citizen/account',
      headers: { authorization: `Bearer ${citizenBToken}` },
    });
    assert.equal(del.statusCode, 200);

    const loginAfter = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@test.local', password: 'Password1234' },
    });
    assert.equal(loginAfter.statusCode, 401);
  });
});
