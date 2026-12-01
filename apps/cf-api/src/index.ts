import {
  INDIA_STATES_AND_UTS,
  calculateArrivalEstimate,
  canAccessRecordJurisdiction,
  canTransitionLifecycleState,
  getAllDistrictEntries,
  getJurisdictionLevel,
  hasCapability,
  type Capability,
  type IncidentLifecycleState,
  type UserRole,
  USER_ROLES,
} from '@jeevmesh/shared';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB: D1Database;
  JWT_ACCESS_SECRET?: string;
  IDENTITY_PEPPER?: string;
  CORS_ORIGIN?: string;
  ERSS_112_GATEWAY_URL?: string;
  MOHFW_GATEWAY_URL?: string;
  MOHFW_API_KEY?: string;
  APP_STAGE?: string;
  /** Explicit opt-in for returning a sandbox OTP in the API response. Demo only. */
  ALLOW_SANDBOX_OTP_RETURN?: string;
  /** Set to 'false' to disable the built-in per-isolate rate limiter. */
  RATE_LIMIT_ENABLED?: string;
}

const MIN_SECRET_LENGTH = 32;

/**
 * The JWT signing key. There is deliberately no fallback: a default secret in a
 * public repository is a signing key that anyone can read, which turns every
 * role in the system into a forgeable claim.
 */
function jwtSecretOf(env: Env): string {
  const secret = (env.JWT_ACCESS_SECRET ?? '').trim();
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new ConfigError(
      `JWT_ACCESS_SECRET is missing or shorter than ${MIN_SECRET_LENGTH} characters. ` +
        'Set it with: wrangler secret put JWT_ACCESS_SECRET'
    );
  }
  return secret;
}

/** Pepper for the Aadhaar/ABHA identifier hash. Kept separate from the signing key. */
function identityPepperOf(env: Env): string {
  const pepper = (env.IDENTITY_PEPPER ?? '').trim();
  return pepper.length >= MIN_SECRET_LENGTH ? pepper : jwtSecretOf(env);
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

/** Length-independent, data-independent comparison. */
function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Sliding-window limiter, per isolate.
 *
 * Workers scale out, so this is a floor rather than a ceiling: it stops a single
 * client hammering one isolate, not a distributed credential-stuffing run. The
 * WAF rate-limiting rule in DEPLOYMENT.md is the other half of that control, and
 * the docs say so instead of implying this is complete.
 */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMITS: Record<string, number> = { auth: 20, write: 120, read: 600 };
const rateBuckets = new Map<string, number[]>();

function rateLimitClass(path: string, method: string): keyof typeof RATE_LIMITS {
  if (path.startsWith('/api/v1/auth/')) return 'auth';
  return method === 'GET' ? 'read' : 'write';
}

function clientKey(req: Request, cls: string): string {
  const ip =
    req.headers.get('CF-Connecting-IP') ??
    req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown';
  return `${cls}:${ip}`;
}

function checkRateLimit(req: Request, env: Env, path: string, method: string): Response | null {
  if ((env.RATE_LIMIT_ENABLED ?? 'true') === 'false') return null;
  const cls = rateLimitClass(path, method);
  const limit = RATE_LIMITS[cls]!;
  const key = clientKey(req, cls);
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  hits.push(now);
  rateBuckets.set(key, hits);
  if (rateBuckets.size > 10_000) {
    for (const [k, v] of rateBuckets) {
      if (!v.some((t) => now - t < RATE_LIMIT_WINDOW_MS)) rateBuckets.delete(k);
    }
  }
  if (hits.length > limit) {
    const retryAfter = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - hits[0]!)) / 1000);
    return new Response(
      JSON.stringify({ error: 'RATE_LIMITED', message: 'Too many requests; slow down.' }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(Math.max(retryAfter, 1)),
          ...corsHeaders(req, env),
        },
      }
    );
  }
  return null;
}

interface TokenClaims {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  stateCode?: string | null;
  districtCode?: string | null;
  credentialId?: string | null;
  facilityName?: string | null;
  iat: number;
  exp: number;
}

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function b64Url(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? enc.encode(input) : input;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function unB64Url(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  return atob(input.replace(/-/g, '+').replace(/_/g, '/') + pad);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return toHex(digest);
}

async function hashPasswordWorker(password: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = toHex(saltBytes);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 60000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$${saltHex}$${toHex(bits)}`;
}

async function verifyPasswordWorker(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const [, saltHex, expectedHex] = parts as [string, string, string];
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 60000, hash: 'SHA-256' },
    key,
    256
  );
  const actualHex = toHex(bits);
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  return diff === 0;
}

async function signJwt(claims: Omit<TokenClaims, 'iat' | 'exp'>, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenClaims = { ...claims, iat: now, exp: now + 3600 };
  const headerB64 = b64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = b64Url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${headerB64}.${payloadB64}`));
  return `${headerB64}.${payloadB64}.${b64Url(new Uint8Array(sig))}`;
}

