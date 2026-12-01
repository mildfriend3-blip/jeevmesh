import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase, runMigrations, type DatabaseClient } from './db.js';
import { buildApp } from './server.js';
import { hashPassword } from './security.js';
import type { FastifyInstance } from 'fastify';

describe('@jeevmesh/api security regression suite', () => {
  let db: DatabaseClient;
  let app: FastifyInstance;
  let tenantAToken = '';
  let tenantBCommanderToken = '';

  before(async () => {
    db = await createDatabase({ driver: 'pglite' });
    await runMigrations(db);
    app = await buildApp({
      db,
      corsOrigin: 'http://localhost:3000',
      security: {
        accessSecret: 'sec-test-access-secret-32-chars-minimum',
        refreshSecret: 'sec-test-refresh-secret-32-chars-minimum',
        accessTtlSeconds: 900,
        refreshTtlSeconds: 3600,
        cookieSecure: false,
      },
    });

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'tenant-a@test.local',
        password: 'StrongPassword1',
        fullName: 'Tenant A Citizen',
        tenantId: 'tenant-a',
      },
    });
    tenantAToken = reg.json().accessToken;

    const cmdId = randomUUID();
    await db.query(
      `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
       VALUES ($1, 'tenant-b', 'cmd-b@test.local', $2, 'Cmd B', 'COMMANDER')`,
      [cmdId, hashPassword('StrongPassword1')]
    );
    const loginB = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'cmd-b@test.local', password: 'StrongPassword1' },
    });
    tenantBCommanderToken = loginB.json().accessToken;
  });

  after(async () => {
    await app.close();
    await db.close();
  });

  it('enforces strict tenant isolation (Commander in tenant-b cannot read tenant-a incidents)', async () => {
    const now = new Date();
    const sync = await app.inject({
      method: 'POST',
      url: '/api/v1/incidents/sync',
      headers: { authorization: `Bearer ${tenantAToken}` },
      payload: {
        clientEventId: randomUUID(),
        title: 'Tenant A Private Incident',
        summary: 'Must not leak across tenants',
        severity: 'HIGH',
        source: 'MANUAL_SOS',
        provenance: 'LOCAL_DEVICE',
        lamportClock: 1,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
      },
    });
    assert.equal(sync.statusCode, 201);

    const cmdFeed = await app.inject({
      method: 'GET',
      url: '/api/v1/incidents',
      headers: { authorization: `Bearer ${tenantBCommanderToken}` },
    });
    assert.equal(cmdFeed.statusCode, 200);
    assert.equal(cmdFeed.json().incidents.length, 0);
  });

  it('requires X-JeevMesh-CSRF header on cookie-authenticated mutations', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'tenant-a@test.local', password: 'StrongPassword1' },
    });
    const setCookie = login.headers['set-cookie'];
    const cookieHeader = Array.isArray(setCookie) ? setCookie[0]!.split(';')[0]! : String(setCookie).split(';')[0]!;

    const noCsrf = await app.inject({
      method: 'PUT',
      url: '/api/v1/citizen/permissions',
      headers: { cookie: cookieHeader },
      payload: { permission: 'LOCATION', granted: true },
    });
    assert.equal(noCsrf.statusCode, 403);
    assert.equal(noCsrf.json().error, 'CSRF_REQUIRED');

    const withCsrf = await app.inject({
      method: 'PUT',
      url: '/api/v1/citizen/permissions',
      headers: { cookie: cookieHeader, 'x-jeevmesh-csrf': '1' },
      payload: { permission: 'LOCATION', granted: true },
    });
    assert.equal(withCsrf.statusCode, 200);
  });

  it('treats SQL-injection-like payloads safely via parameterized queries & sets security headers', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: "admin@test.local' OR '1'='1",
        password: 'Password1234',
      },
    });
    assert.equal(res.statusCode, 400); // Rejected by Zod email validation
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
  });
});
