import type { JurisdictionLevel, UserRole } from '@jeevmesh/shared';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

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
    throw new Error((data as { message?: string; error?: string }).message ?? `HTTP ${res.status}`);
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
