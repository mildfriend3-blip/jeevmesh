import type { JurisdictionLevel, UserRole } from '@jeevmesh/shared';

/**
 * The API origin. In a Cloudflare static export this is baked in at build time
 * (see scripts/build-cf-deployments.mjs); locally it defaults to the dev API.
 */
const RAW_API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const API_BASE = RAW_API_BASE.replace(/\/+$/, '');
export const API_IS_LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(API_BASE);

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  stateCode?: string | null;
  districtCode?: string | null;
  credentialId?: string | null;
  facilityName?: string | null;
  jurisdictionLevel?: JurisdictionLevel;
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  simulateOffline?: boolean;
}

export class OfflineTransportError extends Error {
  constructor(message = 'Network unavailable or offline mode active') {
    super(message);
    this.name = 'OfflineTransportError';
  }
}

export class UnauthenticatedError extends Error {
  constructor(message = 'Session expired or invalid') {
    super(message);
    this.name = 'UnauthenticatedError';
  }
}

/** Decode a JWT payload without verifying it -- the server is the authority. */
export function readTokenExpiry(token: string | null): number | null {
  if (!token) return null;
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as { exp?: number };
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null, skewMs = 5_000): boolean {
  const exp = readTokenExpiry(token);
  if (exp === null) return true;
  return Date.now() + skewMs >= exp;
}

export async function apiRequest<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  if (opts.simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    throw new OfflineTransportError('Device is offline; request deferred to local encrypted vault.');
  }

  const headers: Record<string, string> = {
    'X-JeevMesh-CSRF': '1',
  };
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'include',
    });
  } catch (err) {
    throw new OfflineTransportError(
      err instanceof Error ? err.message : 'Unable to reach JeevMesh API'
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { message?: string }).message ?? `HTTP ${res.status}`;
    if (res.status === 401) {
      // One place decides what an expired session means, so the UI cannot sit
      // on a dead token and keep showing 401s for every action.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('jeevmesh:unauthorized'));
      }
      throw new UnauthenticatedError(message);
    }
    throw new Error(message);
  }
  return data as T;
}

export const DEMO_ACCOUNTS: Array<{
  label: string;
  role: UserRole;
  email: string;
  portalHref: string;
}> = [
  { label: 'Citizen (Aadhaar/ABHA)', role: 'CITIZEN', email: 'citizen@demo.jeevmesh.local', portalHref: '/citizen' },
  { label: 'Doctor (NMC License)', role: 'DOCTOR', email: 'doctor@demo.jeevmesh.local', portalHref: '/responder' },
  { label: 'Health Worker (First-Aid)', role: 'HEALTH_WORKER', email: 'healthworker@demo.jeevmesh.local', portalHref: '/responder' },
  { label: '112 Ambulance Operator', role: 'AMBULANCE_OPERATOR', email: 'ambulance@demo.jeevmesh.local', portalHref: '/responder' },
  { label: 'PHC Health Centre', role: 'HEALTH_CENTRE', email: 'phc@demo.jeevmesh.local', portalHref: '/responder' },
  { label: 'District Hospital (Ranchi)', role: 'DISTRICT_HOSPITAL', email: 'hosp.jh-ranchi@demo.jeevmesh.in', portalHref: '/command' },
  { label: 'State Ministry (Jharkhand)', role: 'STATE_MINISTRY', email: 'state.jh@demo.jeevmesh.in', portalHref: '/command' },
  { label: 'Central Ministry (National)', role: 'CENTRAL_MINISTRY', email: 'central@mohfw.demo.jeevmesh.in', portalHref: '/command' },
  { label: 'IoT & Privacy Gov', role: 'GOVERNANCE_ADMIN', email: 'governance@demo.jeevmesh.local', portalHref: '/governance' },
  { label: 'Public Health Analytics', role: 'HEALTH_ANALYST', email: 'analyst@demo.jeevmesh.local', portalHref: '/analytics' },
];
