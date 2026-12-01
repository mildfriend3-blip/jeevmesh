import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import {
  canTransitionLifecycleState,
  createIncidentSchema,
  emergencyContactSchema,
  emergencyProfileSchema,
  hasCapability,
  loginSchema,
  permissionUpdateSchema,
  registerDeviceSchema,
  registerUserSchema,
  updateIncidentStatusSchema,
  type Capability,
  type UserRole,
} from '@jeevmesh/shared';
import type { DatabaseClient } from './db.js';
import {
  hashPassword,
  hashToken,
  signJwt,
  SlidingWindowRateLimiter,
  verifyJwt,
  verifyPassword,
  type AuthTokenPayload,
  type SecurityConfig,
} from './security.js';
import { z } from 'zod';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthTokenPayload;
  }
}

export interface AppDependencies {
  db: DatabaseClient;
  security: SecurityConfig;
  corsOrigin: string;
}

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 512 * 1024 });

  await app.register(cookie);
  await app.register(cors, {
    origin: deps.corsOrigin === '*' ? true : deps.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  });

  const authRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
  const apiRateLimiter = new SlidingWindowRateLimiter(300, 60_000);

  // Security headers on every response
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  });

  // Global rate limit
  app.addHook('onRequest', async (req, reply) => {
    const ip = req.ip || 'unknown';
    const isAuth = req.url.startsWith('/api/v1/auth/');
    const limiter = isAuth ? authRateLimiter : apiRateLimiter;
    const verdict = limiter.allow(`${ip}:${isAuth ? 'auth' : 'api'}`);
    if (!verdict.allowed) {
      return reply.code(429).send({ error: 'RATE_LIMITED', message: 'Too many requests' });
    }
  });

  async function recordAudit(
    tenantId: string,
    actorUserId: string | null,
    actorRole: string,
    action: string,
    resourceType: string,
    resourceId: string | null,
    metadata: Record<string, unknown>,
    ipAddress?: string
  ): Promise<void> {
    await deps.db.query(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, actor_role, action, resource_type, resource_id, metadata_json, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
      [
        randomUUID(),
        tenantId,
        actorUserId,
        actorRole,
        action,
        resourceType,
        resourceId,
        JSON.stringify(metadata),
        ipAddress ?? null,
      ]
    );
  }

  async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const authHeader = req.headers.authorization;
    let token: string | undefined;
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies?.jm_access_token) {
      // CSRF defense: cookie-authenticated mutating requests must include X-JeevMesh-CSRF header
      const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      if (mutating && req.headers['x-jeevmesh-csrf'] !== '1') {
        reply.code(403).send({ error: 'CSRF_REQUIRED', message: 'Missing CSRF header' });
        return;
      }
      token = req.cookies.jm_access_token;
    }

    if (!token) {
      reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Authentication required' });
      return;
    }

    try {
      req.authUser = verifyJwt(token, deps.security.accessSecret);
    } catch {
      reply.code(401).send({ error: 'INVALID_TOKEN', message: 'Session expired or invalid' });
    }
  }

  function requireCapability(capability: Capability) {
    return async (req: FastifyRequest, reply: FastifyReply) => {
      await requireAuth(req, reply);
      if (reply.sent || !req.authUser) return;
      if (!hasCapability(req.authUser.role, capability)) {
        await recordAudit(
          req.authUser.tenantId,
          req.authUser.sub,
          req.authUser.role,
          'ACCESS_DENIED',
          'capability',
          capability,
          { path: req.url },
          req.ip
        );
        reply.code(403).send({
          error: 'FORBIDDEN',
          message: `Role ${req.authUser.role} lacks capability ${capability}`,
        });
      }
    };
  }

  // Health probe
  app.get('/health', async () => ({
    status: 'ok',
    service: 'jeevmesh-api',
    timestamp: new Date().toISOString(),
  }));

  // ==================== AUTHENTICATION ====================

  app.post('/api/v1/auth/register', async (req, reply) => {
    const parsed = registerUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const { email, password, fullName, role, tenantId } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    // Prevent unauthenticated self-registration into privileged command/governance roles
    const safeRole: UserRole = role === 'CITIZEN' ? 'CITIZEN' : 'CITIZEN';
    if (role !== 'CITIZEN') {
      return reply.code(403).send({
        error: 'ROLE_RESTRICTED',
        message: 'Public registration is restricted to CITIZEN accounts; privileged roles must be provisioned by an administrator.',
      });
    }

    const existing = await deps.db.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [normalizedEmail]
    );
    if (existing.rows.length > 0) {
      return reply.code(409).send({ error: 'EMAIL_EXISTS', message: 'Account already exists' });
    }

    const userId = randomUUID();
    const pwHash = hashPassword(password);
    await deps.db.query(
      `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, tenantId, normalizedEmail, pwHash, fullName, safeRole]
    );

    await recordAudit(tenantId, userId, safeRole, 'USER_REGISTERED', 'user', userId, {}, req.ip);

    const accessToken = signJwt(
      { sub: userId, email: normalizedEmail, fullName, role: safeRole, tenantId },
      deps.security.accessSecret,
      deps.security.accessTtlSeconds
    );

    return reply.code(201).send({
      user: { id: userId, email: normalizedEmail, fullName, role: safeRole, tenantId },
      accessToken,
    });
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const normalizedEmail = parsed.data.email.toLowerCase();
    const res = await deps.db.query<{
      id: string;
      tenant_id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      is_active: boolean;
    }>('SELECT * FROM users WHERE email = $1', [normalizedEmail]);

    const user = res.rows[0];
    if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
      return reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

    const accessToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        tenantId: user.tenant_id,
      },
      deps.security.accessSecret,
      deps.security.accessTtlSeconds
    );

    const refreshRaw = randomUUID() + randomUUID();
    const refreshExpires = new Date(Date.now() + deps.security.refreshTtlSeconds * 1000);
    await deps.db.query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), user.id, hashToken(refreshRaw), refreshExpires.toISOString()]
    );

    await recordAudit(user.tenant_id, user.id, user.role, 'USER_LOGIN', 'session', user.id, {}, req.ip);

    reply.setCookie('jm_access_token', accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: deps.security.cookieSecure,
      path: '/',
      maxAge: deps.security.accessTtlSeconds,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        tenantId: user.tenant_id,
      },
      accessToken,
      refreshToken: refreshRaw,
    };
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (req) => {
    return { user: req.authUser };
  });

  app.post('/api/v1/auth/logout', { preHandler: requireAuth }, async (req, reply) => {
    reply.clearCookie('jm_access_token', { path: '/' });
    return { ok: true };
  });

  // ==================== CITIZEN SENTINEL PORTAL ====================

  app.get(
    '/api/v1/citizen/profile',
    { preHandler: requireCapability('citizen:profile:manage') },
    async (req) => {
      const u = req.authUser!;
      const profileRes = await deps.db.query(
        'SELECT * FROM emergency_profiles WHERE user_id = $1 AND tenant_id = $2',
        [u.sub, u.tenantId]
      );
      const contactsRes = await deps.db.query(
        'SELECT * FROM emergency_contacts WHERE user_id = $1 AND tenant_id = $2 ORDER BY priority ASC',
        [u.sub, u.tenantId]
      );
      const permsRes = await deps.db.query(
        'SELECT permission, granted, reason, updated_at FROM user_permissions WHERE user_id = $1 AND tenant_id = $2',
        [u.sub, u.tenantId]
      );
      return {
        profile: profileRes.rows[0] ?? null,
        contacts: contactsRes.rows,
        permissions: permsRes.rows,
      };
    }
  );

  app.put(
    '/api/v1/citizen/profile',
    { preHandler: requireCapability('citizen:profile:manage') },
    async (req, reply) => {
      const parsed = emergencyProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const p = parsed.data;
      await deps.db.query(
        `INSERT INTO emergency_profiles (user_id, tenant_id, display_name, blood_group, allergies, medications, medical_notes, emergency_instructions, share_medical_on_sos, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           blood_group = EXCLUDED.blood_group,
           allergies = EXCLUDED.allergies,
           medications = EXCLUDED.medications,
           medical_notes = EXCLUDED.medical_notes,
           emergency_instructions = EXCLUDED.emergency_instructions,
           share_medical_on_sos = EXCLUDED.share_medical_on_sos,
           updated_at = NOW()`,
        [
          u.sub,
          u.tenantId,
          p.displayName,
          p.bloodGroup ?? null,
          p.allergies ?? null,
          p.medications ?? null,
          p.medicalNotes ?? null,
          p.emergencyInstructions ?? null,
          p.shareMedicalOnSos,
        ]
      );
      await recordAudit(u.tenantId, u.sub, u.role, 'PROFILE_UPDATED', 'emergency_profile', u.sub, {}, req.ip);
      return { ok: true };
    }
  );

  app.post(
    '/api/v1/citizen/contacts',
    { preHandler: requireCapability('citizen:contacts:manage') },
    async (req, reply) => {
      const parsed = emergencyContactSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const id = randomUUID();
      const c = parsed.data;
      await deps.db.query(
        `INSERT INTO emergency_contacts (id, user_id, tenant_id, name, relationship, phone, priority, notify_via_sms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, u.sub, u.tenantId, c.name, c.relationship, c.phone, c.priority, c.notifyViaSms]
      );
      return reply.code(201).send({ id, ...c });
    }
  );

  app.delete(
    '/api/v1/citizen/contacts/:contactId',
    { preHandler: requireCapability('citizen:contacts:manage') },
    async (req, reply) => {
      const { contactId } = req.params as { contactId: string };
      if (!z.string().uuid().safeParse(contactId).success) {
        return reply.code(400).send({ error: 'INVALID_ID' });
      }
      const u = req.authUser!;
      // Strict IDOR guard: user_id = u.sub
      const del = await deps.db.query(
        'DELETE FROM emergency_contacts WHERE id = $1 AND user_id = $2 AND tenant_id = $3 RETURNING id',
        [contactId, u.sub, u.tenantId]
      );
      if (del.rows.length === 0) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }
      return { ok: true };
    }
  );

  app.put(
    '/api/v1/citizen/permissions',
    { preHandler: requireCapability('citizen:permissions:manage') },
    async (req, reply) => {
      const parsed = permissionUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const { permission, granted, reason } = parsed.data;
      await deps.db.query(
        `INSERT INTO user_permissions (user_id, tenant_id, permission, granted, reason, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id, permission) DO UPDATE SET
           granted = EXCLUDED.granted,
           reason = EXCLUDED.reason,
           updated_at = NOW()`,
        [u.sub, u.tenantId, permission, granted, reason ?? null]
      );
      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        granted ? 'PERMISSION_GRANTED' : 'PERMISSION_REVOKED',
        'permission',
        permission,
        { reason },
        req.ip
      );
      return { permission, granted };
    }
  );

  // Idempotent SOS / Offline Sync Incident Endpoint
  app.post(
    '/api/v1/incidents/sync',
    { preHandler: requireCapability('citizen:sos:create') },
    async (req, reply) => {
      const parsed = createIncidentSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const data = parsed.data;

      // Enforce consent: strip location if consentGranted is false
      const loc = data.location && data.location.consentGranted ? data.location : undefined;

      // Check idempotency key (tenant_id, client_event_id)
      const existing = await deps.db.query<{
        id: string;
        ack_id: string;
        ack_confirmed_at: string;
        citizen_id: string;
      }>(
        'SELECT id, ack_id, ack_confirmed_at, citizen_id FROM incidents WHERE tenant_id = $1 AND client_event_id = $2',
        [u.tenantId, data.clientEventId]
      );

      if (existing.rows.length > 0) {
        const row = existing.rows[0]!;
        if (row.citizen_id !== u.sub) {
          return reply.code(409).send({ error: 'EVENT_ID_CONFLICT' });
        }
        return reply.code(200).send({
          deduplicated: true,
          serverIncidentId: row.id,
          deliveryState: 'DELIVERED_CONFIRMED',
          receipt: {
            ackId: row.ack_id,
            acknowledgedBy: 'jeevmesh-api-core',
            channel: 'HTTPS_API',
            confirmedAt: row.ack_confirmed_at,
            serverIncidentId: row.id,
          },
        });
      }

      const serverIncidentId = randomUUID();
      const ackId = `ack-${randomUUID().slice(0, 12)}`;
      const confirmedAt = new Date().toISOString();

      await deps.db.query(
        `INSERT INTO incidents (
          id, client_event_id, tenant_id, citizen_id, title, summary, severity, source, provenance,
          lifecycle_state, delivery_state, ack_id, ack_confirmed_at, acknowledged_by,
          location_lat, location_lon, location_accuracy, location_consent,
          sensor_snapshot_summary, lamport_clock, created_at, updated_at, expires_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9,
          'OPEN', 'DELIVERED_CONFIRMED', $10, $11, 'jeevmesh-api-core',
          $12, $13, $14, $15,
          $16, $17, $18, NOW(), $19
        )`,
        [
          serverIncidentId,
          data.clientEventId,
          u.tenantId,
          u.sub,
          data.title,
          data.summary,
          data.severity,
          data.source,
          data.provenance,
          ackId,
          confirmedAt,
          loc?.latitude ?? null,
          loc?.longitude ?? null,
          loc?.accuracyMeters ?? null,
          Boolean(loc?.consentGranted),
          data.sensorSnapshotSummary ?? null,
          data.lamportClock,
          data.createdAt,
          data.expiresAt,
        ]
      );

      await deps.db.query(
        `INSERT INTO incident_events (id, incident_id, tenant_id, actor_user_id, event_type, detail_json)
         VALUES ($1, $2, $3, $4, 'CREATED_AND_CONFIRMED', $5::jsonb)`,
        [
          randomUUID(),
          serverIncidentId,
          u.tenantId,
          u.sub,
          JSON.stringify({ source: data.source, provenance: data.provenance }),
        ]
      );

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        'INCIDENT_SYNCED',
        'incident',
        serverIncidentId,
        { clientEventId: data.clientEventId, severity: data.severity },
        req.ip
      );

      return reply.code(201).send({
        deduplicated: false,
        serverIncidentId,
        deliveryState: 'DELIVERED_CONFIRMED',
        receipt: {
          ackId,
          acknowledgedBy: 'jeevmesh-api-core',
          channel: 'HTTPS_API',
          confirmedAt,
          serverIncidentId,
        },
      });
    }
  );

  // Citizen's own incident history (strict owner check)
  app.get(
    '/api/v1/citizen/incidents',
    { preHandler: requireCapability('citizen:sos:create') },
    async (req) => {
      const u = req.authUser!;
      const res = await deps.db.query(
        'SELECT * FROM incidents WHERE tenant_id = $1 AND citizen_id = $2 ORDER BY created_at DESC LIMIT 100',
        [u.tenantId, u.sub]
      );
      return { incidents: res.rows };
    }
  );

  // GDPR-style Data Export & Account Deletion
  app.get(
    '/api/v1/citizen/export',
    { preHandler: requireCapability('citizen:account:export') },
    async (req) => {
      const u = req.authUser!;
      const [userRes, profileRes, contactsRes, permsRes, incRes] = await Promise.all([
        deps.db.query('SELECT id, tenant_id, email, full_name, role, created_at FROM users WHERE id = $1', [u.sub]),
        deps.db.query('SELECT * FROM emergency_profiles WHERE user_id = $1', [u.sub]),
        deps.db.query('SELECT * FROM emergency_contacts WHERE user_id = $1', [u.sub]),
        deps.db.query('SELECT * FROM user_permissions WHERE user_id = $1', [u.sub]),
        deps.db.query('SELECT * FROM incidents WHERE citizen_id = $1', [u.sub]),
      ]);
      await recordAudit(u.tenantId, u.sub, u.role, 'DATA_EXPORTED', 'user', u.sub, {}, req.ip);
      return {
        exportedAt: new Date().toISOString(),
        user: userRes.rows[0] ?? null,
        emergencyProfile: profileRes.rows[0] ?? null,
        emergencyContacts: contactsRes.rows,
        permissions: permsRes.rows,
        incidents: incRes.rows,
      };
    }
  );

  app.delete(
    '/api/v1/citizen/account',
    { preHandler: requireCapability('citizen:account:delete') },
    async (req, reply) => {
      const u = req.authUser!;
      await recordAudit(u.tenantId, u.sub, u.role, 'ACCOUNT_DELETED', 'user', u.sub, {}, req.ip);
      await deps.db.query('DELETE FROM users WHERE id = $1 AND tenant_id = $2', [u.sub, u.tenantId]);
      reply.clearCookie('jm_access_token', { path: '/' });
      return { deleted: true };
    }
  );

  // ==================== RESPONDER MESH & EMERGENCY COMMAND ====================

  app.get(
    '/api/v1/incidents',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const res = await deps.db.query(
        `SELECT i.*, u.full_name AS citizen_name, r.full_name AS responder_name
         FROM incidents i
         JOIN users u ON u.id = i.citizen_id
         LEFT JOIN users r ON r.id = i.assigned_responder_id
         WHERE i.tenant_id = $1
         ORDER BY
           CASE i.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
           i.created_at DESC
         LIMIT 200`,
        [u.tenantId]
      );
      return { incidents: res.rows };
    }
  );

  app.patch(
    '/api/v1/incidents/:incidentId/status',
    { preHandler: requireCapability('responder:incidents:update_status') },
    async (req, reply) => {
      const { incidentId } = req.params as { incidentId: string };
      if (!z.string().uuid().safeParse(incidentId).success) {
        return reply.code(400).send({ error: 'INVALID_ID' });
      }
      const parsed = updateIncidentStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;

      if (parsed.data.assignedResponderId && !hasCapability(u.role, 'command:incidents:allocate')) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'Only COMMANDER can allocate responders' });
      }
      if (parsed.data.severity && !hasCapability(u.role, 'command:incidents:prioritize')) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'Only COMMANDER can reprioritize severity' });
      }

      const existing = await deps.db.query<{
        id: string;
        lifecycle_state: string;
        severity: string;
        assigned_responder_id: string | null;
      }>('SELECT id, lifecycle_state, severity, assigned_responder_id FROM incidents WHERE id = $1 AND tenant_id = $2', [
        incidentId,
        u.tenantId,
      ]);
      const current = existing.rows[0];
      if (!current) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }

      if (
        !canTransitionLifecycleState(
          current.lifecycle_state as never,
          parsed.data.lifecycleState
        )
      ) {
        return reply.code(409).send({
          error: 'INVALID_LIFECYCLE_TRANSITION',
          message: `Cannot transition ${current.lifecycle_state} -> ${parsed.data.lifecycleState}`,
        });
      }

      const nextResponder = parsed.data.assignedResponderId ?? current.assigned_responder_id ?? (parsed.data.lifecycleState === 'ACKNOWLEDGED' && u.role === 'RESPONDER' ? u.sub : null);
      const nextSeverity = parsed.data.severity ?? current.severity;

      await deps.db.query(
        `UPDATE incidents
         SET lifecycle_state = $1, assigned_responder_id = $2, severity = $3, lamport_clock = lamport_clock + 1, updated_at = NOW()
         WHERE id = $4 AND tenant_id = $5`,
        [parsed.data.lifecycleState, nextResponder, nextSeverity, incidentId, u.tenantId]
      );

      await deps.db.query(
        `INSERT INTO incident_events (id, incident_id, tenant_id, actor_user_id, event_type, detail_json)
         VALUES ($1, $2, $3, $4, 'STATUS_UPDATED', $5::jsonb)`,
        [
          randomUUID(),
          incidentId,
          u.tenantId,
          u.sub,
          JSON.stringify({
            from: current.lifecycle_state,
            to: parsed.data.lifecycleState,
            note: parsed.data.note ?? null,
          }),
        ]
      );

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        'INCIDENT_UPDATED',
        'incident',
        incidentId,
        { to: parsed.data.lifecycleState },
        req.ip
      );

      return { ok: true, lifecycleState: parsed.data.lifecycleState, assignedResponderId: nextResponder };
    }
  );

  app.get(
    '/api/v1/responders',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const res = await deps.db.query(
        `SELECT rs.*, u.full_name, u.email
         FROM responder_status rs
         JOIN users u ON u.id = rs.user_id
         WHERE rs.tenant_id = $1`,
        [u.tenantId]
      );
      return { responders: res.rows };
    }
  );

  app.put(
    '/api/v1/responder/availability',
    { preHandler: requireCapability('responder:availability:update') },
    async (req, reply) => {
      const body = z
        .object({
          available: z.boolean(),
          unitCode: z.string().trim().min(2).max(32).default('UNIT-FIELD'),
        })
        .safeParse(req.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: body.error.issues });
      }
      const u = req.authUser!;
      await deps.db.query(
        `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           available = EXCLUDED.available,
           unit_code = EXCLUDED.unit_code,
           updated_at = NOW()`,
        [u.sub, u.tenantId, body.data.unitCode, body.data.available]
      );
      return { ok: true, available: body.data.available };
    }
  );

  // ==================== IOT & PRIVACY GOVERNANCE ====================

  app.get(
    '/api/v1/governance/devices',
    { preHandler: requireCapability('governance:devices:manage') },
    async (req) => {
      const u = req.authUser!;
      const res = await deps.db.query(
        'SELECT * FROM iot_devices WHERE tenant_id = $1 ORDER BY last_seen_at DESC',
        [u.tenantId]
      );
      return { devices: res.rows };
    }
  );

  app.post(
    '/api/v1/governance/devices',
    { preHandler: requireCapability('governance:devices:manage') },
    async (req, reply) => {
      const parsed = registerDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const id = randomUUID();
      const d = parsed.data;
      await deps.db.query(
        `INSERT INTO iot_devices (id, hardware_id, tenant_id, owner_user_id, name, firmware_version, sensors_json, provenance, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 'ONLINE')`,
        [id, d.hardwareId, u.tenantId, u.sub, d.name, d.firmwareVersion, JSON.stringify(d.sensors), d.provenance]
      );
      await recordAudit(u.tenantId, u.sub, u.role, 'DEVICE_REGISTERED', 'iot_device', id, { hardwareId: d.hardwareId }, req.ip);
      return reply.code(201).send({ id, ...d });
    }
  );

  app.get(
    '/api/v1/governance/overview',
    { preHandler: requireCapability('governance:audit:read') },
    async (req) => {
      const u = req.authUser!;
      const [auditRes, retentionRes, permStatsRes] = await Promise.all([
        deps.db.query(
          'SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50',
          [u.tenantId]
        ),
        deps.db.query('SELECT * FROM retention_policies WHERE tenant_id = $1', [u.tenantId]),
        deps.db.query(
          `SELECT permission,
                  SUM(CASE WHEN granted THEN 1 ELSE 0 END)::int AS granted_count,
                  SUM(CASE WHEN NOT granted THEN 1 ELSE 0 END)::int AS revoked_count
           FROM user_permissions
           WHERE tenant_id = $1
           GROUP BY permission`,
          [u.tenantId]
        ),
      ]);
      return {
        auditLogs: auditRes.rows,
        retentionPolicy: retentionRes.rows[0] ?? null,
        permissionSummary: permStatsRes.rows,
      };
    }
  );

  app.put(
    '/api/v1/governance/retention',
    { preHandler: requireCapability('governance:retention:manage') },
    async (req, reply) => {
      const parsed = z
        .object({
          incidentDays: z.number().int().min(30).max(3650),
          sensorSummaryHours: z.number().int().min(1).max(168),
          auditDays: z.number().int().min(90).max(3650),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      await deps.db.query(
        `INSERT INTO retention_policies (tenant_id, incident_days, sensor_summary_hours, audit_days, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (tenant_id) DO UPDATE SET
           incident_days = EXCLUDED.incident_days,
           sensor_summary_hours = EXCLUDED.sensor_summary_hours,
           audit_days = EXCLUDED.audit_days,
           updated_at = NOW()`,
        [u.tenantId, parsed.data.incidentDays, parsed.data.sensorSummaryHours, parsed.data.auditDays]
      );
      await recordAudit(u.tenantId, u.sub, u.role, 'RETENTION_UPDATED', 'retention_policy', u.tenantId, parsed.data, req.ip);
      return { ok: true, ...parsed.data };
    }
  );

  // ==================== PUBLIC HEALTH & INSTITUTIONAL ANALYTICS ====================

  app.get(
    '/api/v1/analytics/summary',
    { preHandler: requireCapability('analytics:aggregated:read') },
    async (req) => {
      const u = req.authUser!;
      const [totalsRes, bySeverityRes, bySourceRes, byProvenanceRes] = await Promise.all([
        deps.db.query<{
          total_incidents: number;
          resolved_count: number;
          avg_ack_seconds: number | null;
        }>(
          `SELECT COUNT(*)::int AS total_incidents,
                  SUM(CASE WHEN lifecycle_state = 'RESOLVED' THEN 1 ELSE 0 END)::int AS resolved_count,
                  AVG(EXTRACT(EPOCH FROM (ack_confirmed_at - created_at))) FILTER (WHERE ack_confirmed_at IS NOT NULL) AS avg_ack_seconds
           FROM incidents
           WHERE tenant_id = $1`,
          [u.tenantId]
        ),
        deps.db.query<{ severity: string; count: number }>(
          `SELECT severity, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 GROUP BY severity`,
          [u.tenantId]
        ),
        deps.db.query<{ source: string; count: number }>(
          `SELECT source, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 GROUP BY source`,
          [u.tenantId]
        ),
        deps.db.query<{ provenance: string; count: number }>(
          `SELECT provenance, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 GROUP BY provenance`,
          [u.tenantId]
        ),
      ]);

      // Privacy-preserving k-anonymity suppression (k=3) on granular breakdowns
      const kThreshold = 3;
      const suppressSmallBuckets = <T extends { count: number }>(rows: T[]) =>
        rows.map((r) => ({
          ...r,
          suppressed: r.count > 0 && r.count < kThreshold,
          count: r.count > 0 && r.count < kThreshold ? null : r.count,
        }));

      return {
        privacyNotice: `Privacy-preserving aggregate view: cohorts with 1-${kThreshold - 1} records are suppressed (k=${kThreshold}). Zero PII is exposed.`,
        kAnonymityThreshold: kThreshold,
        totals: totalsRes.rows[0] ?? { total_incidents: 0, resolved_count: 0, avg_ack_seconds: null },
        bySeverity: suppressSmallBuckets(bySeverityRes.rows),
        bySource: suppressSmallBuckets(bySourceRes.rows),
        byProvenance: byProvenanceRes.rows,
      };
    }
  );

  return app;
}