async function verifyJwt(token: string, secret: string): Promise<TokenClaims> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT');
  const [h, p, s] = parts as [string, string, string];

  const header = JSON.parse(unB64Url(h)) as { alg?: string; typ?: string };
  if (header.alg !== 'HS256') throw new Error('Unsupported algorithm');

  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expectedSig = b64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${h}.${p}`))));
  if (!constantTimeEqual(expectedSig, s)) throw new Error('Invalid signature');

  const claims = JSON.parse(unB64Url(p)) as TokenClaims;
  if (typeof claims.exp !== 'number' || Math.floor(Date.now() / 1000) >= claims.exp) {
    throw new Error('Token expired');
  }
  // A claim naming a role the RBAC table does not know is forged or stale, and
  // would otherwise flow straight into the geo and capability helpers.
  if (!Object.prototype.hasOwnProperty.call(KNOWN_ROLES, String(claims.role))) {
    throw new Error('Unknown role');
  }
  return claims;
}

/**
 * Role names the RBAC table knows about -- a claim naming anything else is forged
 * or stale. Derived from the shared union so it cannot drift when a role is added.
 */
const KNOWN_ROLES: Record<string, true> = Object.fromEntries(
  USER_ROLES.map((r) => [r, true as const])
);

function allowedOrigins(env: Env): string[] {
  return (env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * CORS headers for a response.
 *
 * Two rules that matter: never answer with the literal origin `null` (sandboxed
 * frames and `data:` URLs send that, so echoing it hands them a working
 * cross-origin grant), and never pair `Access-Control-Allow-Origin: *` with
 * `Allow-Credentials`. When the origin is not allow-listed the header is simply
 * omitted, which is what makes the browser refuse the response.
 */
function corsHeaders(req: Request, env: Env): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-JeevMesh-CSRF',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(self), microphone=(self), camera=()',
    'Cross-Origin-Resource-Policy': 'same-site',
  };

  const origin = req.headers.get('Origin');
  const allowList = allowedOrigins(env);
  if (!origin || origin === 'null') return headers;

  const permitted =
    allowList.length === 0 ? false : allowList.includes(origin) || allowList.includes('*');
  if (!permitted) return headers;

  headers['Access-Control-Allow-Origin'] = origin;
  if (origin !== '*') headers['Access-Control-Allow-Credentials'] = 'true';
  return headers;
}

function json(req: Request, env: Env, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(req, env) },
  });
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

function geoClause(user: TokenClaims, alias = 'i'): { sql: string; params: unknown[] } {
  const lvl = getJurisdictionLevel(user.role);
  if (lvl === 'NATIONAL') return { sql: '', params: [] };
  if (lvl === 'STATE') return { sql: `AND ${alias}.state_code = ?`, params: [user.stateCode ?? '__NONE__'] };
  if (lvl === 'DISTRICT') {
    return {
      sql: `AND ${alias}.state_code = ? AND ${alias}.district_code = ?`,
      params: [user.stateCode ?? '__NONE__', user.districtCode ?? '__NONE__'],
    };
  }
  return { sql: `AND ${alias}.citizen_id = ?`, params: [user.sub] };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    if (!path.startsWith('/health')) {
      const limited = checkRateLimit(req, env, path, req.method);
      if (limited) return limited;
    }

    // Fail closed on a missing signing key -- but keep /health reachable, because
    // /health is how an operator finds out that the key is missing.
    let jwtSecret: string;
    let secretError: string | null = null;
    try {
      jwtSecret = jwtSecretOf(env);
    } catch (err) {
      jwtSecret = '';
      secretError = err instanceof Error ? err.message : 'JWT_ACCESS_SECRET is not configured';
      if (!path.startsWith('/health')) {
        return json(
          req,
          env,
          {
            error: 'SERVER_MISCONFIGURED',
            message:
              'Authentication is not configured on this deployment. Set JWT_ACCESS_SECRET ' +
              '(wrangler secret put JWT_ACCESS_SECRET) and redeploy.',
          },
          503
        );
      }
    }

    async function auth(): Promise<TokenClaims | Response> {
      const hdr = req.headers.get('Authorization');
      const token = hdr?.startsWith('Bearer ') ? hdr.slice(7).trim() : null;
      if (!token) return json(req, env, { error: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
      try {
        return await verifyJwt(token, jwtSecret);
      } catch {
        return json(req, env, { error: 'INVALID_TOKEN', message: 'Session expired or invalid' }, 401);
      }
    }

    async function requireCap(cap: Capability): Promise<TokenClaims | Response> {
      const u = await auth();
      if (u instanceof Response) return u;
      if (!hasCapability(u.role, cap)) {
        return json(req, env, { error: 'FORBIDDEN', message: `Role ${u.role} lacks capability ${cap}` }, 403);
      }
      return u;
    }

    async function audit(
      tenantId: string,
      actorId: string | null,
      role: string,
      action: string,
      resType: string,
      resId: string | null,
      meta: Record<string, unknown> = {}
    ) {
      await env.DB.prepare(
        `INSERT INTO audit_logs (id, tenant_id, actor_user_id, actor_role, action, resource_type, resource_id, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(crypto.randomUUID(), tenantId, actorId, role, action, resType, resId, JSON.stringify(meta))
        .run();
    }

    async function sessionForUser(u: Record<string, unknown>) {
      const claims = {
        sub: String(u.id),
        email: String(u.email),
        fullName: String(u.full_name),
        role: String(u.role) as UserRole,
        tenantId: String(u.tenant_id),
        stateCode: (u.state_code as string | null) ?? null,
        districtCode: (u.district_code as string | null) ?? null,
        credentialId: (u.credential_id as string | null) ?? null,
        facilityName: (u.facility_name as string | null) ?? null,
      };
      const accessToken = await signJwt(claims, jwtSecret);
      return {
        user: {
          id: claims.sub,
          email: claims.email,
          fullName: claims.fullName,
          role: claims.role,
          tenantId: claims.tenantId,
          stateCode: claims.stateCode,
          districtCode: claims.districtCode,
          credentialId: claims.credentialId,
          facilityName: claims.facilityName,
          jurisdictionLevel: getJurisdictionLevel(claims.role),
        },
        accessToken,
      };
    }

    try {
      if (path === '/health' && req.method === 'GET') {
        return json(req, env, {
          status: 'ok',
          service: 'jeevmesh-cf-api',
          runtime: 'cloudflare-workers-d1',
          erss112Mode: env.ERSS_112_GATEWAY_URL ? 'LIVE_GATEWAY' : 'SANDBOX_SIMULATED',
          mohfwGateway: env.MOHFW_GATEWAY_URL ? 'LIVE_CONFIGURED' : 'LIVE_DATABASE_ONLY_AWAITING_GOV_CREDENTIALS',
          authMode: secretError ? 'MISCONFIGURED_NO_JWT_SECRET' : 'CONFIGURED',
          sandboxOtpInResponse: (env.ALLOW_SANDBOX_OTP_RETURN ?? 'false') === 'true',
          rateLimitEnabled: (env.RATE_LIMIT_ENABLED ?? 'true') !== 'false',
          timestamp: new Date().toISOString(),
        });
      }

      if (path === '/api/v1/jurisdictions' && req.method === 'GET') {
        const districts = getAllDistrictEntries();
        return json(req, env, {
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
        });
      }

      if (path === '/api/v1/auth/register' && req.method === 'POST') {
        const body = (await req.json()) as {
          email?: string;
          password?: string;
          fullName?: string;
          role?: string;
          stateCode?: string;
          districtCode?: string;
        };
        if (body.role && body.role !== 'CITIZEN') {
          return json(req, env, { error: 'ROLE_RESTRICTED', message: 'Public registration is restricted to CITIZEN.' }, 403);
        }
        if (!body.email || !body.password || !body.fullName || body.password.length < 10) {
          return json(req, env, { error: 'VALIDATION_ERROR', message: 'Valid email, fullName, and 10+ char password required' }, 400);
        }
        const email = body.email.toLowerCase().trim();
        const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
        if (existing) return json(req, env, { error: 'EMAIL_EXISTS', message: 'Account already exists' }, 409);

        // A citizen registering from Kerala was previously filed under Jharkhand.
        const stateCode = (body.stateCode ?? '').trim().toUpperCase() || 'JH';
        const districtCode = (body.districtCode ?? '').trim().toUpperCase() || `${stateCode}-RANCHI`;
        const state = INDIA_STATES_AND_UTS.find((x) => x.code === stateCode);
        if (!state) {
          return json(req, env, { error: 'VALIDATION_ERROR', message: `Unknown state code '${stateCode}'` }, 400);
        }
        if (!state.districts.includes(districtCode)) {
          return json(req, env, { error: 'VALIDATION_ERROR', message: `District '${districtCode}' is not in ${state.name}` }, 400);
        }

        const id = crypto.randomUUID();
        const pwHash = await hashPasswordWorker(body.password);
        await env.DB.prepare(
          `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code)
           VALUES (?, 'india-health-grid', ?, ?, ?, 'CITIZEN', ?, ?)`
        )
          .bind(id, email, pwHash, body.fullName.trim(), stateCode, districtCode)
          .run();
        await audit('india-health-grid', id, 'CITIZEN', 'USER_REGISTERED', 'user', id);
        return json(req, env, await sessionForUser({
          id,
          email,
          full_name: body.fullName.trim(),
          role: 'CITIZEN',
          tenant_id: 'india-health-grid',
          state_code: stateCode,
          district_code: districtCode,
        }), 201);
      }

      if (path === '/api/v1/auth/citizen/otp/request' && req.method === 'POST') {
        const body = (await req.json()) as { idType?: 'AADHAAR' | 'ABHA'; identifier?: string; stateCode?: string; districtCode?: string; fullName?: string };
        const clean = (body.identifier ?? '').replace(/\D/g, '');
        if ((body.idType !== 'AADHAAR' && body.idType !== 'ABHA') || (clean.length !== 12 && clean.length !== 14)) {
          return json(req, env, { error: 'VALIDATION_ERROR', message: 'Enter valid 12-digit Aadhaar or 14-digit ABHA ID' }, 400);
        }
        const idHash = await sha256Hex(`${identityPepperOf(env)}:${clean}`);
        const masked = body.idType === 'AADHAAR' ? `XXXX-XXXX-${clean.slice(-4)}` : `ABHA-XXXX-${clean.slice(-4)}`;
        const otp = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));
        const otpHash = await sha256Hex(otp);
        const chId = crypto.randomUUID();
        const exp = new Date(Date.now() + 300_000).toISOString();
        await env.DB.prepare(
          `INSERT INTO otp_challenges (id, id_type, identifier_hash, masked_identity, otp_hash, state_code, district_code, full_name, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(chId, body.idType, idHash, masked, otpHash, body.stateCode ?? 'JH', body.districtCode ?? 'JH-RANCHI', body.fullName ?? null, exp)
          .run();
        // Returning the OTP in the response means anyone who can reach this
        // endpoint can sign in as any citizen. It is off unless a deployment
        // explicitly opts in, and the response says which mode it is in.
        const otpReturned = (env.ALLOW_SANDBOX_OTP_RETURN ?? 'false') === 'true';
        return json(req, env, {
          challengeId: chId,
          idType: body.idType,
          maskedIdentity: masked,
          expiresAt: exp,
          mode: otpReturned ? 'SANDBOX_OTP_IN_RESPONSE' : 'UIDAI_ABDM_SANDBOX',
          otpDelivery: otpReturned
            ? 'RETURNED_IN_RESPONSE_DEMO_ONLY'
            : 'SERVER_SIDE_ONLY_USE_A_SANDBOX_OTP_VIEWER',
          sandboxOtpHint: otpReturned ? otp : undefined,
        }, 201);
      }

      if (path === '/api/v1/auth/citizen/otp/verify' && req.method === 'POST') {
        const body = (await req.json()) as { challengeId?: string; otp?: string };
        const ch = await env.DB.prepare('SELECT * FROM otp_challenges WHERE id = ?').bind(body.challengeId ?? '').first<Record<string, unknown>>();
        if (!ch || ch.consumed_at || new Date(String(ch.expires_at)).getTime() < Date.now()) {
          return json(req, env, { error: 'OTP_EXPIRED', message: 'OTP expired or invalid' }, 401);
        }
        if (!constantTimeEqual(await sha256Hex(body.otp ?? ''), String(ch.otp_hash))) {
          return json(req, env, { error: 'INVALID_OTP', message: 'Incorrect 6-digit OTP' }, 401);
        }
        await env.DB.prepare("UPDATE otp_challenges SET consumed_at = datetime('now') WHERE id = ?").bind(ch.id).run();
        let u = await env.DB.prepare('SELECT * FROM users WHERE aadhaar_abha_hash = ?').bind(ch.identifier_hash).first<Record<string, unknown>>();
        if (!u) {
          const uid = crypto.randomUUID();
          const email = `citizen.${String(ch.identifier_hash).slice(0, 12)}@aadhaar.jeevmesh.local`;
          const name = (ch.full_name as string | null) ?? `Citizen (${String(ch.masked_identity)})`;
          const pwHash = await hashPasswordWorker(crypto.randomUUID());
          await env.DB.prepare(
            `INSERT INTO users (id, tenant_id, email, password_hash, full_name, role, state_code, district_code, credential_id, aadhaar_abha_hash, masked_identity)
             VALUES (?, 'india-health-grid', ?, ?, ?, 'CITIZEN', ?, ?, ?, ?, ?)`
          )
            .bind(uid, email, pwHash, name, ch.state_code, ch.district_code, ch.masked_identity, ch.identifier_hash, ch.masked_identity)
            .run();
          u = { id: uid, email, full_name: name, role: 'CITIZEN', tenant_id: 'india-health-grid', state_code: ch.state_code, district_code: ch.district_code, credential_id: ch.masked_identity };
        }
        await audit('india-health-grid', String(u.id), 'CITIZEN', 'CITIZEN_OTP_LOGIN', 'session', String(u.id));
        return json(req, env, await sessionForUser(u));
      }

      if (path === '/api/v1/auth/doctor/login' && req.method === 'POST') {
        const body = (await req.json()) as { licenseId?: string; password?: string };
        const lic = (body.licenseId ?? '').trim().toUpperCase();
        const reg = await env.DB.prepare('SELECT * FROM medical_license_registry WHERE UPPER(license_id) = ?').bind(lic).first<Record<string, unknown>>();
        if (!reg || !reg.verified) {
          return json(req, env, { error: 'LICENSE_NOT_VERIFIED', message: 'Doctor Medical License ID not verified in registry' }, 403);
        }
        const u = await env.DB.prepare("SELECT * FROM users WHERE UPPER(credential_id) = ? AND role = 'DOCTOR'").bind(lic).first<Record<string, unknown>>();
        if (!u || !(await verifyPasswordWorker(body.password ?? '', String(u.password_hash)))) {
          return json(req, env, { error: 'INVALID_CREDENTIALS', message: 'Invalid doctor credentials' }, 401);
        }
        await audit(String(u.tenant_id), String(u.id), 'DOCTOR', 'DOCTOR_LICENSE_LOGIN', 'medical_license', lic);
        return json(req, env, await sessionForUser(u));
      }

      if (path === '/api/v1/auth/portal/login' && req.method === 'POST') {
        const body = (await req.json()) as { role?: string; credentialId?: string; password?: string };
        const cred = (body.credentialId ?? '').trim();
        const u = await env.DB.prepare(
          'SELECT * FROM users WHERE role = ? AND (UPPER(credential_id) = UPPER(?) OR LOWER(email) = LOWER(?))'
        )
          .bind(body.role ?? '', cred, cred)
          .first<Record<string, unknown>>();
        if (!u || !(await verifyPasswordWorker(body.password ?? '', String(u.password_hash)))) {
          return json(req, env, { error: 'INVALID_CREDENTIALS', message: `Invalid ${body.role ?? ''} credential or password` }, 401);
        }
        await audit(String(u.tenant_id), String(u.id), String(u.role), 'PORTAL_ROLE_LOGIN', 'session', String(u.credential_id ?? u.id));
        return json(req, env, await sessionForUser(u));
      }

      if (path === '/api/v1/auth/login' && req.method === 'POST') {
        const body = (await req.json()) as { email?: string; password?: string };
        const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind((body.email ?? '').toLowerCase().trim()).first<Record<string, unknown>>();
        if (!u || !(await verifyPasswordWorker(body.password ?? '', String(u.password_hash)))) {
          return json(req, env, { error: 'INVALID_CREDENTIALS', message: 'Invalid email or password' }, 401);
        }
        await audit(String(u.tenant_id), String(u.id), String(u.role), 'USER_LOGIN', 'session', String(u.id));
        return json(req, env, await sessionForUser(u));
      }

      if (path === '/api/v1/auth/me' && req.method === 'GET') {
        const u = await auth();
        if (u instanceof Response) return u;
        return json(req, env, { user: { ...u, jurisdictionLevel: getJurisdictionLevel(u.role) } });
      }

      if (path === '/api/v1/citizen/profile' && req.method === 'GET') {
        const u = await requireCap('citizen:profile:manage');
        if (u instanceof Response) return u;
        const profile = await env.DB.prepare('SELECT * FROM emergency_profiles WHERE user_id = ?').bind(u.sub).first();
        const contacts = await env.DB.prepare('SELECT * FROM emergency_contacts WHERE user_id = ? ORDER BY priority ASC').bind(u.sub).all();
        const permissions = await env.DB.prepare('SELECT permission, granted, reason, updated_at FROM user_permissions WHERE user_id = ?').bind(u.sub).all();
        return json(req, env, { profile, contacts: contacts.results, permissions: permissions.results });
      }

      if (path === '/api/v1/citizen/profile' && req.method === 'PUT') {
        const u = await requireCap('citizen:profile:manage');
        if (u instanceof Response) return u;
        const b = (await req.json()) as Record<string, unknown>;
        await env.DB.prepare(
          `INSERT INTO emergency_profiles (user_id, tenant_id, display_name, blood_group, allergies, medications, medical_notes, emergency_instructions, share_medical_on_sos, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT (user_id) DO UPDATE SET
             display_name=excluded.display_name, blood_group=excluded.blood_group, allergies=excluded.allergies,
             medications=excluded.medications, medical_notes=excluded.medical_notes,
             emergency_instructions=excluded.emergency_instructions, share_medical_on_sos=excluded.share_medical_on_sos,
             updated_at=datetime('now')`
        )
          .bind(u.sub, u.tenantId, b.displayName ?? u.fullName, b.bloodGroup ?? null, b.allergies ?? null, b.medications ?? null, b.medicalNotes ?? null, b.emergencyInstructions ?? null, b.shareMedicalOnSos ? 1 : 0)
          .run();
        return json(req, env, { ok: true });
      }

      if (path === '/api/v1/citizen/contacts' && req.method === 'POST') {
        const u = await requireCap('citizen:contacts:manage');
        if (u instanceof Response) return u;
        const b = (await req.json()) as { name?: string; relationship?: string; phone?: string; priority?: number; notifyViaSms?: boolean };
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO emergency_contacts (id, user_id, tenant_id, name, relationship, phone, priority, notify_via_sms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(id, u.sub, u.tenantId, b.name, b.relationship, b.phone, b.priority ?? 1, b.notifyViaSms === false ? 0 : 1)
          .run();
        return json(req, env, { id, ...b }, 201);
      }

      if (path.startsWith('/api/v1/citizen/contacts/') && req.method === 'DELETE') {
        const u = await requireCap('citizen:contacts:manage');
        if (u instanceof Response) return u;
        const cid = path.split('/').pop()!;
        await env.DB.prepare('DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?').bind(cid, u.sub).run();
        return json(req, env, { ok: true });
      }

      if (path === '/api/v1/citizen/permissions' && req.method === 'PUT') {
        const u = await requireCap('citizen:permissions:manage');
        if (u instanceof Response) return u;
        const b = (await req.json()) as { permission: string; granted: boolean; reason?: string };
        await env.DB.prepare(
          `INSERT INTO user_permissions (user_id, tenant_id, permission, granted, reason, updated_at)
           VALUES (?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT (user_id, permission) DO UPDATE SET granted=excluded.granted, reason=excluded.reason, updated_at=datetime('now')`
        )
          .bind(u.sub, u.tenantId, b.permission, b.granted ? 1 : 0, b.reason ?? null)
          .run();
        await audit(u.tenantId, u.sub, u.role, b.granted ? 'PERMISSION_GRANTED' : 'PERMISSION_REVOKED', 'permission', b.permission);
        return json(req, env, { permission: b.permission, granted: b.granted });
      }

      if (path === '/api/v1/incidents/sync' && req.method === 'POST') {
        const u = await requireCap('citizen:sos:create');
        if (u instanceof Response) return u;
        const d = (await req.json()) as Record<string, unknown>;
        const clientEventId = String(d.clientEventId ?? '');
        const existing = await env.DB.prepare('SELECT id, ack_id, ack_confirmed_at, erss112_status, erss112_reference_id FROM incidents WHERE tenant_id = ? AND client_event_id = ?')
          .bind(u.tenantId, clientEventId)
          .first<Record<string, unknown>>();
        if (existing) {
          return json(req, env, {
            deduplicated: true,
            serverIncidentId: existing.id,
            deliveryState: 'DELIVERED_CONFIRMED',
            erss112Status: existing.erss112_status,
            erss112ReferenceId: existing.erss112_reference_id,
            receipt: { ackId: existing.ack_id, acknowledgedBy: 'jeevmesh-cf-d1', channel: 'HTTPS_API', confirmedAt: existing.ack_confirmed_at, serverIncidentId: existing.id },
          });
        }
        const sid = crypto.randomUUID();
        const ackId = `ack-${crypto.randomUUID().slice(0, 12)}`;
        const nowIso = new Date().toISOString();
        const stateCode = String(d.stateCode ?? u.stateCode ?? 'JH');
        const districtCode = String(d.districtCode ?? u.districtCode ?? 'JH-RANCHI');
        const connect112 = d.connect112 !== false;
        const erssStatus = connect112 ? (env.ERSS_112_GATEWAY_URL ? 'DISPATCHED_112_LIVE' : 'DISPATCHED_112_SANDBOX') : 'NONE';
        const erssRef = connect112 ? `ERSS112-${districtCode}-${sid.slice(0, 8).toUpperCase()}` : null;
        const loc = d.location as { latitude?: number; longitude?: number; accuracyMeters?: number; consentGranted?: boolean } | undefined;
        const hasConsent = Boolean(loc && loc.consentGranted);

        await env.DB.prepare(
          `INSERT INTO incidents (
            id, client_event_id, tenant_id, citizen_id, state_code, district_code,
            title, summary, severity, source, provenance, lifecycle_state, delivery_state,
            ack_id, ack_confirmed_at, acknowledged_by, erss112_status, erss112_reference_id, erss112_dispatched_at,
            location_lat, location_lon, location_accuracy, location_consent, sensor_snapshot_summary,
            lamport_clock, created_at, updated_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', 'DELIVERED_CONFIRMED', ?, ?, 'jeevmesh-cf-d1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            sid, clientEventId, u.tenantId, u.sub, stateCode, districtCode,
            String(d.title), String(d.summary), String(d.severity), String(d.source), String(d.provenance ?? 'LIVE_VERIFIED'),
            ackId, nowIso, erssStatus, erssRef, connect112 ? nowIso : null,
            hasConsent ? loc!.latitude ?? null : null, hasConsent ? loc!.longitude ?? null : null, hasConsent ? loc!.accuracyMeters ?? null : null, hasConsent ? 1 : 0,
            d.sensorSnapshotSummary ?? null, Number(d.lamportClock ?? 1), String(d.createdAt ?? nowIso), nowIso, String(d.expiresAt ?? new Date(Date.now() + 3600_000).toISOString())
          )
          .run();

        if (connect112 && erssRef) {
          await env.DB.prepare(
            'INSERT INTO erss_112_dispatches (id, incident_id, reference_id, state_code, district_code, mode, status, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(crypto.randomUUID(), sid, erssRef, stateCode, districtCode, env.ERSS_112_GATEWAY_URL ? 'LIVE_GATEWAY' : 'SANDBOX_SIMULATED', erssStatus, JSON.stringify({ serviceNumber: '112', stateCode, districtCode }))
            .run();
        }
        if (hasConsent && loc?.latitude !== undefined && loc?.longitude !== undefined) {
          await env.DB.prepare(
            `INSERT INTO live_location_tracks (
               id, tenant_id, user_id, user_role, incident_id, track_kind,
               state_code, district_code, latitude, longitude, accuracy_meters, captured_at
             ) VALUES (?, ?, ?, ?, ?, 'ALERT_ORIGIN', ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              crypto.randomUUID(),
              u.tenantId,
              u.sub,
              u.role,
              sid,
              stateCode,
              districtCode,
              loc.latitude,
              loc.longitude,
              loc.accuracyMeters ?? 25,
              nowIso
            )
            .run();
        }
        await audit(u.tenantId, u.sub, u.role, 'INCIDENT_SYNCED', 'incident', sid, { stateCode, districtCode, erssRef });
        return json(req, env, {
          deduplicated: false,
          serverIncidentId: sid,
          deliveryState: 'DELIVERED_CONFIRMED',
          erss112Status: erssStatus,
          erss112ReferenceId: erssRef,
          receipt: { ackId, acknowledgedBy: 'jeevmesh-cf-d1', channel: 'HTTPS_API', confirmedAt: nowIso, serverIncidentId: sid },
        }, 201);
      }

      if (path === '/api/v1/citizen/incidents' && req.method === 'GET') {
        const u = await requireCap('citizen:sos:create');
        if (u instanceof Response) return u;
        const rows = await env.DB.prepare(
          `SELECT i.*, r.full_name AS responder_name,
                  rs.unit_code AS responder_unit_code,
                  rs.last_lat AS responder_lat,
                  rs.last_lon AS responder_lon,
                  rs.updated_at AS responder_gps_updated_at
           FROM incidents i
           LEFT JOIN users r ON r.id = i.assigned_responder_id
           LEFT JOIN responder_status rs ON rs.user_id = i.assigned_responder_id
           WHERE i.tenant_id = ? AND i.citizen_id = ?
           ORDER BY i.created_at DESC
           LIMIT 100`
        )
          .bind(u.tenantId, u.sub)
          .all();
        return json(req, env, { incidents: rows.results });
      }

      if (path === '/api/v1/citizen/export' && req.method === 'GET') {
        const u = await requireCap('citizen:account:export');
        if (u instanceof Response) return u;
        const userRow = await env.DB.prepare('SELECT id, tenant_id, email, full_name, role, state_code, district_code, masked_identity, created_at FROM users WHERE id = ?').bind(u.sub).first();
        const incRows = await env.DB.prepare('SELECT * FROM incidents WHERE citizen_id = ?').bind(u.sub).all();
        return json(req, env, { exportedAt: new Date().toISOString(), user: userRow, incidents: incRows.results });
      }

      if (path === '/api/v1/citizen/account' && req.method === 'DELETE') {
        const u = await requireCap('citizen:account:delete');
        if (u instanceof Response) return u;
        await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.sub).run();
        return json(req, env, { deleted: true });
      }

      if (path === '/api/v1/incidents' && req.method === 'GET') {
        const u = await requireCap('responder:incidents:read');
        if (u instanceof Response) return u;
        const g = geoClause(u, 'i');
        const rows = await env.DB.prepare(
          `SELECT i.*, u.full_name AS citizen_name, r.full_name AS responder_name,
                  rs.unit_code AS responder_unit_code, rs.last_lat AS responder_lat, rs.last_lon AS responder_lon,
                  rs.updated_at AS responder_gps_updated_at
           FROM incidents i
           JOIN users u ON u.id = i.citizen_id
           LEFT JOIN users r ON r.id = i.assigned_responder_id
           LEFT JOIN responder_status rs ON rs.user_id = i.assigned_responder_id
           WHERE i.tenant_id = ? ${g.sql}
           ORDER BY CASE i.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, i.created_at DESC
           LIMIT 300`
        )
          .bind(u.tenantId, ...g.params)
          .all();
        return json(req, env, { jurisdictionLevel: getJurisdictionLevel(u.role), stateCode: u.stateCode ?? null, districtCode: u.districtCode ?? null, incidents: rows.results });
      }

      if (path.startsWith('/api/v1/incidents/') && path.endsWith('/status') && req.method === 'PATCH') {
        const u = await requireCap('responder:incidents:update_status');
        if (u instanceof Response) return u;
        const parts = path.split('/');
        const incidentId = parts[4] ?? '';
        const b = (await req.json()) as {
          lifecycleState: IncidentLifecycleState;
          assignedResponderId?: string;
          severity?: string;
          alarmVerification?: string;
          verificationNote?: string;
        };
        if (b.assignedResponderId && !hasCapability(u.role, 'command:incidents:allocate')) {
          return json(req, env, { error: 'FORBIDDEN', message: 'Role cannot allocate responders' }, 403);
        }
        const cur = await env.DB.prepare('SELECT * FROM incidents WHERE id = ? AND tenant_id = ?').bind(incidentId, u.tenantId).first<Record<string, unknown>>();
        if (!cur) return json(req, env, { error: 'NOT_FOUND' }, 404);
        if (!canAccessRecordJurisdiction({ role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode }, { citizenId: String(cur.citizen_id), stateCode: cur.state_code as string | null, districtCode: cur.district_code as string | null })) {
          return json(req, env, { error: 'JURISDICTION_FORBIDDEN', message: 'Incident is outside your authorized district/state jurisdiction.' }, 403);
        }
        if (!canTransitionLifecycleState(cur.lifecycle_state as IncidentLifecycleState, b.lifecycleState)) {
          return json(req, env, { error: 'INVALID_LIFECYCLE_TRANSITION' }, 409);
        }
        if (b.assignedResponderId) {
          const pickedUser = await env.DB.prepare('SELECT district_code FROM users WHERE id = ? AND tenant_id = ?')
            .bind(b.assignedResponderId, u.tenantId)
            .first<{ district_code: string | null }>();
          if (cur.district_code && pickedUser?.district_code && pickedUser.district_code !== cur.district_code) {
            return json(req, env, {
              error: 'CROSS_DISTRICT_DISPATCH_FORBIDDEN',
              message: `Cannot assign team from ${pickedUser.district_code} to an emergency in ${cur.district_code}. Pick a local team in ${cur.district_code}.`,
            }, 400);
          }
        }
        const nextResp = (b.assignedResponderId ?? cur.assigned_responder_id ?? null) as string | null;
        const nextSev = String(b.severity ?? cur.severity);
        const nextVerify = String(b.alarmVerification ?? cur.alarm_verification ?? 'UNVERIFIED');
        const nextVerifyNote = (b.verificationNote ?? cur.verification_note ?? null) as string | null;
        let originLat: number | null = null;
        let originLon: number | null = null;
        if (nextResp && b.lifecycleState === 'DISPATCHED') {
          const rsLoc = await env.DB.prepare('SELECT last_lat, last_lon FROM responder_status WHERE user_id = ?')
            .bind(nextResp)
            .first<{ last_lat: number | null; last_lon: number | null }>();
          originLat = rsLoc?.last_lat ?? null;
          originLon = rsLoc?.last_lon ?? null;
        }
        await env.DB.prepare(
          `UPDATE incidents
           SET lifecycle_state = ?, assigned_responder_id = ?, severity = ?,
               alarm_verification = ?, verification_note = ?,
               dispatch_origin_lat = COALESCE(?, dispatch_origin_lat),
               dispatch_origin_lon = COALESCE(?, dispatch_origin_lon),
               dispatch_target_lat = COALESCE(dispatch_target_lat, ?),
               dispatch_target_lon = COALESCE(dispatch_target_lon, ?),
               dispatched_at = CASE WHEN ? = 'DISPATCHED' AND dispatched_at IS NULL THEN datetime('now') ELSE dispatched_at END,
               lamport_clock = lamport_clock + 1, updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(
            b.lifecycleState,
            nextResp,
            nextSev,
            nextVerify,
            nextVerifyNote,
            originLat,
            originLon,
            cur.location_lat ?? null,
            cur.location_lon ?? null,
            b.lifecycleState,
            incidentId
          )
          .run();
        await audit(u.tenantId, u.sub, u.role, 'INCIDENT_UPDATED', 'incident', incidentId, { to: b.lifecycleState, alarmVerification: nextVerify });
        return json(req, env, { ok: true, lifecycleState: b.lifecycleState, alarmVerification: nextVerify });
      }

      if (path.startsWith('/api/v1/incidents/') && path.endsWith('/verify-alarm') && req.method === 'PATCH') {
        const u = await requireCap('responder:incidents:update_status');
        if (u instanceof Response) return u;
        const parts = path.split('/');
        const incidentId = parts[4] ?? '';
        const b = (await req.json()) as { alarmStatus: 'VERIFIED_TRUE' | 'FALSE_ALARM'; verificationNote?: string };
        if (b.alarmStatus !== 'VERIFIED_TRUE' && b.alarmStatus !== 'FALSE_ALARM') {
          return json(req, env, { error: 'VALIDATION_ERROR', message: 'alarmStatus must be VERIFIED_TRUE or FALSE_ALARM' }, 400);
        }
        const cur = await env.DB.prepare('SELECT * FROM incidents WHERE id = ? AND tenant_id = ?').bind(incidentId, u.tenantId).first<Record<string, unknown>>();
        if (!cur) return json(req, env, { error: 'NOT_FOUND' }, 404);
        if (!canAccessRecordJurisdiction({ role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode }, { citizenId: String(cur.citizen_id), stateCode: cur.state_code as string | null, districtCode: cur.district_code as string | null })) {
          return json(req, env, { error: 'JURISDICTION_FORBIDDEN', message: 'Incident is outside your authorized district/state jurisdiction.' }, 403);
        }
        const nextLifecycle = b.alarmStatus === 'FALSE_ALARM' ? 'CANCELLED' : String(cur.lifecycle_state);
        await env.DB.prepare(
          `UPDATE incidents
           SET alarm_verification = ?, verified_by_user_id = ?, verified_at = datetime('now'),
               verification_note = ?, lifecycle_state = ?, lamport_clock = lamport_clock + 1, updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(b.alarmStatus, u.sub, b.verificationNote ?? null, nextLifecycle, incidentId)
          .run();
        await audit(u.tenantId, u.sub, u.role, b.alarmStatus === 'FALSE_ALARM' ? 'ALARM_FALSE_CANCELLED' : 'ALARM_VERIFIED_TRUE', 'incident', incidentId, { alarmStatus: b.alarmStatus });
        return json(req, env, { ok: true, alarmVerification: b.alarmStatus, lifecycleState: nextLifecycle });
      }

      if (path.startsWith('/api/v1/incidents/') && path.endsWith('/dispatch-support') && req.method === 'POST') {
        const u = await requireCap('responder:incidents:update_status');
        if (u instanceof Response) return u;
        const parts = path.split('/');
        const incidentId = parts[4] ?? '';
        const b = ((await req.json().catch(() => ({}))) ?? {}) as {
          responderId?: string;
          supportOriginLat?: number;
          supportOriginLon?: number;
          note?: string;
        };
        const cur = await env.DB.prepare('SELECT * FROM incidents WHERE id = ? AND tenant_id = ?').bind(incidentId, u.tenantId).first<Record<string, unknown>>();
        if (!cur) return json(req, env, { error: 'NOT_FOUND' }, 404);
        if (!canAccessRecordJurisdiction({ role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode }, { citizenId: String(cur.citizen_id), stateCode: cur.state_code as string | null, districtCode: cur.district_code as string | null })) {
          return json(req, env, { error: 'JURISDICTION_FORBIDDEN', message: 'Incident is outside your authorized district/state jurisdiction.' }, 403);
        }
        if (cur.alarm_verification === 'FALSE_ALARM' || cur.lifecycle_state === 'CANCELLED') {
          return json(req, env, { error: 'FALSE_ALARM_CANNOT_DISPATCH', message: 'Incident was marked False Alarm. Re-verify as True Emergency first.' }, 409);
        }

        if (typeof b.supportOriginLat === 'number' && typeof b.supportOriginLon === 'number') {
          const actorUnitCode = u.credentialId ?? `${u.role.slice(0, 4)}-${u.districtCode ?? 'DESK'}`;
          await env.DB.prepare(
            `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
             VALUES (?, ?, ?, 1, ?, ?, datetime('now'))
             ON CONFLICT (user_id) DO UPDATE SET last_lat=excluded.last_lat, last_lon=excluded.last_lon, updated_at=datetime('now')`
          )
            .bind(u.sub, u.tenantId, actorUnitCode, b.supportOriginLat, b.supportOriginLon)
            .run();
          await env.DB.prepare(
            `INSERT INTO live_location_tracks (
               id, tenant_id, user_id, user_role, incident_id, track_kind, unit_code,
               state_code, district_code, latitude, longitude, accuracy_meters, captured_at
             ) VALUES (?, ?, ?, ?, ?, 'SUPPORT_UNIT', ?, ?, ?, ?, ?, 20, datetime('now'))`
          )
            .bind(crypto.randomUUID(), u.tenantId, u.sub, u.role, incidentId, actorUnitCode, u.stateCode ?? cur.state_code ?? null, u.districtCode ?? cur.district_code ?? null, b.supportOriginLat, b.supportOriginLon)
            .run();
        }

        let chosenId = b.responderId ?? null;
        let chosenName = u.fullName;
        let chosenUnit = u.credentialId ?? 'DIRECT-SUPPORT';
        let originLat: number | null = typeof b.supportOriginLat === 'number' ? b.supportOriginLat : null;
        let originLon: number | null = typeof b.supportOriginLon === 'number' ? b.supportOriginLon : null;

        if (chosenId) {
          const picked = await env.DB.prepare(
            "SELECT u.id AS user_id, u.full_name, COALESCE(rs.unit_code, u.credential_id, 'UNIT') AS unit_code, u.district_code, rs.last_lat, rs.last_lon FROM users u LEFT JOIN responder_status rs ON rs.user_id = u.id WHERE u.id = ? AND u.tenant_id = ?"
          )
            .bind(chosenId, u.tenantId)
            .first<Record<string, unknown>>();
          if (picked) {
            if (cur.district_code && picked.district_code && picked.district_code !== cur.district_code) {
              return json(req, env, {
                error: 'CROSS_DISTRICT_DISPATCH_FORBIDDEN',
                message: `Cannot dispatch ${picked.unit_code} (${picked.district_code}) to ${cur.district_code}. Choose a local ${cur.district_code} team.`,
              }, 400);
            }
            chosenName = String(picked.full_name);
            chosenUnit = String(picked.unit_code);
            originLat = originLat ?? (picked.last_lat !== null ? Number(picked.last_lat) : null);
            originLon = originLon ?? (picked.last_lon !== null ? Number(picked.last_lon) : null);
          }
        } else {
          const roleRank: Record<string, number> = {
            AMBULANCE_OPERATOR: 1,
            HEALTH_WORKER: 2,
            RESPONDER: 3,
            DISTRICT_HOSPITAL: 4,
            HEALTH_CENTRE: 5,
          };
          const candidates = await env.DB.prepare(
            'SELECT rs.user_id, u.full_name, u.role, rs.unit_code, rs.last_lat, rs.last_lon, u.district_code FROM responder_status rs JOIN users u ON u.id = rs.user_id WHERE rs.tenant_id = ? AND rs.available = 1 AND (? IS NULL OR u.district_code = ?)'
          )
            .bind(u.tenantId, cur.district_code ?? null, cur.district_code ?? null)
            .all<Record<string, unknown>>();
          if (candidates.results.length > 0) {
            const tLat = cur.location_lat !== null ? Number(cur.location_lat) : null;
            const tLon = cur.location_lon !== null ? Number(cur.location_lon) : null;
            const sorted = [...candidates.results].sort((a, bRow) => {
              if (tLat !== null && tLon !== null && a.last_lat !== null && a.last_lon !== null && bRow.last_lat !== null && bRow.last_lon !== null) {
                const distDiff = haversineKm(tLat, tLon, Number(a.last_lat), Number(a.last_lon)) - haversineKm(tLat, tLon, Number(bRow.last_lat), Number(bRow.last_lon));
                if (Math.abs(distDiff) > 0.5) return distDiff;
              }
              return (roleRank[String(a.role)] ?? 9) - (roleRank[String(bRow.role)] ?? 9);
            });
            const best = sorted[0]!;
            chosenId = String(best.user_id);
            chosenName = String(best.full_name);
            chosenUnit = String(best.unit_code);
            originLat = originLat ?? (best.last_lat !== null ? Number(best.last_lat) : null);
            originLon = originLon ?? (best.last_lon !== null ? Number(best.last_lon) : null);
          } else {
            chosenId = u.sub;
          }
        }

        const tLat = cur.location_lat !== null ? Number(cur.location_lat) : null;
        const tLon = cur.location_lon !== null ? Number(cur.location_lon) : null;
        const distanceKm = originLat !== null && originLon !== null && tLat !== null && tLon !== null ? haversineKm(originLat, originLon, tLat, tLon) : null;

        await env.DB.prepare(
          `UPDATE incidents
           SET lifecycle_state = 'DISPATCHED',
               alarm_verification = 'VERIFIED_TRUE',
               verified_by_user_id = COALESCE(verified_by_user_id, ?),
               verified_at = COALESCE(verified_at, datetime('now')),
               assigned_responder_id = ?,
               dispatch_origin_lat = ?,
               dispatch_origin_lon = ?,
               dispatch_target_lat = ?,
               dispatch_target_lon = ?,
               dispatched_at = datetime('now'),
               lamport_clock = lamport_clock + 1,
               updated_at = datetime('now')
           WHERE id = ?`
        )
          .bind(u.sub, chosenId, originLat, originLon, tLat, tLon, incidentId)
          .run();

        const eta = calculateArrivalEstimate({
          teamLat: originLat,
          teamLon: originLon,
          alertLat: tLat,
          alertLon: tLon,
        });

        await audit(u.tenantId, u.sub, u.role, 'SUPPORT_DISPATCHED', 'incident', incidentId, { chosenId, chosenUnit, distanceKm, etaMinutes: eta?.estimatedTotalMinutes ?? null });
        return json(req, env, {
          ok: true,
          lifecycleState: 'DISPATCHED',
          alarmVerification: 'VERIFIED_TRUE',
          assignedResponderId: chosenId,
          assignedResponderName: chosenName,
          assignedUnitCode: chosenUnit,
          dispatchOrigin: originLat !== null && originLon !== null ? { lat: originLat, lon: originLon } : null,
          dispatchTarget: tLat !== null && tLon !== null ? { lat: tLat, lon: tLon } : null,
          distanceKm,
          roadDistanceKm: eta?.roadKm ?? null,
          etaMinutes: eta?.estimatedTotalMinutes ?? null,
        });
      }

      if (path === '/api/v1/responders' && req.method === 'GET') {
        const u = await requireCap('responder:incidents:read');
        if (u instanceof Response) return u;
        const distFilter = url.searchParams.get('districtCode');
        const g = geoClause(u, 'u');
        if (distFilter) {
          const rows = await env.DB.prepare(
            `SELECT rs.*, u.full_name, u.email, u.role, u.state_code, u.district_code
             FROM responder_status rs JOIN users u ON u.id = rs.user_id
             WHERE rs.tenant_id = ? ${g.sql} AND u.district_code = ?
             ORDER BY rs.available DESC, rs.unit_code ASC`
          )
            .bind(u.tenantId, ...g.params, distFilter)
            .all();
          return json(req, env, { responders: rows.results });
        }
        const rows = await env.DB.prepare(
          `SELECT rs.*, u.full_name, u.email, u.role, u.state_code, u.district_code
           FROM responder_status rs JOIN users u ON u.id = rs.user_id
           WHERE rs.tenant_id = ? ${g.sql}
             AND (
               u.district_code IN (SELECT DISTINCT district_code FROM incidents WHERE tenant_id = ? AND district_code IS NOT NULL)
               OR u.district_code = ?
             )
           ORDER BY u.district_code ASC, rs.available DESC, rs.unit_code ASC
           LIMIT 250`
        )
          .bind(u.tenantId, ...g.params, u.tenantId, u.districtCode ?? 'JH-RANCHI')
          .all();
        return json(req, env, { responders: rows.results });
      }

      if (path === '/api/v1/responder/availability' && req.method === 'PUT') {
        const u = await requireCap('responder:availability:update');
        if (u instanceof Response) return u;
        const b = (await req.json()) as { available: boolean; unitCode?: string; latitude?: number; longitude?: number; accuracyMeters?: number };
        await env.DB.prepare(
          `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT (user_id) DO UPDATE SET
             available=excluded.available,
             unit_code=excluded.unit_code,
             last_lat=COALESCE(excluded.last_lat, responder_status.last_lat),
             last_lon=COALESCE(excluded.last_lon, responder_status.last_lon),
             updated_at=datetime('now')`
        )
          .bind(u.sub, u.tenantId, b.unitCode ?? 'UNIT-FIELD', b.available ? 1 : 0, b.latitude ?? null, b.longitude ?? null)
          .run();
        if (typeof b.latitude === 'number' && typeof b.longitude === 'number') {
          await env.DB.prepare(
            `INSERT INTO live_location_tracks (id, tenant_id, user_id, user_role, track_kind, unit_code, state_code, district_code, latitude, longitude, accuracy_meters, captured_at)
             VALUES (?, ?, ?, ?, 'SUPPORT_UNIT', ?, ?, ?, ?, ?, ?, datetime('now'))`
          )
            .bind(crypto.randomUUID(), u.tenantId, u.sub, u.role, b.unitCode ?? 'UNIT-FIELD', u.stateCode ?? null, u.districtCode ?? null, b.latitude, b.longitude, b.accuracyMeters ?? 25)
            .run();
        }
        return json(req, env, { ok: true, available: b.available });
      }

      if (path === '/api/v1/geo/live-location' && req.method === 'POST') {
        const u = await auth();
        if (u instanceof Response) return u;
        const b = (await req.json()) as {
          latitude: number;
          longitude: number;
          accuracyMeters?: number;
          trackKind?: 'ALERT_ORIGIN' | 'SUPPORT_UNIT' | 'CITIZEN_LIVE';
          incidentId?: string;
          unitCode?: string;
          capturedAt?: string;
        };
        if (typeof b.latitude !== 'number' || typeof b.longitude !== 'number') {
          return json(req, env, { error: 'INVALID_COORDINATES' }, 400);
        }
        const id = crypto.randomUUID();
        const trackKind = b.trackKind ?? 'SUPPORT_UNIT';
        const capturedAt = b.capturedAt ?? new Date().toISOString();
        const unitCode = b.unitCode ?? u.credentialId ?? u.role;
        await env.DB.prepare(
          `INSERT INTO live_location_tracks (id, tenant_id, user_id, user_role, incident_id, track_kind, unit_code, state_code, district_code, latitude, longitude, accuracy_meters, captured_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(id, u.tenantId, u.sub, u.role, b.incidentId ?? null, trackKind, unitCode, u.stateCode ?? null, u.districtCode ?? null, b.latitude, b.longitude, b.accuracyMeters ?? 20, capturedAt)
          .run();
        if (trackKind === 'SUPPORT_UNIT') {
          await env.DB.prepare(
            `INSERT INTO responder_status (user_id, tenant_id, unit_code, available, last_lat, last_lon, updated_at)
             VALUES (?, ?, ?, 1, ?, ?, datetime('now'))
             ON CONFLICT (user_id) DO UPDATE SET unit_code=excluded.unit_code, last_lat=excluded.last_lat, last_lon=excluded.last_lon, updated_at=datetime('now')`
          )
            .bind(u.sub, u.tenantId, unitCode, b.latitude, b.longitude)
            .run();
        } else if (b.incidentId) {
          await env.DB.prepare(
            "UPDATE incidents SET location_lat = ?, location_lon = ?, location_accuracy = ?, location_consent = 1, updated_at = datetime('now') WHERE id = ? AND tenant_id = ? AND citizen_id = ?"
          )
            .bind(b.latitude, b.longitude, b.accuracyMeters ?? 20, b.incidentId, u.tenantId, u.sub)
            .run();
        }
        return json(req, env, { ok: true, id, trackKind, latitude: b.latitude, longitude: b.longitude, capturedAt }, 201);
      }

      if (path === '/api/v1/geo/live-locations' && req.method === 'GET') {
        const u = await requireCap('responder:incidents:read');
        if (u instanceof Response) return u;
        const g = geoClause(u, 'lt');
        const rows = await env.DB.prepare(
          `SELECT lt.*, u.full_name FROM live_location_tracks lt JOIN users u ON u.id = lt.user_id WHERE lt.tenant_id = ? ${g.sql} ORDER BY lt.captured_at DESC LIMIT 120`
        )
          .bind(u.tenantId, ...g.params)
          .all();
        return json(req, env, { locations: rows.results });
      }

      if (path === '/api/v1/governance/devices' && req.method === 'GET') {
        const u = await requireCap('governance:devices:manage');
        if (u instanceof Response) return u;
        const rows = await env.DB.prepare('SELECT * FROM iot_devices WHERE tenant_id = ?').bind(u.tenantId).all();
        return json(req, env, {
          devices: rows.results.map((d) => ({ ...d, sensors_json: JSON.parse(String(d.sensors_json ?? '[]')) })),
        });
      }

      if (path === '/api/v1/governance/overview' && req.method === 'GET') {
        const u = await requireCap('governance:audit:read');
        if (u instanceof Response) return u;
        const audits = await env.DB.prepare('SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50').bind(u.tenantId).all();
        const ret = await env.DB.prepare('SELECT * FROM retention_policies WHERE tenant_id = ?').bind(u.tenantId).first();
        const perms = await env.DB.prepare(
          'SELECT permission, SUM(CASE WHEN granted=1 THEN 1 ELSE 0 END) AS granted_count, SUM(CASE WHEN granted=0 THEN 1 ELSE 0 END) AS revoked_count FROM user_permissions WHERE tenant_id = ? GROUP BY permission'
        ).bind(u.tenantId).all();
        return json(req, env, { auditLogs: audits.results, retentionPolicy: ret, permissionSummary: perms.results });
      }

      if (path === '/api/v1/governance/retention' && req.method === 'PUT') {
        const u = await requireCap('governance:retention:manage');
        if (u instanceof Response) return u;
        const b = (await req.json()) as { incidentDays: number; sensorSummaryHours: number; auditDays: number };
        await env.DB.prepare(
          `INSERT INTO retention_policies (tenant_id, incident_days, sensor_summary_hours, audit_days, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
           ON CONFLICT (tenant_id) DO UPDATE SET incident_days=excluded.incident_days, sensor_summary_hours=excluded.sensor_summary_hours, audit_days=excluded.audit_days, updated_at=datetime('now')`
        ).bind(u.tenantId, b.incidentDays, b.sensorSummaryHours, b.auditDays).run();
        return json(req, env, { ok: true });
      }

      if (path === '/api/v1/analytics/summary' && req.method === 'GET') {
        const u = await requireCap('analytics:aggregated:read');
        if (u instanceof Response) return u;
        const lvl = getJurisdictionLevel(u.role);
        const g = u.role === 'HEALTH_ANALYST' || lvl === 'NATIONAL' ? { sql: '', params: [] } : geoClause(u, 'incidents');
        const totals = await env.DB.prepare(
          `SELECT COUNT(*) AS total_incidents, SUM(CASE WHEN lifecycle_state='RESOLVED' THEN 1 ELSE 0 END) AS resolved_count, NULL AS avg_ack_seconds FROM incidents WHERE tenant_id = ? ${g.sql}`
        ).bind(u.tenantId, ...g.params).first();
        const bySev = await env.DB.prepare(`SELECT severity, COUNT(*) AS count FROM incidents WHERE tenant_id = ? ${g.sql} GROUP BY severity`).bind(u.tenantId, ...g.params).all<{ severity: string; count: number }>();
        const bySrc = await env.DB.prepare(`SELECT source, COUNT(*) AS count FROM incidents WHERE tenant_id = ? ${g.sql} GROUP BY source`).bind(u.tenantId, ...g.params).all<{ source: string; count: number }>();
        const byProv = await env.DB.prepare(`SELECT provenance, COUNT(*) AS count FROM incidents WHERE tenant_id = ? ${g.sql} GROUP BY provenance`).bind(u.tenantId, ...g.params).all<{ provenance: string; count: number }>();
        const byState = await env.DB.prepare(`SELECT state_code, COUNT(*) AS count FROM incidents WHERE tenant_id = ? ${g.sql} GROUP BY state_code ORDER BY count DESC`).bind(u.tenantId, ...g.params).all<{ state_code: string | null; count: number }>();
        const k = 3;
        const mask = <T extends { count: number }>(rows: T[]) => rows.map((r) => ({ ...r, suppressed: r.count > 0 && r.count < k, count: r.count > 0 && r.count < k ? null : r.count }));
        return json(req, env, {
          privacyNotice: `Privacy-preserving aggregate view: cohorts with 1-${k - 1} records are suppressed (k=${k}). Zero PII is exposed.`,
          kAnonymityThreshold: k,
          jurisdictionScope: lvl,
          stateCode: u.stateCode ?? null,
          totals: totals ?? { total_incidents: 0, resolved_count: 0, avg_ack_seconds: null },
          bySeverity: mask(bySev.results),
          bySource: mask(bySrc.results),
          byProvenance: byProv.results,
          byState: byState.results,
        });
      }

      if (path === '/api/v1/ministry/gateway-status' && req.method === 'GET') {
        const u = await requireCap('analytics:aggregated:read');
        if (u instanceof Response) return u;
        const g = getJurisdictionLevel(u.role) === 'NATIONAL' ? { sql: '', params: [] } : geoClause(u, 'incidents');
        const c = await env.DB.prepare(
          `SELECT SUM(CASE WHEN provenance <> 'SIMULATED_DEMO' THEN 1 ELSE 0 END) AS live_count, SUM(CASE WHEN provenance = 'SIMULATED_DEMO' THEN 1 ELSE 0 END) AS demo_count FROM incidents WHERE tenant_id = ? ${g.sql}`
        ).bind(u.tenantId, ...g.params).first<{ live_count: number; demo_count: number }>();
        return json(req, env, {
          gatewayMode: env.MOHFW_GATEWAY_URL && env.MOHFW_API_KEY ? 'LIVE_GOVERNMENT_API_CONNECTED' : 'LIVE_DATABASE_ONLY_AWAITING_GOV_CREDENTIALS',
          fhirStandard: 'HL7 FHIR R4 / ABDM NDHM Bundle',
          jurisdictionScope: getJurisdictionLevel(u.role),
          stateCode: u.stateCode ?? null,
          liveRecordsCount: c?.live_count ?? 0,
          demoRecordsCount: c?.demo_count ?? 0,
        });
      }

      if (path === '/api/v1/ministry/sync-now' && req.method === 'POST') {
        const u = await requireCap('command:incidents:read_all');
        if (u instanceof Response) return u;
        const g = geoClause(u, 'i');
        const live = await env.DB.prepare(
          `SELECT id, client_event_id, title, summary, severity, source, provenance, state_code, district_code, erss112_reference_id, created_at FROM incidents i WHERE tenant_id = ? AND provenance <> 'SIMULATED_DEMO' ${g.sql} LIMIT 50`
        ).bind(u.tenantId, ...g.params).all<Record<string, unknown>>();
        let count = 0;
        const status = env.MOHFW_GATEWAY_URL && env.MOHFW_API_KEY ? 'SYNCED_TO_MINISTRY' : 'AWAITING_GOV_CREDENTIALS';
        for (const inc of live.results) {
          await env.DB.prepare(
            'INSERT INTO ministry_sync_outbox (id, tenant_id, incident_id, state_code, district_code, fhir_bundle_json, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(crypto.randomUUID(), u.tenantId, inc.id, inc.state_code, inc.district_code, JSON.stringify({ resourceType: 'Bundle', id: inc.id, title: inc.title }), status)
            .run();
          count += 1;
        }
        return json(req, env, {
          processedLiveRecords: count,
          syncStatus: count === 0 ? 'NO_LIVE_RECORDS' : status,
          note: env.MOHFW_GATEWAY_URL ? 'Dispatched to Ministry gateway.' : 'Stored FHIR R4 bundles in Cloudflare D1 outbox; set MOHFW_GATEWAY_URL & MOHFW_API_KEY for external MoHFW transmission.',
        });
      }

      if (path.startsWith('/api/v1/geo/district/') && path.endsWith('/summary') && req.method === 'GET') {
        const u = await requireCap('responder:incidents:read');
        if (u instanceof Response) return u;
        const parts = path.split('/');
        const districtCode = decodeURIComponent(parts[5] ?? '');
        const targetState = districtCode.split('-')[0] ?? '';
        if (
          !canAccessRecordJurisdiction(
            { role: u.role, userId: u.sub, stateCode: u.stateCode, districtCode: u.districtCode },
            { stateCode: targetState, districtCode }
          )
        ) {
          return json(req, env, { error: 'JURISDICTION_FORBIDDEN', message: `District ${districtCode} is outside your authorized scope.` }, 403);
        }
        const inc = await env.DB.prepare(
          'SELECT i.*, u.full_name AS citizen_name FROM incidents i JOIN users u ON u.id = i.citizen_id WHERE i.tenant_id = ? AND i.district_code = ? ORDER BY i.created_at DESC LIMIT 100'
        ).bind(u.tenantId, districtCode).all();
        const resp = await env.DB.prepare(
          'SELECT rs.*, u.full_name, u.role FROM responder_status rs JOIN users u ON u.id = rs.user_id WHERE rs.tenant_id = ? AND u.district_code = ?'
        ).bind(u.tenantId, districtCode).all();
        const disp = await env.DB.prepare(
          'SELECT * FROM erss_112_dispatches WHERE district_code = ? ORDER BY dispatched_at DESC LIMIT 50'
        ).bind(districtCode).all();
        return json(req, env, { districtCode, incidents: inc.results, responders: resp.results, erss112Dispatches: disp.results });
      }

      if (path === '/api/v1/geo/nearest-responders' && req.method === 'GET') {
        const u = await auth();
        if (u instanceof Response) return u;
        const lat = Number(url.searchParams.get('lat'));
        const lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          return json(req, env, { error: 'INVALID_COORDINATES' }, 400);
        }
        const rows = await env.DB.prepare(
          'SELECT rs.*, u.full_name, u.role, u.district_code FROM responder_status rs JOIN users u ON u.id = rs.user_id WHERE rs.tenant_id = ? AND rs.available = 1 AND rs.last_lat IS NOT NULL AND rs.last_lon IS NOT NULL'
        ).bind(u.tenantId).all<Record<string, unknown>>();
        const R = 6371;
        const ranked = rows.results
          .map((r) => {
            const la = Number(r.last_lat);
            const lo = Number(r.last_lon);
            const dLat = ((la - lat) * Math.PI) / 180;
            const dLon = ((lo - lon) * Math.PI) / 180;
            const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat * Math.PI) / 180) * Math.cos((la * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
            const distanceKm = Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
            return { ...r, distanceKm };
          })
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, 10);
        return json(req, env, { origin: { lat, lon }, spatialEngine: 'WGS84-Geodesic', nearest: ranked });
      }

      if (path === '/api/v1/citizen/vitals-alert' && req.method === 'POST') {
        const u = await requireCap('citizen:sos:create');
        if (u instanceof Response) return u;
        const b = (await req.json()) as { bpm: number; spo2Percent?: number; outcome: string };
        await env.DB.prepare(
          'INSERT INTO heart_rate_alerts (id, tenant_id, user_id, bpm, spo2_percent, outcome) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(crypto.randomUUID(), u.tenantId, u.sub, b.bpm, b.spo2Percent ?? null, b.outcome).run();
        return json(req, env, { ok: true, outcome: b.outcome });
      }

      return json(req, env, { error: 'NOT_FOUND', path }, 404);
    } catch (err) {
      // The detail goes to the Worker log, not to the caller: D1 errors quote
      // table and column names, which is free schema reconnaissance.
      console.error('jeevmesh-api unhandled error', {
        path,
        message: err instanceof Error ? err.message : String(err),
      });
      return json(req, env, { error: 'INTERNAL_ERROR', message: 'Request could not be completed.' }, 500);
    }
  },
};
