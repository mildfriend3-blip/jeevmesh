import type { UserRole } from '@jeevmesh/shared';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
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
  { label: 'Citizen Sentinel', role: 'CITIZEN', email: 'citizen@demo.jeevmesh.local', portalHref: '/citizen' },
  { label: 'Responder Mesh', role: 'RESPONDER', email: 'responder@demo.jeevmesh.local', portalHref: '/responder' },
  { label: 'Emergency Command', role: 'COMMANDER', email: 'command@demo.jeevmesh.local', portalHref: '/command' },
  { label: 'IoT & Privacy Gov', role: 'GOVERNANCE_ADMIN', email: 'governance@demo.jeevmesh.local', portalHref: '/governance' },
  { label: 'Public Health Analytics', role: 'HEALTH_ANALYST', email: 'analyst@demo.jeevmesh.local', portalHref: '/analytics' },
];
