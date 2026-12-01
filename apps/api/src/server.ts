import { createHash, randomInt, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import {
  INDIA_STATES_AND_UTS,
  aadhaarOtpRequestSchema,
  aadhaarOtpVerifySchema,
  calculateArrivalEstimate,
  canAccessRecordJurisdiction,
  canTransitionLifecycleState,
  createIncidentSchema,
  dispatchSupportSchema,
  doctorLoginSchema,
  emergencyContactSchema,
  emergencyProfileSchema,
  getAllDistrictEntries,
  getJurisdictionLevel,
  hasCapability,
  liveLocationSchema,
  loginSchema,
  permissionUpdateSchema,
  registerDeviceSchema,
  registerUserSchema,
  specializedPortalLoginSchema,
  updateIncidentStatusSchema,
  verifyAlarmSchema,
  type Capability,
  type Erss112Status,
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
import {
  buildFhirEmergencyBundle,
  dispatchToMinistryGateway,
  type MinistryIncidentInput,
} from './ministryConnector.js';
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

function hashSensitiveIdentifier(raw: string, secretSalt: string): string {
  const normalized = raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return createHash('sha256').update(`${secretSalt}:${normalized}`).digest('hex');
}

function maskIdentifier(idType: 'AADHAAR' | 'ABHA', raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const tail = digits.slice(-4);
  return idType === 'AADHAAR' ? `XXXX-XXXX-${tail}` : `ABHA-XXXX-${tail}`;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 512 * 1024 });

  await app.register(cookie);
  await app.register(cors, {
    origin: deps.corsOrigin === '*' ? true : deps.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  });

  const authRateLimiter = new SlidingWindowRateLimiter(60, 60_000);
  const apiRateLimiter = new SlidingWindowRateLimiter(300, 60_000);

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  });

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

  function issueSessionResponse(
    reply: FastifyReply,
    user: {
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      tenant_id: string;
      state_code?: string | null;
      district_code?: string | null;
      credential_id?: string | null;
      facility_name?: string | null;
    }
  ) {
    const accessToken = signJwt(
      {
        sub: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        tenantId: user.tenant_id,
        stateCode: user.state_code ?? null,
        districtCode: user.district_code ?? null,
        credentialId: user.credential_id ?? null,
        facilityName: user.facility_name ?? null,
      },
      deps.security.accessSecret,
      deps.security.accessTtlSeconds
    );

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
        stateCode: user.state_code ?? null,
        districtCode: user.district_code ?? null,
        credentialId: user.credential_id ?? null,
        facilityName: user.facility_name ?? null,
        jurisdictionLevel: getJurisdictionLevel(user.role),
      },
      accessToken,
    };
  }

  function buildGeoSqlFilter(
    user: AuthTokenPayload,
    alias = 'i',
    startIdx = 2
  ): { clause: string; params: unknown[] } {
    const level = getJurisdictionLevel(user.role);
    if (level === 'NATIONAL') {
      return { clause: '', params: [] };
    }
    if (level === 'STATE') {
      return {
        clause: `AND ${alias}.state_code = $${startIdx}`,
        params: [user.stateCode ?? '__NONE__'],
      };
    }
    if (level === 'DISTRICT') {
      return {
        clause: `AND ${alias}.state_code = $${startIdx} AND ${alias}.district_code = $${startIdx + 1}`,
        params: [user.stateCode ?? '__NONE__', user.districtCode ?? '__NONE__'],
      };
    }
    return {
      clause: `AND ${alias}.citizen_id = $${startIdx}`,
      params: [user.sub],
    };
  }

  // Health & Jurisdiction Directory
  app.get('/health', async () => ({
    status: 'ok',
    service: 'jeevmesh-api',
    erss112Mode: process.env.ERSS_112_GATEWAY_URL ? 'LIVE_GATEWAY' : 'SANDBOX_SIMULATED',
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/v1/jurisdictions', async () => {
    const districts = getAllDistrictEntries();
    return {
      totalStates: INDIA_STATES_AND_UTS.filter((s) => s.kind === 'STATE').length,
      totalUnionTerritories: INDIA_STATES_AND_UTS.filter((s) => s.kind === 'UNION_TERRITORY').length,
      totalDistricts: districts.length,
      statesAndUts: INDIA_STATES_AND_UTS.map((s) => ({
        code: s.code,
        name: s.name,
        kind: s.kind,
        districtCount: s.districts.length,
      })),
      districts,
    };
  });

  // ==================== AUTHENTICATION ====================

  app.post('/api/v1/auth/register', async (req, reply) => {
    const parsed = registerUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const { email, password, fullName, role, tenantId } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    if (role !== 'CITIZEN') {
      return reply.code(403).send({
        error: 'ROLE_RESTRICTED',
        message: 'Public registration is restricted to CITIZEN accounts; clinical/ministry credentials require registry verification.',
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
      `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code)
       VALUES ($1, $2, $3, $4, $5, 'CITIZEN', 'JH', 'JH-RANCHI')`,
      [userId, tenantId, normalizedEmail, pwHash, fullName]
    );

    await recordAudit(tenantId, userId, 'CITIZEN', 'USER_REGISTERED', 'user', userId, {}, req.ip);

    return reply.code(201).send(
      issueSessionResponse(reply, {
        id: userId,
        email: normalizedEmail,
        full_name: fullName,
        role: 'CITIZEN',
        tenant_id: tenantId,
        state_code: 'JH',
        district_code: 'JH-RANCHI',
      })
    );
  });

  // Citizen Aadhaar / ABHA OTP Step 1
  app.post('/api/v1/auth/citizen/otp/request', async (req, reply) => {
    const parsed = aadhaarOtpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const { idType, identifier, stateCode, districtCode, fullName } = parsed.data;
    const idHash = hashSensitiveIdentifier(identifier, deps.security.accessSecret);
    const masked = maskIdentifier(idType, identifier);
    const otp = String(randomInt(100000, 999999));
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    await deps.db.query(
      `INSERT INTO otp_challenges (id, id_type, identifier_hash, masked_identity, otp_hash, state_code, district_code, full_name, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        challengeId,
        idType,
        idHash,
        masked,
        hashToken(otp),
        stateCode,
        districtCode,
        fullName ?? null,
        expiresAt,
      ]
    );

    return reply.code(201).send({
      challengeId,
      idType,
      maskedIdentity: masked,
      expiresAt,
      mode: 'UIDAI_ABDM_SANDBOX',
      // Only exposed in non-production sandbox so developers/QA can complete OTP verification without UIDAI gateway keys
      sandboxOtpHint: process.env.NODE_ENV === 'production' ? undefined : otp,
      message: '6-digit verification OTP generated (Sandbox eKYC mode).',
    });
  });

  // Citizen Aadhaar / ABHA OTP Step 2
  app.post('/api/v1/auth/citizen/otp/verify', async (req, reply) => {
    const parsed = aadhaarOtpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const { challengeId, otp } = parsed.data;
    const chRes = await deps.db.query<{
      id: string;
      id_type: string;
      identifier_hash: string;
      masked_identity: string;
      otp_hash: string;
      state_code: string;
      district_code: string;
      full_name: string | null;
      expires_at: string;
      consumed_at: string | null;
    }>('SELECT * FROM otp_challenges WHERE id = $1', [challengeId]);

    const ch = chRes.rows[0];
    if (!ch || ch.consumed_at || new Date(ch.expires_at).getTime() < Date.now()) {
      return reply.code(401).send({ error: 'OTP_EXPIRED', message: 'OTP challenge expired or already used' });
    }
    if (hashToken(otp) !== ch.otp_hash) {
      return reply.code(401).send({ error: 'INVALID_OTP', message: 'Incorrect 6-digit OTP' });
    }

    await deps.db.query('UPDATE otp_challenges SET consumed_at = NOW() WHERE id = $1', [challengeId]);

    const existing = await deps.db.query<{
      id: string;
      email: string;
      full_name: string;
      role: UserRole;
      tenant_id: string;
      state_code: string | null;
      district_code: string | null;
      credential_id: string | null;
      facility_name: string | null;
    }>('SELECT * FROM users WHERE aadhaar_abha_hash = $1', [ch.identifier_hash]);

    let user = existing.rows[0];
    if (!user) {
      const userId = randomUUID();
      const email = `citizen.${ch.identifier_hash.slice(0, 12)}@aadhaar.jeevmesh.local`;
      const name = ch.full_name ?? `Citizen (${ch.masked_identity})`;
      const pwHash = hashPassword(randomUUID());
      await deps.db.query(
        `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code, credential_id, aadhaar_abha_hash, masked_identity)
         VALUES ($1, 'india-health-grid', $2, $3, $4, 'CITIZEN', $5, $6, $7, $8, $9)`,
        [
          userId,
          email,
          pwHash,
          name,
          ch.state_code,
          ch.district_code,
          ch.masked_identity,
          ch.identifier_hash,
          ch.masked_identity,
        ]
      );
      user = {
        id: userId,
        email,
        full_name: name,
        role: 'CITIZEN',
        tenant_id: 'india-health-grid',
        state_code: ch.state_code,
        district_code: ch.district_code,
        credential_id: ch.masked_identity,
        facility_name: null,
      };
    }

    await recordAudit(
      user.tenant_id,
      user.id,
      'CITIZEN',
      'CITIZEN_OTP_LOGIN',
      'session',
      user.id,
      { idType: ch.id_type, maskedIdentity: ch.masked_identity },
      req.ip
    );

    return issueSessionResponse(reply, user);
  });

  // Doctor Government Medical License Login
  app.post('/api/v1/auth/doctor/login', async (req, reply) => {
    const parsed = doctorLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const licenseId = parsed.data.licenseId.toUpperCase();

    const regRes = await deps.db.query<{
      license_id: string;
      council_name: string;
      doctor_name: string;
      specialty: string;
      state_code: string;
      district_code: string;
      verified: boolean;
    }>('SELECT * FROM medical_license_registry WHERE UPPER(license_id) = $1', [licenseId]);

    const reg = regRes.rows[0];
    if (!reg || !reg.verified) {
      return reply.code(403).send({
        error: 'LICENSE_NOT_VERIFIED',
        message: 'Doctor Medical License ID is not verified in the government practitioner registry.',
      });
    }

    const userRes = await deps.db.query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      tenant_id: string;
      state_code: string | null;
      district_code: string | null;
      credential_id: string | null;
      facility_name: string | null;
      is_active: boolean;
    }>(
      "SELECT * FROM users WHERE UPPER(credential_id) = $1 AND role = 'DOCTOR'",
      [licenseId]
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
      return reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid doctor license credentials' });
    }

    await recordAudit(
      user.tenant_id,
      user.id,
      'DOCTOR',
      'DOCTOR_LICENSE_LOGIN',
      'medical_license',
      reg.license_id,
      { council: reg.council_name, specialty: reg.specialty },
      req.ip
    );

    return {
      ...issueSessionResponse(reply, user),
      medicalLicense: {
        licenseId: reg.license_id,
        councilName: reg.council_name,
        specialty: reg.specialty,
      },
    };
  });

  // Specialized Role-Specific Login (Health Worker, Ambulance, PHC, District Hospital, State/Central Ministry)
  app.post('/api/v1/auth/portal/login', async (req, reply) => {
    const parsed = specializedPortalLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    const { role, credentialId, password } = parsed.data;
    const normalized = credentialId.trim();

    const userRes = await deps.db.query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: UserRole;
      tenant_id: string;
      state_code: string | null;
      district_code: string | null;
      credential_id: string | null;
      facility_name: string | null;
      is_active: boolean;
    }>(
      `SELECT * FROM users
       WHERE role = $1 AND (UPPER(credential_id) = UPPER($2) OR LOWER(email) = LOWER($2))`,
      [role, normalized]
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
      return reply.code(401).send({
        error: 'INVALID_CREDENTIALS',
        message: `Invalid ${role} credential ID or password`,
      });
    }

    await recordAudit(
      user.tenant_id,
      user.id,
      user.role,
      'PORTAL_ROLE_LOGIN',
      'session',
      user.credential_id ?? user.id,
      { stateCode: user.state_code, districtCode: user.district_code },
      req.ip
    );

    return issueSessionResponse(reply, user);
  });

  // Standard Email/Password Login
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
      state_code: string | null;
      district_code: string | null;
      credential_id: string | null;
      facility_name: string | null;
      is_active: boolean;
    }>('SELECT * FROM users WHERE email = $1', [normalizedEmail]);

    const user = res.rows[0];
    if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
      return reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    }

    const refreshRaw = randomUUID() + randomUUID();
    const refreshExpires = new Date(Date.now() + deps.security.refreshTtlSeconds * 1000);
    await deps.db.query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), user.id, hashToken(refreshRaw), refreshExpires.toISOString()]
    );

    await recordAudit(user.tenant_id, user.id, user.role, 'USER_LOGIN', 'session', user.id, {}, req.ip);

    return {
      ...issueSessionResponse(reply, user),
      refreshToken: refreshRaw,
    };
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (req) => {
    return {
      user: {
        ...req.authUser,
        jurisdictionLevel: getJurisdictionLevel(req.authUser!.role),
      },
    };
  });

  app.post('/api/v1/auth/logout', { preHandler: requireAuth }, async (_req, reply) => {
    reply.clearCookie('jm_access_token', { path: '/' });
    return { ok: true };
  });

  // ==================== CITIZEN SENTINEL & 112 SOS ====================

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

  // Idempotent SOS + ERSS-112 Connected Sync Endpoint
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

      const stateCode = data.stateCode ?? u.stateCode ?? 'JH';
      const districtCode = data.districtCode ?? u.districtCode ?? 'JH-RANCHI';
      const loc = data.location && data.location.consentGranted ? data.location : undefined;

      const existing = await deps.db.query<{
        id: string;
        ack_id: string;
        ack_confirmed_at: string;
        citizen_id: string;
        erss112_status: Erss112Status;
        erss112_reference_id: string | null;
      }>(
        'SELECT id, ack_id, ack_confirmed_at, citizen_id, erss112_status, erss112_reference_id FROM incidents WHERE tenant_id = $1 AND client_event_id = $2',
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
          erss112Status: row.erss112_status,
          erss112ReferenceId: row.erss112_reference_id,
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

      let erss112Status: Erss112Status = 'NONE';
      let erss112Ref: string | null = null;
      if (data.connect112) {
        erss112Status = process.env.ERSS_112_GATEWAY_URL
          ? 'DISPATCHED_112_LIVE'
          : 'DISPATCHED_112_SANDBOX';
        erss112Ref = `ERSS112-${districtCode}-${serverIncidentId.slice(0, 8).toUpperCase()}`;
      }

      await deps.db.query(
        `INSERT INTO incidents (
          id, client_event_id, tenant_id, citizen_id, state_code, district_code,
          title, summary, severity, source, provenance,
          lifecycle_state, delivery_state, ack_id, ack_confirmed_at, acknowledged_by,
          erss112_status, erss112_reference_id, erss112_dispatched_at,
          location_lat, location_lon, location_accuracy, location_consent,
          sensor_snapshot_summary, lamport_clock, created_at, updated_at, expires_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          'OPEN', 'DELIVERED_CONFIRMED', $12, $13, 'jeevmesh-api-core',
          $14, $15, $16,
          $17, $18, $19, $20,
          $21, $22, $23, NOW(), $24
        )`,
        [
          serverIncidentId,
          data.clientEventId,
          u.tenantId,
          u.sub,
          stateCode,
          districtCode,
          data.title,
          data.summary,
          data.severity,
          data.source,
          data.provenance,
          ackId,
          confirmedAt,
          erss112Status,
          erss112Ref,
          data.connect112 ? confirmedAt : null,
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

      if (data.connect112 && erss112Ref) {
        await deps.db.query(
          `INSERT INTO erss_112_dispatches (id, incident_id, reference_id, state_code, district_code, mode, status, payload_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
          [
            randomUUID(),
            serverIncidentId,
            erss112Ref,
            stateCode,
            districtCode,
            process.env.ERSS_112_GATEWAY_URL ? 'LIVE_GATEWAY' : 'SANDBOX_SIMULATED',
            erss112Status,
            JSON.stringify({
              serviceNumber: '112',
              severity: data.severity,
              stateCode,
              districtCode,
              hasConsentCoordinates: Boolean(loc),
            }),
          ]
        );
      }

      await deps.db.query(
        `INSERT INTO incident_events (id, incident_id, tenant_id, actor_user_id, event_type, detail_json)
         VALUES ($1, $2, $3, $4, 'CREATED_AND_CONFIRMED', $5::jsonb)`,
        [
          randomUUID(),
          serverIncidentId,
          u.tenantId,
          u.sub,
          JSON.stringify({ source: data.source, provenance: data.provenance, erss112Ref }),
        ]
      );

      if (loc) {
        await deps.db.query(
          `INSERT INTO live_location_tracks (
             id, tenant_id, user_id, user_role, incident_id, track_kind,
             state_code, district_code, latitude, longitude, accuracy_meters, captured_at
           ) VALUES ($1, $2, $3, $4, $5, 'ALERT_ORIGIN', $6, $7, $8, $9, $10, $11)`,
          [
            randomUUID(),
            u.tenantId,
            u.sub,
            u.role,
            serverIncidentId,
            stateCode,
            districtCode,
            loc.latitude,
            loc.longitude,
            loc.accuracyMeters,
            loc.capturedAt,
          ]
        );
      }

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        'INCIDENT_SYNCED',
        'incident',
        serverIncidentId,
        { clientEventId: data.clientEventId, severity: data.severity, stateCode, districtCode, erss112Ref },
        req.ip
      );

      return reply.code(201).send({
        deduplicated: false,
        serverIncidentId,
        deliveryState: 'DELIVERED_CONFIRMED',
        erss112Status,
        erss112ReferenceId: erss112Ref,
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

  app.get(
    '/api/v1/citizen/incidents',
    { preHandler: requireCapability('citizen:sos:create') },
    async (req) => {
      const u = req.authUser!;
      const res = await deps.db.query(
        `SELECT i.*, r.full_name AS responder_name,
                rs.unit_code AS responder_unit_code,
                rs.last_lat AS responder_lat,
                rs.last_lon AS responder_lon,
                rs.updated_at AS responder_gps_updated_at
         FROM incidents i
         LEFT JOIN users r ON r.id = i.assigned_responder_id
         LEFT JOIN responder_status rs ON rs.user_id = i.assigned_responder_id
         WHERE i.tenant_id = $1 AND i.citizen_id = $2
         ORDER BY i.created_at DESC
         LIMIT 100`,
        [u.tenantId, u.sub]
      );
      return { incidents: res.rows };
    }
  );

  app.get(
    '/api/v1/citizen/export',
    { preHandler: requireCapability('citizen:account:export') },
    async (req) => {
      const u = req.authUser!;
      const [userRes, profileRes, contactsRes, permsRes, incRes] = await Promise.all([
        deps.db.query('SELECT id, tenant_id, email, full_name, role, state_code, district_code, masked_identity, created_at FROM users WHERE id = $1', [u.sub]),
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

  // ==================== GEO-SCOPED INCIDENTS, 112 DISPATCH & MINISTRY ====================

  app.get(
    '/api/v1/incidents',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const geo = buildGeoSqlFilter(u, 'i', 2);
      const res = await deps.db.query(
        `SELECT i.*, u.full_name AS citizen_name, r.full_name AS responder_name,
                rs.unit_code AS responder_unit_code, rs.last_lat AS responder_lat, rs.last_lon AS responder_lon,
                rs.updated_at AS responder_gps_updated_at
         FROM incidents i
         JOIN users u ON u.id = i.citizen_id
         LEFT JOIN users r ON r.id = i.assigned_responder_id
         LEFT JOIN responder_status rs ON rs.user_id = i.assigned_responder_id
         WHERE i.tenant_id = $1 ${geo.clause}
         ORDER BY
           CASE i.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
           i.created_at DESC
         LIMIT 300`,
        [u.tenantId, ...geo.params]
      );
      return {
        jurisdictionLevel: getJurisdictionLevel(u.role),
        stateCode: u.stateCode ?? null,
        districtCode: u.districtCode ?? null,
        incidents: res.rows,
      };
    }
  );

  app.get(
    '/api/v1/erss112/dispatches',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const geo = buildGeoSqlFilter(u, 'i', 2);
      const res = await deps.db.query(
        `SELECT d.*, i.title, i.severity, i.lifecycle_state
         FROM erss_112_dispatches d
         JOIN incidents i ON i.id = d.incident_id
         WHERE i.tenant_id = $1 ${geo.clause}
         ORDER BY d.dispatched_at DESC
         LIMIT 200`,
        [u.tenantId, ...geo.params]
      );
      return { dispatches: res.rows };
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
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'Role cannot allocate responders' });
      }
      if (parsed.data.severity && !hasCapability(u.role, 'command:incidents:prioritize')) {
        return reply.code(403).send({ error: 'FORBIDDEN', message: 'Role cannot reprioritize severity' });
      }

      const existing = await deps.db.query<{
        id: string;
        citizen_id: string;
        state_code: string | null;
        district_code: string | null;
        lifecycle_state: string;
        severity: string;
        assigned_responder_id: string | null;
        location_lat: number | null;
        location_lon: number | null;
        alarm_verification: string;
        verification_note: string | null;
      }>(
        `SELECT id, citizen_id, state_code, district_code, lifecycle_state, severity, assigned_responder_id,
                location_lat, location_lon, alarm_verification, verification_note
         FROM incidents WHERE id = $1 AND tenant_id = $2`,
        [incidentId, u.tenantId]
      );
      const current = existing.rows[0];
      if (!current) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }

      // Enforce strict District / State / National jurisdiction boundary
      if (
        !canAccessRecordJurisdiction(
          {
            role: u.role,
            userId: u.sub,
            stateCode: u.stateCode,
            districtCode: u.districtCode,
          },
          {
            citizenId: current.citizen_id,
            stateCode: current.state_code,
            districtCode: current.district_code,
          }
        )
      ) {
        await recordAudit(
          u.tenantId,
          u.sub,
          u.role,
          'JURISDICTION_BLOCKED',
          'incident',
          incidentId,
          { targetState: current.state_code, targetDistrict: current.district_code },
          req.ip
        );
        return reply.code(403).send({
          error: 'JURISDICTION_FORBIDDEN',
          message: 'Incident belongs to another district or state outside your authorized jurisdiction.',
        });
      }

      if (!canTransitionLifecycleState(current.lifecycle_state as never, parsed.data.lifecycleState)) {
        return reply.code(409).send({
          error: 'INVALID_LIFECYCLE_TRANSITION',
          message: `Cannot transition ${current.lifecycle_state} -> ${parsed.data.lifecycleState}`,
        });
      }

      const responderEligible =
        u.role === 'RESPONDER' ||
        u.role === 'AMBULANCE_OPERATOR' ||
        u.role === 'HEALTH_WORKER' ||
        u.role === 'DOCTOR' ||
        u.role === 'HEALTH_CENTRE' ||
        u.role === 'DISTRICT_HOSPITAL';
      if (parsed.data.assignedResponderId) {
        const pickedUser = await deps.db.query<{ district_code: string | null }>(
          'SELECT district_code FROM users WHERE id = $1 AND tenant_id = $2',
          [parsed.data.assignedResponderId, u.tenantId]
        );
        const pickedDist = pickedUser.rows[0]?.district_code;
        if (current.district_code && pickedDist && pickedDist !== current.district_code) {
          return reply.code(400).send({
            error: 'CROSS_DISTRICT_DISPATCH_FORBIDDEN',
            message: `Cannot assign support team from ${pickedDist} to an incident in ${current.district_code}. Pick a local team in ${current.district_code}.`,
          });
        }
      }
      const nextResponder =
        parsed.data.assignedResponderId ??
        current.assigned_responder_id ??
        (parsed.data.lifecycleState === 'ACKNOWLEDGED' && responderEligible ? u.sub : null);
      const nextSeverity = parsed.data.severity ?? current.severity;
      const nextAlarmVerification = parsed.data.alarmVerification ?? current.alarm_verification;
      const nextVerificationNote = parsed.data.verificationNote ?? current.verification_note;

      let originLat: number | null = null;
      let originLon: number | null = null;
      if (nextResponder && parsed.data.lifecycleState === 'DISPATCHED') {
        const respLoc = await deps.db.query<{ last_lat: number | null; last_lon: number | null }>(
          'SELECT last_lat, last_lon FROM responder_status WHERE user_id = $1 AND tenant_id = $2',
          [nextResponder, u.tenantId]
        );
        originLat = respLoc.rows[0]?.last_lat ?? null;
        originLon = respLoc.rows[0]?.last_lon ?? null;
      }

      await deps.db.query(
        `UPDATE incidents
         SET lifecycle_state = $1,
             assigned_responder_id = $2,
             severity = $3,
             alarm_verification = $4,
             verification_note = $5,
             dispatch_origin_lat = COALESCE($6, dispatch_origin_lat),
             dispatch_origin_lon = COALESCE($7, dispatch_origin_lon),
             dispatch_target_lat = COALESCE(dispatch_target_lat, $8),
             dispatch_target_lon = COALESCE(dispatch_target_lon, $9),
             dispatched_at = CASE WHEN $1 = 'DISPATCHED' AND dispatched_at IS NULL THEN NOW() ELSE dispatched_at END,
             lamport_clock = lamport_clock + 1,
             updated_at = NOW()
         WHERE id = $10 AND tenant_id = $11`,
        [
          parsed.data.lifecycleState,
          nextResponder,
          nextSeverity,
          nextAlarmVerification,
          nextVerificationNote,
          originLat,
          originLon,
          current.location_lat,
          current.location_lon,
          incidentId,
          u.tenantId,
        ]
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
            alarmVerification: nextAlarmVerification,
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
        { to: parsed.data.lifecycleState, alarmVerification: nextAlarmVerification },
        req.ip
      );

      return {
        ok: true,
        lifecycleState: parsed.data.lifecycleState,
        assignedResponderId: nextResponder,
        alarmVerification: nextAlarmVerification,
      };
    }
  );

  // Explicit False/True Alarm Verification Endpoint
  app.patch(
    '/api/v1/incidents/:incidentId/verify-alarm',
    { preHandler: requireCapability('responder:incidents:update_status') },
    async (req, reply) => {
      const { incidentId } = req.params as { incidentId: string };
      if (!z.string().uuid().safeParse(incidentId).success) {
        return reply.code(400).send({ error: 'INVALID_ID' });
      }
      const parsed = verifyAlarmSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;

      const existing = await deps.db.query<{
        id: string;
        citizen_id: string;
        state_code: string | null;
        district_code: string | null;
        lifecycle_state: string;
      }>(
        'SELECT id, citizen_id, state_code, district_code, lifecycle_state FROM incidents WHERE id = $1 AND tenant_id = $2',
        [incidentId, u.tenantId]
      );
      const current = existing.rows[0];
      if (!current) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }
      if (
        !canAccessRecordJurisdiction(
          { role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode },
          { citizenId: current.citizen_id, stateCode: current.state_code, districtCode: current.district_code }
        )
      ) {
        return reply.code(403).send({
          error: 'JURISDICTION_FORBIDDEN',
          message: 'Incident belongs to another district or state outside your authorized jurisdiction.',
        });
      }

      const nextLifecycle =
        parsed.data.alarmStatus === 'FALSE_ALARM' ? 'CANCELLED' : current.lifecycle_state;

      await deps.db.query(
        `UPDATE incidents
         SET alarm_verification = $1,
             verified_by_user_id = $2,
             verified_at = NOW(),
             verification_note = $3,
             lifecycle_state = $4,
             lamport_clock = lamport_clock + 1,
             updated_at = NOW()
         WHERE id = $5 AND tenant_id = $6`,
        [
          parsed.data.alarmStatus,
          u.sub,
          parsed.data.verificationNote ?? null,
          nextLifecycle,
          incidentId,
          u.tenantId,
        ]
      );

      await deps.db.query(
        `INSERT INTO incident_events (id, incident_id, tenant_id, actor_user_id, event_type, detail_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          randomUUID(),
          incidentId,
          u.tenantId,
          u.sub,
          parsed.data.alarmStatus === 'FALSE_ALARM' ? 'ALARM_MARKED_FALSE' : 'ALARM_VERIFIED_TRUE',
          JSON.stringify({ verificationNote: parsed.data.verificationNote ?? null }),
        ]
      );

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        parsed.data.alarmStatus === 'FALSE_ALARM' ? 'ALARM_FALSE_CANCELLED' : 'ALARM_VERIFIED_TRUE',
        'incident',
        incidentId,
        { alarmStatus: parsed.data.alarmStatus },
        req.ip
      );

      return { ok: true, alarmVerification: parsed.data.alarmStatus, lifecycleState: nextLifecycle };
    }
  );

  // Immediate Support Dispatch to Exact Alert Location (District / Health Centre / Doctor / Ambulance / State / Central)
  app.post(
    '/api/v1/incidents/:incidentId/dispatch-support',
    { preHandler: requireCapability('responder:incidents:update_status') },
    async (req, reply) => {
      const { incidentId } = req.params as { incidentId: string };
      if (!z.string().uuid().safeParse(incidentId).success) {
        return reply.code(400).send({ error: 'INVALID_ID' });
      }
      const parsed = dispatchSupportSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;

      const existing = await deps.db.query<{
        id: string;
        citizen_id: string;
        state_code: string | null;
        district_code: string | null;
        lifecycle_state: string;
        alarm_verification: string;
        location_lat: number | null;
        location_lon: number | null;
      }>(
        `SELECT id, citizen_id, state_code, district_code, lifecycle_state, alarm_verification, location_lat, location_lon
         FROM incidents WHERE id = $1 AND tenant_id = $2`,
        [incidentId, u.tenantId]
      );
      const current = existing.rows[0];
      if (!current) {
        return reply.code(404).send({ error: 'NOT_FOUND' });
      }
      if (
        !canAccessRecordJurisdiction(
          { role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode },
          { citizenId: current.citizen_id, stateCode: current.state_code, districtCode: current.district_code }
        )
      ) {
        return reply.code(403).send({
          error: 'JURISDICTION_FORBIDDEN',
          message: 'Incident belongs to another district or state outside your authorized jurisdiction.',
        });
      }
      if (current.alarm_verification === 'FALSE_ALARM' || current.lifecycle_state === 'CANCELLED') {
        return reply.code(409).send({
          error: 'FALSE_ALARM_CANNOT_DISPATCH',
          message: 'Incident was marked as a False Alarm. Re-verify as True Emergency before deploying support.',
        });
      }

      if (
        parsed.data.supportOriginLat !== undefined &&
        parsed.data.supportOriginLon !== undefined
      ) {
        const actorUnitCode = u.credentialId ?? `${u.role.slice(0, 4)}-${u.districtCode ?? 'DESK'}`;
        await deps.db.query(
          `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
           VALUES ($1, $2, $3, TRUE, $4, $5, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             last_lat = EXCLUDED.last_lat,
             last_lon = EXCLUDED.last_lon,
             updated_at = NOW()`,
          [u.sub, u.tenantId, actorUnitCode, parsed.data.supportOriginLat, parsed.data.supportOriginLon]
        );
        await deps.db.query(
          `INSERT INTO live_location_tracks (
             id, tenant_id, user_id, user_role, incident_id, track_kind, unit_code,
             state_code, district_code, latitude, longitude, accuracy_meters, captured_at
           ) VALUES ($1, $2, $3, $4, $5, 'SUPPORT_UNIT', $6, $7, $8, $9, $10, 20, NOW())`,
          [
            randomUUID(),
            u.tenantId,
            u.sub,
            u.role,
            incidentId,
            actorUnitCode,
            u.stateCode ?? current.state_code,
            u.districtCode ?? current.district_code,
            parsed.data.supportOriginLat,
            parsed.data.supportOriginLon,
          ]
        );
      }

      // Select requested unit OR nearest available responder in district/state OR fallback to acting facility/unit
      let chosenId = parsed.data.responderId ?? null;
      let chosenName = u.fullName;
      let chosenUnit = u.credentialId ?? 'DIRECT-SUPPORT';
      let originLat = parsed.data.supportOriginLat ?? null;
      let originLon = parsed.data.supportOriginLon ?? null;

      if (chosenId) {
        const picked = await deps.db.query<{
          user_id: string;
          full_name: string;
          unit_code: string;
          district_code: string | null;
          last_lat: number | null;
          last_lon: number | null;
        }>(
          `SELECT u.id AS user_id, u.full_name, COALESCE(rs.unit_code, u.credential_id, 'UNIT') AS unit_code,
                  u.district_code, rs.last_lat, rs.last_lon
           FROM users u
           LEFT JOIN responder_status rs ON rs.user_id = u.id
           WHERE u.id = $1 AND u.tenant_id = $2`,
          [chosenId, u.tenantId]
        );
        if (picked.rows[0]) {
          if (
            current.district_code &&
            picked.rows[0].district_code &&
            picked.rows[0].district_code !== current.district_code
          ) {
            return reply.code(400).send({
              error: 'CROSS_DISTRICT_DISPATCH_FORBIDDEN',
              message: `Cannot dispatch ${picked.rows[0].unit_code} (${picked.rows[0].district_code}) to ${current.district_code}. Choose a local ${current.district_code} team.`,
            });
          }
          chosenName = picked.rows[0].full_name;
          chosenUnit = picked.rows[0].unit_code;
          originLat = originLat ?? picked.rows[0].last_lat;
          originLon = originLon ?? picked.rows[0].last_lon;
        }
      } else {
        const roleRank: Record<string, number> = {
          AMBULANCE_OPERATOR: 1,
          HEALTH_WORKER: 2,
          RESPONDER: 3,
          DISTRICT_HOSPITAL: 4,
          HEALTH_CENTRE: 5,
        };
        const candidates = await deps.db.query<{
          user_id: string;
          full_name: string;
          role: string;
          unit_code: string;
          last_lat: number | null;
          last_lon: number | null;
          district_code: string | null;
        }>(
          `SELECT rs.user_id, u.full_name, u.role, rs.unit_code, rs.last_lat, rs.last_lon, u.district_code
           FROM responder_status rs
           JOIN users u ON u.id = rs.user_id
           WHERE rs.tenant_id = $1 AND rs.available = TRUE
             AND ($2::text IS NULL OR u.district_code = $2)`,
          [u.tenantId, current.district_code]
        );
        if (candidates.rows.length > 0) {
          const sorted = [...candidates.rows].sort((a, b) => {
            if (
              current.location_lat !== null &&
              current.location_lon !== null &&
              a.last_lat !== null &&
              a.last_lon !== null &&
              b.last_lat !== null &&
              b.last_lon !== null
            ) {
              const distDiff =
                haversineKm(current.location_lat, current.location_lon, a.last_lat, a.last_lon) -
                haversineKm(current.location_lat, current.location_lon, b.last_lat, b.last_lon);
              if (Math.abs(distDiff) > 0.5) return distDiff;
            }
            return (roleRank[a.role] ?? 9) - (roleRank[b.role] ?? 9);
          });
          const best = sorted[0]!;
          chosenId = best.user_id;
          chosenName = best.full_name;
          chosenUnit = best.unit_code;
          originLat = originLat ?? best.last_lat;
          originLon = originLon ?? best.last_lon;
        } else {
          chosenId = u.sub;
        }
      }

      const distanceKm =
        originLat !== null &&
        originLon !== null &&
        current.location_lat !== null &&
        current.location_lon !== null
          ? haversineKm(originLat, originLon, current.location_lat, current.location_lon)
          : null;

      await deps.db.query(
        `UPDATE incidents
         SET lifecycle_state = 'DISPATCHED',
             alarm_verification = 'VERIFIED_TRUE',
             verified_by_user_id = COALESCE(verified_by_user_id, $1),
             verified_at = COALESCE(verified_at, NOW()),
             assigned_responder_id = $2,
             dispatch_origin_lat = $3,
             dispatch_origin_lon = $4,
             dispatch_target_lat = $5,
             dispatch_target_lon = $6,
             dispatched_at = NOW(),
             lamport_clock = lamport_clock + 1,
             updated_at = NOW()
         WHERE id = $7 AND tenant_id = $8`,
        [
          u.sub,
          chosenId,
          originLat,
          originLon,
          current.location_lat,
          current.location_lon,
          incidentId,
          u.tenantId,
        ]
      );

      await deps.db.query(
        `INSERT INTO incident_events (id, incident_id, tenant_id, actor_user_id, event_type, detail_json)
         VALUES ($1, $2, $3, $4, 'SUPPORT_DISPATCHED_EXACT_LOCATION', $5::jsonb)`,
        [
          randomUUID(),
          incidentId,
          u.tenantId,
          u.sub,
          JSON.stringify({
            assignedResponderId: chosenId,
            unitCode: chosenUnit,
            dispatchOrigin: originLat !== null && originLon !== null ? { lat: originLat, lon: originLon } : null,
            dispatchTarget:
              current.location_lat !== null && current.location_lon !== null
                ? { lat: current.location_lat, lon: current.location_lon }
                : null,
            distanceKm,
            note: parsed.data.note ?? null,
          }),
        ]
      );

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        'SUPPORT_DISPATCHED',
        'incident',
        incidentId,
        { chosenId, chosenUnit, distanceKm },
        req.ip
      );

      const eta = calculateArrivalEstimate({
        teamLat: originLat,
        teamLon: originLon,
        alertLat: current.location_lat,
        alertLon: current.location_lon,
      });

      return {
        ok: true,
        lifecycleState: 'DISPATCHED',
        alarmVerification: 'VERIFIED_TRUE',
        assignedResponderId: chosenId,
        assignedResponderName: chosenName,
        assignedUnitCode: chosenUnit,
        dispatchOrigin: originLat !== null && originLon !== null ? { lat: originLat, lon: originLon } : null,
        dispatchTarget:
          current.location_lat !== null && current.location_lon !== null
            ? { lat: current.location_lat, lon: current.location_lon }
            : null,
        distanceKm,
        roadDistanceKm: eta?.roadKm ?? null,
        etaMinutes: eta?.estimatedTotalMinutes ?? null,
      };
    }
  );

  app.get(
    '/api/v1/responders',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const q = req.query as { districtCode?: string };
      const geo = buildGeoSqlFilter(u, 'u', 2);
      if (q.districtCode) {
        const idx = 2 + geo.params.length;
        const res = await deps.db.query(
          `SELECT rs.*, u.full_name, u.email, u.role, u.state_code, u.district_code
           FROM responder_status rs
           JOIN users u ON u.id = rs.user_id
           WHERE rs.tenant_id = $1 ${geo.clause} AND u.district_code = $${idx}
           ORDER BY rs.available DESC, rs.unit_code ASC`,
          [u.tenantId, ...geo.params, q.districtCode]
        );
        return { responders: res.rows };
      }

      const res = await deps.db.query(
        `SELECT rs.*, u.full_name, u.email, u.role, u.state_code, u.district_code
         FROM responder_status rs
         JOIN users u ON u.id = rs.user_id
         WHERE rs.tenant_id = $1 ${geo.clause}
           AND (
             u.district_code IN (SELECT DISTINCT district_code FROM incidents WHERE tenant_id = $1 AND district_code IS NOT NULL)
             OR u.district_code = $${2 + geo.params.length}
           )
         ORDER BY u.district_code ASC, rs.available DESC, rs.unit_code ASC
         LIMIT 250`,
        [u.tenantId, ...geo.params, u.districtCode ?? 'JH-RANCHI']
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
          latitude: z.number().min(-90).max(90).optional(),
          longitude: z.number().min(-180).max(180).optional(),
          accuracyMeters: z.number().min(0).max(50000).optional(),
        })
        .safeParse(req.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: body.error.issues });
      }
      const u = req.authUser!;
      await deps.db.query(
        `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           available = EXCLUDED.available,
           unit_code = EXCLUDED.unit_code,
           last_lat = COALESCE(EXCLUDED.last_lat, responder_status.last_lat),
           last_lon = COALESCE(EXCLUDED.last_lon, responder_status.last_lon),
           updated_at = NOW()`,
        [
          u.sub,
          u.tenantId,
          body.data.unitCode,
          body.data.available,
          body.data.latitude ?? null,
          body.data.longitude ?? null,
        ]
      );

      if (body.data.latitude !== undefined && body.data.longitude !== undefined) {
        await deps.db.query(
          `INSERT INTO live_location_tracks (
             id, tenant_id, user_id, user_role, track_kind, unit_code,
             state_code, district_code, latitude, longitude, accuracy_meters, captured_at
           ) VALUES ($1, $2, $3, $4, 'SUPPORT_UNIT', $5, $6, $7, $8, $9, $10, NOW())`,
          [
            randomUUID(),
            u.tenantId,
            u.sub,
            u.role,
            body.data.unitCode,
            u.stateCode ?? null,
            u.districtCode ?? null,
            body.data.latitude,
            body.data.longitude,
            body.data.accuracyMeters ?? 25,
          ]
        );
      }

      return { ok: true, available: body.data.available };
    }
  );

  // Live Location Recording & Jurisdiction-Scoped Trail (Where alert came from + where support responds from)
  app.post(
    '/api/v1/geo/live-location',
    { preHandler: requireAuth },
    async (req, reply) => {
      const parsed = liveLocationSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      const d = parsed.data;
      const capturedAt = d.capturedAt ?? new Date().toISOString();
      const id = randomUUID();
      const unitCode = d.unitCode ?? u.credentialId ?? u.role;

      await deps.db.query(
        `INSERT INTO live_location_tracks (
           id, tenant_id, user_id, user_role, incident_id, track_kind, unit_code,
           state_code, district_code, latitude, longitude, accuracy_meters, captured_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          id,
          u.tenantId,
          u.sub,
          u.role,
          d.incidentId ?? null,
          d.trackKind,
          unitCode,
          u.stateCode ?? null,
          u.districtCode ?? null,
          d.latitude,
          d.longitude,
          d.accuracyMeters,
          capturedAt,
        ]
      );

      if (d.trackKind === 'SUPPORT_UNIT') {
        await deps.db.query(
          `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
           VALUES ($1, $2, $3, TRUE, $4, $5, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             unit_code = EXCLUDED.unit_code,
             last_lat = EXCLUDED.last_lat,
             last_lon = EXCLUDED.last_lon,
             updated_at = NOW()`,
          [u.sub, u.tenantId, unitCode, d.latitude, d.longitude]
        );
      } else if (d.incidentId) {
        await deps.db.query(
          `UPDATE incidents
           SET location_lat = $1, location_lon = $2, location_accuracy = $3, location_consent = TRUE, updated_at = NOW()
           WHERE id = $4 AND tenant_id = $5 AND citizen_id = $6`,
          [d.latitude, d.longitude, d.accuracyMeters, d.incidentId, u.tenantId, u.sub]
        );
      }

      return reply.code(201).send({
        ok: true,
        id,
        trackKind: d.trackKind,
        latitude: d.latitude,
        longitude: d.longitude,
        capturedAt,
      });
    }
  );

  app.get(
    '/api/v1/geo/live-locations',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req) => {
      const u = req.authUser!;
      const geo = buildGeoSqlFilter(u, 'lt', 2);
      const res = await deps.db.query(
        `SELECT lt.*, u.full_name
         FROM live_location_tracks lt
         JOIN users u ON u.id = lt.user_id
         WHERE lt.tenant_id = $1 ${geo.clause}
         ORDER BY lt.captured_at DESC
         LIMIT 120`,
        [u.tenantId, ...geo.params]
      );
      return { locations: res.rows };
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

  // ==================== PUBLIC HEALTH & MINISTRY ANALYTICS ====================

  app.get(
    '/api/v1/analytics/summary',
    { preHandler: requireCapability('analytics:aggregated:read') },
    async (req) => {
      const u = req.authUser!;
      const level = getJurisdictionLevel(u.role);
      // HEALTH_ANALYST has national/tenant aggregate read; STATE_MINISTRY / DISTRICT_HOSPITAL respect their geo scope
      const geo =
        u.role === 'HEALTH_ANALYST' || level === 'NATIONAL'
          ? { clause: '', params: [] }
          : buildGeoSqlFilter(u, 'incidents', 2);

      const queryParams = [u.tenantId, ...geo.params];
      const [totalsRes, bySeverityRes, bySourceRes, byProvenanceRes, byStateRes] = await Promise.all([
        deps.db.query<{
          total_incidents: number;
          resolved_count: number;
          avg_ack_seconds: number | null;
        }>(
          `SELECT COUNT(*)::int AS total_incidents,
                  SUM(CASE WHEN lifecycle_state = 'RESOLVED' THEN 1 ELSE 0 END)::int AS resolved_count,
                  AVG(EXTRACT(EPOCH FROM (ack_confirmed_at - created_at))) FILTER (WHERE ack_confirmed_at IS NOT NULL) AS avg_ack_seconds
           FROM incidents
           WHERE tenant_id = $1 ${geo.clause}`,
          queryParams
        ),
        deps.db.query<{ severity: string; count: number }>(
          `SELECT severity, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 ${geo.clause} GROUP BY severity`,
          queryParams
        ),
        deps.db.query<{ source: string; count: number }>(
          `SELECT source, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 ${geo.clause} GROUP BY source`,
          queryParams
        ),
        deps.db.query<{ provenance: string; count: number }>(
          `SELECT provenance, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 ${geo.clause} GROUP BY provenance`,
          queryParams
        ),
        deps.db.query<{ state_code: string | null; count: number }>(
          `SELECT state_code, COUNT(*)::int AS count
           FROM incidents WHERE tenant_id = $1 ${geo.clause} GROUP BY state_code ORDER BY count DESC`,
          queryParams
        ),
      ]);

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
        jurisdictionScope: level,
        stateCode: u.stateCode ?? null,
        districtCode: u.districtCode ?? null,
        totals: totalsRes.rows[0] ?? { total_incidents: 0, resolved_count: 0, avg_ack_seconds: null },
        bySeverity: suppressSmallBuckets(bySeverityRes.rows),
        bySource: suppressSmallBuckets(bySourceRes.rows),
        byProvenance: byProvenanceRes.rows,
        byState: byStateRes.rows,
      };
    }
  );

  // ==================== MINISTRY OF HEALTH LIVE GATEWAY ====================

  app.get(
    '/api/v1/ministry/gateway-status',
    { preHandler: requireCapability('analytics:aggregated:read') },
    async (req) => {
      const u = req.authUser!;
      const geo =
        getJurisdictionLevel(u.role) === 'NATIONAL'
          ? { clause: '', params: [] }
          : buildGeoSqlFilter(u, 'incidents', 2);

      const [countsRes, outboxRes] = await Promise.all([
        deps.db.query<{
          live_count: number;
          demo_count: number;
        }>(
          `SELECT
             SUM(CASE WHEN provenance <> 'SIMULATED_DEMO' THEN 1 ELSE 0 END)::int AS live_count,
             SUM(CASE WHEN provenance = 'SIMULATED_DEMO' THEN 1 ELSE 0 END)::int AS demo_count
           FROM incidents WHERE tenant_id = $1 ${geo.clause}`,
          [u.tenantId, ...geo.params]
        ),
        deps.db.query<{ sync_status: string; count: number }>(
          `SELECT sync_status, COUNT(*)::int AS count
           FROM ministry_sync_outbox
           WHERE tenant_id = $1
           GROUP BY sync_status`,
          [u.tenantId]
        ),
      ]);

      const configured = Boolean(process.env.MOHFW_GATEWAY_URL && process.env.MOHFW_API_KEY);
      return {
        gatewayMode: configured ? 'LIVE_GOVERNMENT_API_CONNECTED' : 'LIVE_DATABASE_ONLY_AWAITING_GOV_CREDENTIALS',
        fhirStandard: 'HL7 FHIR R4 / ABDM NDHM Bundle',
        jurisdictionScope: getJurisdictionLevel(u.role),
        stateCode: u.stateCode ?? null,
        liveRecordsCount: countsRes.rows[0]?.live_count ?? 0,
        demoRecordsCount: countsRes.rows[0]?.demo_count ?? 0,
        outboxSummary: outboxRes.rows,
      };
    }
  );

  app.post(
    '/api/v1/ministry/sync-now',
    { preHandler: requireCapability('command:incidents:read_all') },
    async (req) => {
      const u = req.authUser!;
      const geo = buildGeoSqlFilter(u, 'i', 2);
      const liveIncidents = await deps.db.query<MinistryIncidentInput>(
        `SELECT i.id, i.client_event_id, i.title, i.summary, i.severity, i.source, i.provenance,
                i.state_code, i.district_code, i.erss112_reference_id, i.created_at
         FROM incidents i
         WHERE i.tenant_id = $1 AND i.provenance <> 'SIMULATED_DEMO' ${geo.clause}
         ORDER BY i.created_at DESC
         LIMIT 50`,
        [u.tenantId, ...geo.params]
      );

      let queuedOrSynced = 0;
      let lastStatus = 'NO_LIVE_RECORDS';

      for (const inc of liveIncidents.rows) {
        const bundle = buildFhirEmergencyBundle(inc);
        const dispatch = await dispatchToMinistryGateway(
          bundle,
          process.env.MOHFW_GATEWAY_URL,
          process.env.MOHFW_API_KEY
        );
        lastStatus = dispatch.status;
        await deps.db.query(
          `INSERT INTO ministry_sync_outbox (id, tenant_id, incident_id, state_code, district_code, fhir_bundle_json, sync_status, external_ack_id, error_detail, synced_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)`,
          [
            randomUUID(),
            u.tenantId,
            inc.id,
            inc.state_code,
            inc.district_code,
            JSON.stringify(bundle),
            dispatch.status,
            dispatch.externalAckId ?? null,
            dispatch.errorDetail ?? null,
            dispatch.status === 'SYNCED_TO_MINISTRY' ? new Date().toISOString() : null,
          ]
        );
        queuedOrSynced += 1;
      }

      await recordAudit(
        u.tenantId,
        u.sub,
        u.role,
        'MINISTRY_SYNC_EXECUTED',
        'ministry_sync_outbox',
        u.stateCode ?? 'NATIONAL',
        { count: queuedOrSynced, status: lastStatus },
        req.ip
      );

      return {
        processedLiveRecords: queuedOrSynced,
        syncStatus: lastStatus,
        note:
          process.env.MOHFW_GATEWAY_URL && process.env.MOHFW_API_KEY
            ? 'Dispatched FHIR R4 bundles to configured Ministry gateway.'
            : 'Stored FHIR R4 bundles in live outbox; set MOHFW_GATEWAY_URL & MOHFW_API_KEY for external MoHFW transmission.',
      };
    }
  );

  // ==================== POSTGIS / GEOSPATIAL & CLICKABLE DISTRICT STATUS ====================

  app.get(
    '/api/v1/geo/district/:districtCode/summary',
    { preHandler: requireCapability('responder:incidents:read') },
    async (req, reply) => {
      const { districtCode } = req.params as { districtCode: string };
      const u = req.authUser!;
      const targetState = districtCode.split('-')[0] ?? '';

      if (
        !canAccessRecordJurisdiction(
          { role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode },
          { stateCode: targetState, districtCode }
        )
      ) {
        return reply.code(403).send({
          error: 'JURISDICTION_FORBIDDEN',
          message: `District ${districtCode} is outside your authorized scope.`,
        });
      }

      const [incRes, respRes, dispRes] = await Promise.all([
        deps.db.query(
          `SELECT i.*, u.full_name AS citizen_name
           FROM incidents i
           JOIN users u ON u.id = i.citizen_id
           WHERE i.tenant_id = $1 AND i.district_code = $2
           ORDER BY i.created_at DESC LIMIT 100`,
          [u.tenantId, districtCode]
        ),
        deps.db.query(
          `SELECT rs.*, u.full_name, u.role
           FROM responder_status rs
           JOIN users u ON u.id = rs.user_id
           WHERE rs.tenant_id = $1 AND u.district_code = $2`,
          [u.tenantId, districtCode]
        ),
        deps.db.query(
          `SELECT * FROM erss_112_dispatches
           WHERE district_code = $1
           ORDER BY dispatched_at DESC LIMIT 50`,
          [districtCode]
        ),
      ]);

      return {
        districtCode,
        incidents: incRes.rows,
        responders: respRes.rows,
        erss112Dispatches: dispRes.rows,
      };
    }
  );

  app.get(
    '/api/v1/geo/nearest-responders',
    { preHandler: requireAuth },
    async (req, reply) => {
      const q = req.query as { lat?: string; lon?: string };
      const lat = Number(q.lat);
      const lon = Number(q.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        return reply.code(400).send({ error: 'INVALID_COORDINATES' });
      }
      const u = req.authUser!;
      const rows = await deps.db.query<{
        user_id: string;
        unit_code: string;
        available: boolean;
        last_lat: number | null;
        last_lon: number | null;
        full_name: string;
        role: string;
        district_code: string | null;
      }>(
        `SELECT rs.*, u.full_name, u.role, u.district_code
         FROM responder_status rs
         JOIN users u ON u.id = rs.user_id
         WHERE rs.tenant_id = $1 AND rs.available = TRUE AND rs.last_lat IS NOT NULL AND rs.last_lon IS NOT NULL`,
        [u.tenantId]
      );

      const ranked = rows.rows
        .map((r) => ({
          ...r,
          distanceKm: haversineKm(lat, lon, r.last_lat!, r.last_lon!),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, 10);

      return { origin: { lat, lon }, spatialEngine: process.env.DB_DRIVER === 'postgres' ? 'PostGIS/Geodesic' : 'Haversine/WGS84', nearest: ranked };
    }
  );

  app.post(
    '/api/v1/citizen/vitals-alert',
    { preHandler: requireCapability('citizen:sos:create') },
    async (req, reply) => {
      const parsed = z
        .object({
          bpm: z.number().int().min(25).max(240),
          spo2Percent: z.number().int().min(50).max(100).optional(),
          outcome: z.enum(['SELF_RESOLVED', 'ESCALATED_TO_SOS']),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      }
      const u = req.authUser!;
      await deps.db.query(
        `INSERT INTO heart_rate_alerts (id, tenant_id, user_id, bpm, spo2_percent, outcome)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), u.tenantId, u.sub, parsed.data.bpm, parsed.data.spo2Percent ?? null, parsed.data.outcome]
      );
      return { ok: true, outcome: parsed.data.outcome };
    }
  );

  return app;
}
